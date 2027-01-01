begin;

-- Old appointment routing classified all non-visits as photoshoots. Keep the
-- existing notifications/read status and point service lines at their request.
update public.admin_notifications n
set entity_type = case when s.concierge_request_id is not null then 'concierge_service' else 'service_appointment' end,
    entity_id = coalesce(s.concierge_request_id,a.id),
    title = case when n.event_type = 'appointment_requested' then 'Service request received' else 'Service appointment updated' end
from public.appointments a
left join public.owner_service_requests s on s.id=a.id
where n.entity_type='shoot' and n.entity_id=a.id and a.kind='assistance';

create or replace function public.notify_appointment_request() returns trigger
language plpgsql security definer set search_path='' as $$
declare parent_request uuid;
begin
  if new.status <> 'requested' then return new; end if;
  if new.kind='assistance' then
    select s.concierge_request_id into parent_request from public.owner_service_requests s where s.id=new.id;
    -- Concierge request insertion already emitted one notification per request.
    if parent_request is not null then return new;end if;
    perform public.emit_admin_notification('appointment:'||new.id,'appointment_requested',
      'service_appointment',new.id,'Service or listing assistance requested','Review the request and coordinate the next step.');
  elsif new.kind in ('visit','shoot') then
    perform public.emit_admin_notification('appointment:'||new.id,'appointment_requested',
      new.kind,new.id,case when new.kind='visit' then 'Site visit requested' else 'Photoshoot requested' end,
      'A new request needs scheduling.');
  end if;
  return new;
end;
$$;

-- For service intakes, the appointment is inserted before its service-line
-- row. Defer classification until both exist in the same transaction.
drop trigger notify_appointment_request on public.appointments;
create constraint trigger notify_appointment_request after insert on public.appointments
  deferrable initially deferred for each row execute function public.notify_appointment_request();

create or replace function public.notify_appointment_event() returns trigger
language plpgsql security definer set search_path='' as $$
declare appointment_kind text; parent_request uuid; entity text;
begin
  if new.actor_role='admin' or new.action not in (
    'reschedule','cancel','confirm','withdraw_reschedule','decline',
    'tour_stop_confirmed','tour_stop_unavailable','photoshoot_quote_accepted'
  ) then return new;end if;
  select a.kind,s.concierge_request_id into appointment_kind,parent_request
    from public.appointments a left join public.owner_service_requests s on s.id=a.id
    where a.id=new.appointment_id;
  entity:=case when appointment_kind='visit' then 'visit' when appointment_kind='shoot' then 'shoot'
    when parent_request is not null then 'concierge_service' else 'service_appointment' end;
  perform public.emit_admin_notification('appointment_event:'||new.id,'appointment_'||new.action,
    entity,coalesce(parent_request,new.appointment_id),
    case new.action when 'tour_stop_unavailable' then 'Owner unavailable for a tour stop'
      when 'tour_stop_confirmed' then 'Owner confirmed property access'
      when 'photoshoot_quote_accepted' then 'Owner accepted the photoshoot quote'
      else case when appointment_kind='visit' then 'Site visit updated'
        when appointment_kind='shoot' then 'Photoshoot appointment updated' else 'Service appointment updated' end end,
    'A participant updated an appointment.');
  return new;
end;
$$;
commit;
