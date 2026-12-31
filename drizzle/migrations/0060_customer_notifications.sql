begin;

create table public.customer_notifications (
  id uuid primary key default gen_random_uuid(),
  recipient_id uuid not null references auth.users(id) on delete cascade,
  event_key text not null,
  entity_type text not null check (entity_type in ('listing','enquiry','seeker_visit','owner_visit','photoshoot','service')),
  entity_id uuid not null,
  title text not null,
  created_at timestamptz not null default now(),
  read_at timestamptz,
  unique (recipient_id,event_key)
);
create index customer_notifications_recent on public.customer_notifications(recipient_id,created_at desc,id);
create index customer_notifications_unread on public.customer_notifications(recipient_id) where read_at is null;
alter table public.customer_notifications enable row level security;
revoke all on public.customer_notifications from public,anon,authenticated;
grant select, update (read_at) on public.customer_notifications to authenticated;
create policy customer_notifications_read on public.customer_notifications for select to authenticated
  using (recipient_id=(select auth.uid()) and (select public.customer_kind()) in ('seller','buyer'));
create policy customer_notifications_mark_read on public.customer_notifications for update to authenticated
  using (recipient_id=(select auth.uid()) and (select public.customer_kind()) in ('seller','buyer'))
  with check (recipient_id=(select auth.uid()) and (select public.customer_kind()) in ('seller','buyer'));

create function public.emit_customer_notification(recipient uuid,event_key text,entity_type text,entity_id uuid,title text)
returns void language sql security definer set search_path='' as $$
  insert into public.customer_notifications(recipient_id,event_key,entity_type,entity_id,title)
  select $1,$2,$3,$4,$5 where $1 is not null
  on conflict do nothing;
$$;

create function public.notify_customer_record() returns trigger
language plpgsql security definer set search_path='' as $$
declare recipient uuid; label text;
begin
  if new.status is not distinct from old.status then return new; end if;
  case tg_table_name
    when 'seller_applications' then
      label:=case new.status when 'changes_requested' then 'Your listing needs changes'
        when 'ready_to_publish' then 'Your listing passed review'
        when 'converted' then 'Your listing has been reviewed'
        when 'rejected' then 'Your listing review is complete' end;
      if label is not null then perform public.emit_customer_notification(new.owner_user_id,
        'application:'||new.id||':'||new.status||':'||new.updated_at,
        'listing',coalesce(new.property_id,new.id),label); end if;
    when 'listing_revisions' then
      label:=case new.status when 'changes_requested' then 'Your property update needs changes'
        when 'approved' then 'Your property update was approved'
        when 'rejected' then 'Your property update was reviewed' end;
      if label is not null then
        select seller_user_id into recipient from public.properties where id=new.property_id;
        perform public.emit_customer_notification(recipient,
          'revision:'||new.property_id||':'||new.status||':'||new.version,
          'listing',new.property_id,label);
      end if;
    when 'enquiries' then
      perform public.emit_customer_notification(new.buyer_id,
        'enquiry:'||new.id||':'||new.status||':'||new.updated_at,
        'enquiry',new.id,'Your enquiry has an update');
    when 'owner_service_requests' then
      perform public.emit_customer_notification(new.owner_id,
        'service:'||new.id||':'||new.status||':'||new.updated_at,
        'service',new.id,case when new.status='quoted' then 'Your service quote is ready'
          else 'Your service request has an update' end);
  end case;
  return new;
end;
$$;

create function public.notify_customer_booking() returns trigger
language plpgsql security definer set search_path='' as $$
declare label text; key text; managed boolean; owner_account uuid;
begin
  if new.kind not in ('visit','shoot') then return new; end if;
  key:='appointment:'||new.id||':'||new.version;
  managed:=new.kind='visit' and exists(select 1 from public.managed_visit_requests where appointment_id=new.id);
  if new.status is distinct from old.status then
    label:=case new.status when 'scheduled' then 'Your appointment is confirmed'
      when 'cancelled' then 'Your appointment was cancelled'
      when 'reschedule_requested' then 'Your appointment has a rescheduling update'
      when 'completed' then 'Your appointment is complete'
      when 'no_show' then 'Your appointment status changed' end;
    if label is not null then
      if new.kind='visit' then
        perform public.emit_customer_notification(new.buyer,key,'seeker_visit',new.id,label);
        if managed then
          for owner_account in select distinct p.seller_user_id from public.managed_visit_stops s
            join public.properties p on p.id=s.property_id where s.appointment_id=new.id
          loop
            perform public.emit_customer_notification(owner_account,key,'owner_visit',new.id,label);
          end loop;
        else
          perform public.emit_customer_notification(new.seller,key,'owner_visit',new.id,label);
        end if;
      else
        perform public.emit_customer_notification(new.seller,key,'photoshoot',new.id,label);
      end if;
    end if;
  end if;
  if new.slot is not null and new.status in ('proposed','awaiting_confirmation') then
    if managed and new.seller_confirmation is distinct from old.seller_confirmation
      and new.buyer_confirmation is null and public.managed_visit_access_ready(new.id)
      and exists(select 1 from public.managed_visit_requests r cross join public.visit_operations_settings cfg
        where r.appointment_id=new.id and r.quote_status='priced' and cfg.id=1
        and cfg.seeker_terms_version is not null and cfg.seeker_terms is not null)
    then
      perform public.emit_customer_notification(new.buyer,key||':ready','seeker_visit',new.id,'Your guided visit proposal is ready');
    elsif not managed and (new.slot is distinct from old.slot or old.status not in ('proposed','awaiting_confirmation')) then
      if new.kind='visit' then
        perform public.emit_customer_notification(new.buyer,key||':proposal','seeker_visit',new.id,'Review your visit proposal');
        perform public.emit_customer_notification(new.seller,key||':proposal','owner_visit',new.id,'Confirm your property availability');
      else
        perform public.emit_customer_notification(new.seller,key||':proposal','photoshoot',new.id,'Review your photoshoot proposal');
      end if;
    end if;
  end if;
  return new;
end;
$$;

create function public.notify_customer_stop() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if new.access_slot is not null and new.access_status='pending'
    and (new.access_slot is distinct from old.access_slot or old.access_status<>'pending')
  then
    perform public.emit_customer_notification(p.seller_user_id,
      'access:'||new.appointment_id||':'||new.property_id||':'||new.access_version,
      'owner_visit',new.appointment_id,'Confirm your property availability')
      from public.properties p where p.id=new.property_id;
  end if;
  return new;
end;
$$;

create function public.notify_customer_payment() returns trigger
language plpgsql security definer set search_path='' as $$
declare label text;
begin
  if new.state is not distinct from old.state then return new; end if;
  label:=case new.state when 'verified' then 'Your visit payment was verified'
    when 'rejected' then 'Review your visit payment submission'
    when 'late_review' then 'Your visit payment needs a follow-up' end;
  if label is not null then
    perform public.emit_customer_notification(a.buyer_id,
      'payment:'||new.acceptance_id||':'||new.state||':'||new.submitted_at,
      'seeker_visit',new.appointment_id,label)
      from public.managed_visit_acceptances a where a.id=new.acceptance_id and new.submitted_at is not null;
  end if;
  return new;
end;
$$;

revoke execute on function public.emit_customer_notification(uuid,text,text,uuid,text),
  public.notify_customer_record(),public.notify_customer_booking(),public.notify_customer_stop(),
  public.notify_customer_payment() from public,anon,authenticated;

create trigger notify_customer_application after update of status on public.seller_applications
  for each row execute function public.notify_customer_record();
create trigger notify_customer_revision after update of status on public.listing_revisions
  for each row execute function public.notify_customer_record();
create trigger notify_customer_enquiry after update of status on public.enquiries
  for each row execute function public.notify_customer_record();
create trigger notify_customer_service after update of status on public.owner_service_requests
  for each row execute function public.notify_customer_record();
create trigger notify_customer_booking after update on public.appointments
  for each row execute function public.notify_customer_booking();
create trigger notify_customer_stop after update of access_slot,access_status on public.managed_visit_stops
  for each row execute function public.notify_customer_stop();
create trigger notify_customer_payment after update of state on public.managed_visit_payments
  for each row execute function public.notify_customer_payment();

commit;
