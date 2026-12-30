begin;

-- The existing appointment rows remain canonical. This index covers the original
-- reservation and any provisional replacement without dropping either slot.
create table public.operational_calendar_reservations (
  appointment_id uuid primary key references public.appointments(id),
  base_slot tstzmultirange not null default '{}'::tstzmultirange,
  provisional_slot tstzmultirange not null default '{}'::tstzmultirange,
  provisional_until timestamptz,
  held_slots tstzmultirange generated always as (base_slot + provisional_slot) stored,
  exclude using gist (held_slots with &&),
  check ((provisional_until is null) = isempty(provisional_slot))
);
alter table public.operational_calendar_reservations enable row level security;
revoke all on public.operational_calendar_reservations from public,anon,authenticated;

-- Preserve current live reservation extents. The travel buffer applies to new
-- bookings and newly reserved times, rather than shifting historical bookings.
insert into public.operational_calendar_reservations(appointment_id,base_slot)
  select id,tstzmultirange(slot)
  from public.appointments where status='scheduled' and slot is not null
union all
  select id,tstzmultirange(retained_slot)
  from public.appointments where status<>'scheduled' and retained_slot is not null;

alter table public.appointments
  add column operational_travel_buffer integer not null default 0
  check (operational_travel_buffer between 0 and 240);

create function public.operational_calendar_range(slot tstzrange, minutes integer)
returns tstzmultirange language sql immutable strict set search_path='' as $$
  select tstzmultirange(tstzrange(lower(slot),upper(slot)+make_interval(mins=>minutes)));
$$;

create function public.release_expired_operational_holds() returns void
language sql security definer set search_path='' as $$
  update public.operational_calendar_reservations
    set provisional_slot='{}'::tstzmultirange,provisional_until=null
    where provisional_until<=statement_timestamp();
$$;

create function public.enforce_operational_calendar() returns trigger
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
        or local_start::date<>local_finish::date
        or local_start::time<cfg.opens_at or local_finish::time>cfg.closes_at
        or extract(isodow from local_start)::smallint<>all(cfg.working_days)
        or lower(new.slot)<now()+make_interval(mins=>cfg.minimum_notice_minutes)
        or local_start::date>(now() at time zone 'Asia/Kolkata')::date+cfg.advance_days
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

create function public.sync_operational_calendar() returns trigger
language plpgsql security definer set search_path='' as $$
declare reserved tstzrange; base tstzmultirange;
begin
  if tg_op='UPDATE' and new.slot is not distinct from old.slot
    and new.retained_slot is not distinct from old.retained_slot
    and new.status is not distinct from old.status
  then return new;end if;

  reserved:=case when new.status='scheduled' then new.slot else new.retained_slot end;
  base:=coalesce(public.operational_calendar_range(reserved,new.operational_travel_buffer),'{}'::tstzmultirange);
  insert into public.operational_calendar_reservations(appointment_id,base_slot)
    values(new.id,base)
    on conflict(appointment_id) do update set base_slot=case
      when new.status<>'scheduled' and new.retained_slot is not null
        then operational_calendar_reservations.base_slot else excluded.base_slot end,
      provisional_slot=case when new.status in ('proposed','scheduled','cancelled','reschedule_requested','completed','no_show')
        then '{}'::tstzmultirange else operational_calendar_reservations.provisional_slot end,
      provisional_until=case when new.status in ('proposed','scheduled','cancelled','reschedule_requested','completed','no_show')
        then null else operational_calendar_reservations.provisional_until end;
  return new;
end;
$$;

revoke execute on function public.operational_calendar_range(tstzrange,integer),
  public.release_expired_operational_holds(), public.enforce_operational_calendar(),
  public.sync_operational_calendar() from public,anon,authenticated;

create trigger enforce_operational_calendar before insert or update of status,slot,retained_slot
  on public.appointments for each row execute function public.enforce_operational_calendar();
create trigger sync_operational_calendar after insert or update of status,slot,retained_slot
  on public.appointments for each row execute function public.sync_operational_calendar();

commit;
