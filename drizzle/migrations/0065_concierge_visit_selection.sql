begin;

create function public.submit_concierge_visit(
  requirement uuid, collection uuid, token text, access_secret text, itinerary uuid[],
  preferred_date date, preferred_time time, request_key uuid, contact_confirmed boolean
) returns uuid language plpgsql security definer set search_path='' as $$
declare r public.concierge_requirements; customer public.concierge_contacts;
  cfg public.visit_operations_settings; instant timestamptz; property_count integer;
  visit uuid; booking uuid; booking_buyer uuid; prior public.concierge_visit_selections;
begin
  if contact_confirmed is distinct from true or request_key is null
    or not (public.concierge_can_read(requirement,access_secret) or (
      exists(select 1 from public.concierge_collections c where c.id=collection and c.requirement_id=requirement)
        and public.concierge_collection_access(collection,token,access_secret)
    ))
  then raise exception 'Open your current requirement or collection before requesting a visit';end if;
  if itinerary is null or cardinality(itinerary) not between 1 and 3
    or array_ndims(itinerary) is distinct from 1 or array_lower(itinerary,1) is distinct from 1
    or cardinality(itinerary)<>(select count(distinct id) from unnest(itinerary) as p(id))
    or preferred_date is null or preferred_time is null
  then raise exception 'Choose one to three distinct properties and a preferred time';end if;

  select * into strict r from public.concierge_requirements where id=requirement for update;
  if r.status='closed' then raise exception 'This requirement is closed';end if;
  if collection is not null and (
    not public.concierge_collection_access(collection,token,access_secret)
    or cardinality(itinerary)<>(select count(*) from public.concierge_collection_properties s
      join public.concierge_collections c on c.id=s.collection_id
      where c.id=collection and c.requirement_id=requirement and s.property_id=any(itinerary))
  ) then raise exception 'Choose listings from the current collection';end if;
  select s.* into prior from public.concierge_visit_selections s where s.request_key=submit_concierge_visit.request_key;
  if found then
    if prior.requirement_id<>requirement or prior.collection_id is distinct from collection
      or prior.property_ids<>itinerary or prior.preferred_date<>preferred_date or prior.preferred_time<>preferred_time
    then raise exception 'Visit request key already used';end if;
    return prior.appointment_id;
  end if;
  if exists(select 1 from public.concierge_visit_selections s join public.appointments a on a.id=s.appointment_id
    where s.requirement_id=requirement and a.status not in ('completed','cancelled','no_show'))
  then raise exception 'This requirement already has an open visit';end if;

  select * into strict customer from public.concierge_contacts where id=r.contact_id for share;
  select * into strict cfg from public.visit_operations_settings where id=1 for share;
  instant:=(preferred_date+preferred_time) at time zone 'Asia/Kolkata';
  if instant<now()+make_interval(mins=>cfg.minimum_notice_minutes)
    or preferred_date>(now() at time zone 'Asia/Kolkata')::date+cfg.advance_days
    or extract(isodow from preferred_date)::smallint<>all(cfg.working_days)
    or preferred_time<cfg.opens_at or preferred_time>=cfg.closes_at
  then raise exception 'Requested time falls outside the visit booking window';end if;

  perform id from public.properties where id=any(itinerary) and status='published'
    and deleted_at is null and slug not like 'demo-%' order by id for share;
  get diagnostics property_count=row_count;
  if property_count<>cardinality(itinerary) then raise exception 'One or more listings are unavailable';end if;
  if exists(select 1 from public.buyer_profiles b where b.user_id=customer.account_id) then
    booking_buyer:=customer.account_id;
  end if;
  insert into public.site_visits(property_id,name,phone,email,requested_date,requested_time)
    values(itinerary[1],customer.full_name,customer.phone,customer.email,preferred_date,preferred_time::text)
    returning id into visit;
  -- The site-visit trigger sees the current session. A collection holder must
  -- never attach a request to their own account when acting on a shared link.
  update public.appointments set buyer=booking_buyer where visit_id=visit returning id into strict booking;
  insert into public.managed_visit_requests(appointment_id,buyer_id,request_key,property_ids,
    quoted_fee_paise,quote_status,free_guided_visit,concierge_requirement_id)
    values(booking,booking_buyer,request_key,itinerary,0,'priced',true,requirement);
  insert into public.managed_visit_stops(appointment_id,property_id,position,property_reference,
    listing_title,locality,distance_km,quoted_fee_paise)
    select booking,p.id,i.position,p.ref_code,p.title,p.locality,d.distance_km,0
    from unnest(itinerary) with ordinality as i(property_id,position)
    join public.properties p on p.id=i.property_id left join public.verified_property_distances d
      on d.property_id=p.id and d.invalidated_at is null;
  insert into public.concierge_visit_selections(requirement_id,collection_id,appointment_id,request_key,
    property_ids,preferred_date,preferred_time)
    values(requirement,collection,booking,request_key,itinerary,preferred_date,preferred_time);
  update public.concierge_requirements set status='visit_requested',updated_at=now() where id=requirement;
  return booking;
end;
$$;

-- A guest request is actionable without an account. Staff still verify the
-- recipient before recording a guest's schedule agreement.
create function public.guard_concierge_guest_confirmation() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if new.buyer is null and new.buyer_confirmation in ('manual','account')
    and new.buyer_confirmation is distinct from old.buyer_confirmation
    and exists(select 1 from public.concierge_visit_selections s
      join public.concierge_requirements r on r.id=s.requirement_id
      join public.concierge_contacts c on c.id=r.contact_id
      where s.appointment_id=new.id and c.verified_at is null)
  then raise exception 'Verify the guest contact on the requirement before confirming the time';end if;
  return new;
end;
$$;
revoke execute on function public.guard_concierge_guest_confirmation() from public,anon,authenticated;
create trigger concierge_guest_confirmation before update of buyer_confirmation on public.appointments
  for each row execute function public.guard_concierge_guest_confirmation();

create table public.concierge_stop_outcomes (
  id uuid primary key default gen_random_uuid(),
  appointment_id uuid not null references public.appointments(id),
  property_id uuid not null references public.properties(id),
  position smallint not null,
  outcome text not null check (outcome in ('visited','owner_unavailable','skipped','no_show','reschedule')),
  notes text,
  recorded_by uuid not null references auth.users(id),
  recorded_at timestamptz not null default now(),
  unique(appointment_id,property_id)
);
create table public.concierge_visit_feedback (
  id uuid primary key default gen_random_uuid(),
  stop_id uuid not null unique references public.concierge_stop_outcomes(id),
  requirement_id uuid not null references public.concierge_requirements(id),
  response text not null check (response in ('interested','need_details','need_time','not_interested')),
  comment text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.concierge_stop_outcomes enable row level security;
alter table public.concierge_visit_feedback enable row level security;
revoke all on public.concierge_stop_outcomes,public.concierge_visit_feedback from public,anon,authenticated;
grant select(id,appointment_id,property_id,position,outcome,recorded_at) on public.concierge_stop_outcomes to service_role;
grant select(id,stop_id,requirement_id,response,created_at,updated_at) on public.concierge_visit_feedback to service_role;

create function public.admin_record_concierge_stop(
  appointment uuid, property uuid, outcome text, notes text default null
) returns void language plpgsql security definer set search_path='' as $$
declare a public.appointments; stop public.managed_visit_stops; previous text;
begin
  if not public.is_admin() then raise exception 'Administrator required';end if;
  select * into strict a from public.appointments where id=appointment for update;
  if a.status<>'scheduled' or lower(a.slot)>now()
    or not exists(select 1 from public.concierge_visit_selections s where s.appointment_id=a.id)
  then raise exception 'Open an active concierge visit';end if;
  select * into strict stop from public.managed_visit_stops s where s.appointment_id=a.id and s.property_id=property;
  if lower(stop.access_slot)>now() or outcome is null or length(coalesce(notes,''))>1000
  then raise exception 'Wait until this stop begins and check your notes';end if;
  select x.outcome into previous from public.concierge_stop_outcomes x where x.appointment_id=a.id and x.property_id=property;
  if found then
    if previous is distinct from outcome then raise exception 'This stop already has an outcome';end if;
    return;
  end if;
  insert into public.concierge_stop_outcomes(appointment_id,property_id,position,outcome,notes,recorded_by)
    values(a.id,property,stop.position,outcome,nullif(trim(notes),''),auth.uid());
  insert into public.appointment_events(appointment_id,actor_id,actor_role,action,details)
    values(a.id,auth.uid(),'admin','concierge_stop_outcome',jsonb_build_object('property_id',property,'outcome',outcome));
end;
$$;

create function public.finish_concierge_visit() returns trigger
language plpgsql security definer set search_path='' as $$
declare requirement uuid;
begin
  if new.status=old.status or new.status not in ('completed','cancelled','no_show') then return new;end if;
  select requirement_id into requirement from public.concierge_visit_selections where appointment_id=new.id;
  if not found then return new;end if;
  if new.status='completed' and exists(select 1 from public.managed_visit_stops s where s.appointment_id=new.id
    and not exists(select 1 from public.concierge_stop_outcomes o where o.appointment_id=new.id and o.property_id=s.property_id))
  then raise exception 'Record the outcome of every stop before completing the visit';end if;
  if new.status='no_show' and exists(select 1 from public.concierge_stop_outcomes o
    where o.appointment_id=new.id and o.outcome='visited') then raise exception 'A visited stop is recorded for this tour';end if;
  update public.concierge_requirements set status='follow_up',updated_at=now()
    where id=requirement and status='visit_requested';
  return new;
end;
$$;
create trigger concierge_visit_terminal_status before update of status on public.appointments
  for each row execute function public.finish_concierge_visit();

create function public.admin_concierge_visit(appointment uuid)
returns jsonb language sql stable security definer set search_path='' as $$
  select jsonb_build_object('requirement_id',v.requirement_id,'reference',r.reference,
    'appointment_status',a.status,'version',a.version,'start',lower(a.slot),'finish',upper(a.slot),'stops',
    (select jsonb_agg(jsonb_build_object('property_id',s.property_id,'title',s.listing_title,
      'starts_at',lower(s.access_slot),'outcome',o.outcome,'recorded_at',o.recorded_at,'notes',o.notes,
      'feedback',f.response,'comment',f.comment) order by s.position)
      from public.managed_visit_stops s left join public.concierge_stop_outcomes o
        on o.appointment_id=s.appointment_id and o.property_id=s.property_id
      left join public.concierge_visit_feedback f on f.stop_id=o.id where s.appointment_id=v.appointment_id))
  from public.concierge_visit_selections v join public.concierge_requirements r on r.id=v.requirement_id
  join public.appointments a on a.id=v.appointment_id
  where v.appointment_id=appointment and public.is_admin()
$$;

create function public.concierge_feedback_stops(appointment uuid, token text default null, access_secret text default null)
returns jsonb language sql stable security definer set search_path='' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id',o.id,'property_id',o.property_id,
    'title',s.listing_title,'response',f.response,'comment',f.comment) order by o.position),'[]'::jsonb)
  from public.concierge_visit_selections v join public.appointments a on a.id=v.appointment_id
  join public.concierge_stop_outcomes o on o.appointment_id=a.id and o.outcome='visited'
  join public.managed_visit_stops s on s.appointment_id=a.id and s.property_id=o.property_id
  left join public.concierge_visit_feedback f on f.stop_id=o.id
  where a.id=appointment and a.status='completed'
    and (public.concierge_can_read(v.requirement_id,access_secret)
      or public.concierge_collection_access(v.collection_id,token,access_secret))
$$;

create function public.save_concierge_feedback(stop uuid, response text, comment text,
  token text default null, access_secret text default null)
returns void language plpgsql security definer set search_path='' as $$
declare v public.concierge_visit_selections;
begin
  if response is null or response not in ('interested','need_details','need_time','not_interested')
    or length(coalesce(comment,''))>1000 then raise exception 'Check feedback';end if;
  select s.* into strict v from public.concierge_visit_selections s
    join public.concierge_stop_outcomes o on o.appointment_id=s.appointment_id and o.id=stop and o.outcome='visited'
    join public.appointments a on a.id=s.appointment_id and a.status='completed'
    where public.concierge_can_read(s.requirement_id,access_secret)
      or public.concierge_collection_access(s.collection_id,token,access_secret);
  insert into public.concierge_visit_feedback as f(stop_id,requirement_id,response,comment)
    values(stop,v.requirement_id,response,nullif(trim(comment),''))
    on conflict(stop_id) do update set response=excluded.response,comment=excluded.comment,updated_at=now()
    where (f.response,f.comment) is distinct from (excluded.response,excluded.comment);
end;
$$;

revoke execute on function public.finish_concierge_visit() from public,anon,authenticated;
revoke execute on function public.admin_record_concierge_stop(uuid,uuid,text,text),
  public.admin_concierge_visit(uuid) from public,anon;
grant execute on function public.admin_record_concierge_stop(uuid,uuid,text,text),
  public.admin_concierge_visit(uuid) to authenticated;
revoke execute on function public.submit_concierge_visit(uuid,uuid,text,text,uuid[],date,time,uuid,boolean),
  public.concierge_feedback_stops(uuid,text,text),public.save_concierge_feedback(uuid,text,text,text,text) from public;
grant execute on function public.submit_concierge_visit(uuid,uuid,text,text,uuid[],date,time,uuid,boolean),
  public.concierge_feedback_stops(uuid,text,text),public.save_concierge_feedback(uuid,text,text,text,text) to anon,authenticated;
commit;
