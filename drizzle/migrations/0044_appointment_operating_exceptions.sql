begin;

create table public.appointment_operating_exceptions (
  id uuid primary key default gen_random_uuid(),
  appointment_id uuid not null references public.appointments(id),
  slot tstzrange not null,
  reason text not null check(length(trim(reason)) between 5 and 1000),
  approved_at timestamptz not null default now(),
  approved_by uuid not null references auth.users(id)
);
alter table public.appointment_operating_exceptions enable row level security;
revoke all on public.appointment_operating_exceptions from public,anon,authenticated;

create function public.is_operating_exception(appointment uuid, proposed_slot tstzrange) returns boolean
language sql stable security definer set search_path='' as $$
  select exists(select 1 from public.appointment_operating_exceptions x
    where x.appointment_id=appointment and x.slot=proposed_slot and x.approved_at>=statement_timestamp());
$$;
revoke execute on function public.is_operating_exception(uuid,tstzrange) from public,anon,authenticated;

create function public.propose_appointment_exception(
  appointment uuid, version uuid, start_at timestamp, minutes integer, reason text
) returns void language plpgsql security definer set search_path='' as $$
declare
  current public.appointments;
  start_instant timestamptz:=start_at at time zone 'Asia/Kolkata';
begin
  if not public.is_admin() then raise exception 'Administrator required';end if;
  if coalesce(length(trim(reason)),0) not between 5 and 1000
    or start_instant is null or start_instant<=now() or minutes is null or minutes not between 5 and 480
  then raise exception 'Record the reason and a future appointment slot';end if;
  select * into strict current from public.appointments a
    where a.id=appointment and a.version=propose_appointment_exception.version for update;
  if current.kind not in ('visit','shoot') or current.status not in ('requested','reschedule_requested','proposed','awaiting_confirmation')
  then raise exception 'This appointment does not accept an exception';end if;
  insert into public.appointment_operating_exceptions(appointment_id,slot,reason,approved_at,approved_by)
    values(appointment,tstzrange(start_instant,start_instant+make_interval(mins=>minutes)),trim(reason),
      statement_timestamp(),auth.uid());
  perform public.calendar_action(jsonb_build_object('action','propose','id',appointment,'version',version,
    'start',start_at,'minutes',minutes));
  insert into public.appointment_events(appointment_id,actor_id,actor_role,action,details)
    values(appointment,auth.uid(),'admin','operating_exception',jsonb_build_object('reason',trim(reason),'start',start_instant));
end;
$$;
revoke execute on function public.propose_appointment_exception(uuid,uuid,timestamp,integer,text) from public,anon;
grant execute on function public.propose_appointment_exception(uuid,uuid,timestamp,integer,text) to authenticated;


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
      or (not public.is_operating_exception(new.id,new.slot) and (local_open::date<>local_close::date
      or local_open::time<settings.opens_at or local_close::time>settings.closes_at
      or extract(isodow from local_open)::smallint<>all(settings.working_days)
      or lower(new.slot)<now()+make_interval(mins=>settings.minimum_notice_minutes)
      or local_open::date>(now() at time zone 'Asia/Kolkata')::date+settings.advance_days)))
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

create or replace function public.enforce_operational_calendar() returns trigger
language plpgsql security definer set search_path='' as $$
declare
  cfg public.visit_operations_settings;
  candidate tstzmultirange;
  local_start timestamp;
  local_finish timestamp;
  managed boolean:=exists(select 1 from public.managed_visit_requests where appointment_id=new.id);
begin
  if tg_op='UPDATE' and new.slot is not distinct from old.slot
    and new.retained_slot is not distinct from old.retained_slot
    and new.status is not distinct from old.status
  then return new;end if;

  perform public.release_expired_operational_holds();
  if new.slot is not null and new.status in ('proposed','scheduled') and (managed or new.kind='shoot') then
    select * into strict cfg from public.visit_operations_settings where id=1;
    if new.status='proposed' or new.operational_travel_buffer=0 then
      new.operational_travel_buffer:=cfg.travel_buffer_minutes;
    end if;
    if new.status='proposed' and new.kind='shoot' then
      local_start:=lower(new.slot) at time zone 'Asia/Kolkata';
      local_finish:=upper(new.slot) at time zone 'Asia/Kolkata';
      if local_finish-local_start<>interval '30 minutes'
        or (not public.is_operating_exception(new.id,new.slot) and (local_start::date<>local_finish::date
        or local_start::time<cfg.opens_at or local_finish::time>cfg.closes_at
        or extract(isodow from local_start)::smallint<>all(cfg.working_days)
        or lower(new.slot)<now()+make_interval(mins=>cfg.minimum_notice_minutes)
        or local_start::date>(now() at time zone 'Asia/Kolkata')::date+cfg.advance_days))
      then raise exception 'Choose a 30-minute photoshoot inside operational hours';end if;
    end if;
  end if;
  if new.slot is not null and new.status='proposed' then
    candidate:=public.operational_calendar_range(new.slot,new.operational_travel_buffer);
    if exists(select 1 from public.operational_calendar_reservations r
      where r.appointment_id<>new.id and r.held_slots && candidate)
    then raise exception 'Schedule conflict';end if;
  end if;
  return new;
end;
$$;

commit;
