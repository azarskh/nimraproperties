begin;

-- One notification per administrator and committed business event. The event key
-- prevents a retried operation from creating a second notification.
create table if not exists public.admin_notifications (
  id uuid primary key default gen_random_uuid(),
  recipient_id uuid not null references auth.users(id) on delete cascade,
  event_key text not null,
  event_type text not null,
  entity_type text not null,
  entity_id uuid not null,
  title text not null,
  description text not null,
  created_at timestamptz not null default now(),
  read_at timestamptz,
  unique (recipient_id, event_key)
);
create index if not exists admin_notifications_recent on public.admin_notifications(recipient_id, created_at desc);
alter table public.admin_notifications enable row level security;
revoke all on public.admin_notifications from public, anon, authenticated;
grant select, update (read_at) on public.admin_notifications to authenticated;
grant all on public.admin_notifications to service_role;
create policy admin_notifications_read on public.admin_notifications for select to authenticated
  using (recipient_id = auth.uid() and public.is_admin());
create policy admin_notifications_mark_read on public.admin_notifications for update to authenticated
  using (recipient_id = auth.uid() and public.is_admin())
  with check (recipient_id = auth.uid() and public.is_admin());

create function public.emit_admin_notification(event_key text, event_type text, entity_type text, entity_id uuid, title text, description text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  insert into public.admin_notifications (recipient_id, event_key, event_type, entity_type, entity_id, title, description)
  select distinct r.user_id, $1, $2, $3, $4, left($5, 160), left($6, 500)
  from public.user_roles r where r.role in ('admin', 'staff')
  on conflict do nothing;
end $$;
revoke all on function public.emit_admin_notification(text,text,text,uuid,text,text) from public, anon, authenticated;

create function public.notify_application() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' and new.status = 'pending_review' then
    perform public.emit_admin_notification('application:' || new.id || ':' || new.updated_at, 'application_submitted', 'application', new.id,
      'Property application received', coalesce(new.title, 'New property') || ' is ready for review.');
  elsif tg_op = 'UPDATE' and new.status is distinct from old.status and new.status = 'pending_review' then
    perform public.emit_admin_notification('application:' || new.id || ':' || new.updated_at, 'application_submitted', 'application', new.id,
      'Property application received', coalesce(new.title, 'New property') || ' is ready for review.');
  end if;
  return new;
end $$;
create trigger notify_application after insert or update on public.seller_applications
  for each row execute function public.notify_application();

create function public.notify_revision() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' and new.status = 'pending_review' then
    perform public.emit_admin_notification('revision:' || new.property_id || ':' || new.version, 'revision_submitted', 'property', new.property_id,
      'Property update awaiting review', 'A seller submitted changes to an approved listing.');
  elsif tg_op = 'UPDATE' and new.status = 'pending_review' and (old.status is distinct from new.status or old.version is distinct from new.version) then
    perform public.emit_admin_notification('revision:' || new.property_id || ':' || new.version, 'revision_submitted', 'property', new.property_id,
      'Property update awaiting review', 'A seller submitted changes to an approved listing.');
  end if;
  return new;
end $$;
create trigger notify_revision after insert or update on public.listing_revisions
  for each row execute function public.notify_revision();

create function public.notify_enquiry() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform public.emit_admin_notification('enquiry:' || new.id, case when new.kind = 'interest' then 'buyer_interest' else 'buyer_enquiry' end,
    'enquiry', new.id, case when new.kind = 'interest' then 'New buyer interest' else 'New enquiry' end,
    coalesce(new.name, 'A visitor') || ' contacted Nimra Properties.');
  return new;
end $$;
create trigger notify_enquiry after insert on public.enquiries for each row execute function public.notify_enquiry();

create function public.notify_appointment_event() returns trigger language plpgsql security definer set search_path = '' as $$
declare appointment_kind text;
begin
  -- Admin actions remain in the appointment history without adding noise to the bell.
  if new.actor_role = 'admin' or new.action not in ('reschedule', 'cancel', 'confirm', 'withdraw_reschedule') then return new; end if;
  select kind into appointment_kind from public.appointments where id = new.appointment_id;
  perform public.emit_admin_notification('appointment_event:' || new.id, 'appointment_' || new.action,
    case when appointment_kind = 'visit' then 'visit' else 'shoot' end, new.appointment_id, case when appointment_kind = 'visit' then 'Site visit updated' else 'Service appointment updated' end,
    'A participant updated an appointment.');
  return new;
end $$;
create trigger notify_appointment_event after insert on public.appointment_events for each row execute function public.notify_appointment_event();

create function public.notify_appointment_request() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'requested' then
    perform public.emit_admin_notification('appointment:' || new.id, 'appointment_requested', case when new.kind = 'visit' then 'visit' else 'shoot' end, new.id,
      case when new.kind = 'visit' then 'Site visit requested' when new.kind = 'shoot' then 'Photoshoot requested' else 'Listing assistance requested' end,
      'A new request needs scheduling.');
  end if;
  return new;
end $$;
create trigger notify_appointment_request after insert on public.appointments for each row execute function public.notify_appointment_request();

create function public.notify_property_status_request() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform public.emit_admin_notification('property_status:' || new.id, 'property_status_requested', 'property', new.property_id,
    'Property availability change requested', 'A seller reported that a property needs an availability review.');
  return new;
end $$;
create trigger notify_property_status_request after insert on public.property_status_requests
  for each row execute function public.notify_property_status_request();

commit;
