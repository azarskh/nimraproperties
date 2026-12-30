begin;

alter table public.managed_visit_requests
  add column grouping_reviewed_at timestamptz,
  add column grouping_reviewed_by uuid references auth.users(id),
  add column grouping_reason text;

alter table public.managed_visit_stops
  add column access_slot tstzrange,
  add column access_status text not null default 'pending'
    check (access_status in ('pending','confirmed','unavailable')),
  add column access_version uuid not null default gen_random_uuid();

create function public.managed_visit_itinerary(appointment uuid default null) returns jsonb
language sql stable security definer set search_path='' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'appointment_id',r.appointment_id,'position',st.position,'reference',st.property_reference,
    'title',st.listing_title,'locality',st.locality,'start',lower(st.access_slot),
    'finish',upper(st.access_slot),'access_status',st.access_status,'access_version',st.access_version,
    'status',a.status,'duration_minutes',cardinality(r.property_ids)*cfg.visit_minutes
      +(cardinality(r.property_ids)-1)*cfg.travel_buffer_minutes,'grouping_approved',r.grouping_reviewed_at is not null,
    'quote_status',case when public.customer_kind()<>'seller' then r.quote_status end,
    'fee_paise',case when public.customer_kind()<>'seller' then r.quoted_fee_paise end
  ) order by a.created_at desc,st.position),'[]'::jsonb)
  from public.managed_visit_requests r
  join public.appointments a on a.id=r.appointment_id
  cross join public.visit_operations_settings cfg
  join public.managed_visit_stops st on st.appointment_id=r.appointment_id
  join public.properties p on p.id=st.property_id
  where (appointment is null or r.appointment_id=appointment)
    and (public.is_admin() or (public.customer_kind()='buyer' and r.buyer_id=auth.uid())
      or (public.customer_kind()='seller' and p.seller_user_id=auth.uid()));
$$;

create function public.approve_managed_visit_group(appointment uuid, reason text) returns void
language plpgsql security definer set search_path='' as $$
declare a public.appointments;
begin
  if not public.is_admin() then raise exception 'Administrator required';end if;
  if length(trim(coalesce(reason,''))) not between 5 and 1000 then
    raise exception 'Record why the properties form a practical route';
  end if;
  select * into strict a from public.appointments where id=appointment for update;
  if a.status not in ('requested','reschedule_requested') then
    raise exception 'Grouping must be approved before proposing a slot';
  end if;
  update public.managed_visit_requests
    set grouping_reviewed_at=now(),grouping_reviewed_by=auth.uid(),grouping_reason=trim(reason)
    where appointment_id=appointment and cardinality(property_ids)>1;
  if not found then raise exception 'Tour not found';end if;
  insert into public.appointment_events(appointment_id,actor_id,actor_role,action)
    values(appointment,auth.uid(),'admin','tour_group_approved');
end;
$$;

create function public.respond_to_managed_visit_stop(
  appointment uuid, stop_position smallint, version uuid, available boolean
) returns void language plpgsql security definer set search_path='' as $$
declare a public.appointments; stop public.managed_visit_stops; who text:=public.customer_kind();
begin
  if who is null or who not in ('admin','seller') then
    raise exception 'Owner or administrator required';
  end if;
  select * into strict a from public.appointments where id=appointment for update;
  select st.* into strict stop from public.managed_visit_stops st
    join public.properties p on p.id=st.property_id
    where st.appointment_id=appointment and st.position=stop_position
      and (who='admin' or p.seller_user_id=auth.uid());
  if a.status not in ('proposed','awaiting_confirmation') or stop.access_slot is null
    or lower(stop.access_slot)<=now() or available is null
    or stop.access_version is distinct from version
  then raise exception 'Refresh and review the current access proposal';end if;
  update public.managed_visit_stops
    set access_status=case when available then 'confirmed' else 'unavailable' end,
      access_version=gen_random_uuid()
    where appointment_id=appointment and position=stop_position;
  insert into public.appointment_events(appointment_id,actor_id,actor_role,action,details)
    values(appointment,auth.uid(),who,
      case when available then 'tour_stop_confirmed' else 'tour_stop_unavailable' end,
      jsonb_build_object('position',stop_position,'start',lower(stop.access_slot)));
  -- The existing calendar expects one owner confirmation; aggregate only after all stops agree.
  if available and not exists(select 1 from public.managed_visit_stops
    where appointment_id=appointment and access_status<>'confirmed') then
    update public.appointments set seller_confirmation=case when who='admin' then 'manual' else 'account' end,
      status='awaiting_confirmation',version=gen_random_uuid() where id=appointment;
  elsif not available and a.seller_confirmation is not null then
    update public.appointments set seller_confirmation=null,version=gen_random_uuid() where id=appointment;
  end if;
end;
$$;

revoke execute on function public.managed_visit_itinerary(uuid),
  public.approve_managed_visit_group(uuid,text),
  public.respond_to_managed_visit_stop(uuid,smallint,uuid,boolean) from public,anon;
grant execute on function public.managed_visit_itinerary(uuid),
  public.approve_managed_visit_group(uuid,text),
  public.respond_to_managed_visit_stop(uuid,smallint,uuid,boolean) to authenticated;

-- Payment support replaces this fail-closed hook after its own validation.
create function public.managed_visit_has_verified_payment(acceptance uuid) returns boolean
language sql stable security definer set search_path='' as $$ select false $$;
revoke execute on function public.managed_visit_has_verified_payment(uuid) from public,anon,authenticated;

create or replace function public.guard_managed_visit_scheduling() returns trigger
language plpgsql security definer set search_path='' as $$
declare
  booking public.managed_visit_requests; settings public.visit_operations_settings;
  stops integer; duration integer; local_open timestamp; local_close timestamp;
  proposing boolean:=new.status='proposed' and new.version is distinct from old.version;
  scheduling boolean:=new.status='scheduled' and old.status is distinct from new.status;
begin
  select * into booking from public.managed_visit_requests where appointment_id=new.id;
  if not found then return new;end if;
  stops:=cardinality(booking.property_ids);
  if new.buyer_confirmation in ('manual','account')
    and new.buyer_confirmation is distinct from old.buyer_confirmation
    and not exists(select 1 from public.managed_visit_acceptances
      where appointment_id=new.id and invalidated_at is null and proposal_slot=new.slot)
  then raise exception 'Seeker must accept the current proposal and terms';end if;

  if proposing or scheduling then
    select * into strict settings from public.visit_operations_settings where id=1;
    duration:=stops*settings.visit_minutes+(stops-1)*settings.travel_buffer_minutes;
    local_open:=lower(new.slot) at time zone 'Asia/Kolkata';
    local_close:=upper(new.slot) at time zone 'Asia/Kolkata';
    if proposing and (new.slot is null or local_close-local_open<>make_interval(mins=>duration)
      or local_open::date<>local_close::date
      or local_open::time<settings.opens_at or local_close::time>settings.closes_at
      or extract(isodow from local_open)::smallint<>all(settings.working_days)
      or lower(new.slot)<now()+make_interval(mins=>settings.minimum_notice_minutes)
      or local_open::date>(now() at time zone 'Asia/Kolkata')::date+settings.advance_days)
    then raise exception 'Choose an operational slot with the required visit and travel duration';end if;
    if stops>1 and booking.grouping_reviewed_at is null
    then raise exception 'Approve the practical tour grouping before proposing a schedule';end if;
    if exists(select 1 from public.managed_visit_stops st join public.properties p on p.id=st.property_id
      where st.appointment_id=new.id and (p.status<>'published' or p.deleted_at is not null))
    then raise exception 'An itinerary property is no longer available';end if;
  end if;
  if proposing then
    update public.managed_visit_stops st set
      access_slot=tstzrange(
        lower(new.slot)+make_interval(mins=>(st.position-1)*(settings.visit_minutes+settings.travel_buffer_minutes)),
        lower(new.slot)+make_interval(mins=>(st.position-1)*(settings.visit_minutes+settings.travel_buffer_minutes)+settings.visit_minutes)),
      access_status='pending',access_version=gen_random_uuid()
      where st.appointment_id=new.id;
  end if;
  if scheduling and exists(select 1 from public.managed_visit_stops
    where appointment_id=new.id and access_status<>'confirmed')
  then raise exception 'Confirm access at every property before scheduling';end if;
  if not proposing and new.seller_confirmation in ('account','manual')
    and new.seller_confirmation is distinct from old.seller_confirmation
    and exists(select 1 from public.managed_visit_stops
      where appointment_id=new.id and access_status<>'confirmed')
  then raise exception 'Record access separately for each property';end if;
  if scheduling and not exists(select 1 from public.managed_visit_acceptances
    where appointment_id=new.id and invalidated_at is null and proposal_slot=new.slot and (fee_paise=0 or public.managed_visit_has_verified_payment(id)))
  then raise exception 'Managed booking acceptance or verified payment is required';end if;
  if new.status in ('cancelled','reschedule_requested') or new.slot is distinct from old.slot or proposing
  then
    update public.managed_visit_acceptances set invalidated_at=now()
      where appointment_id=new.id and invalidated_at is null;
  end if;
  return new;
end;
$$;

commit;
