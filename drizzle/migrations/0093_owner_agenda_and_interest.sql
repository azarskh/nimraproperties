begin;

create function public.owner_workspace_agenda(property uuid default null) returns jsonb
language sql stable security definer set search_path='' as $$
 with owned as (
   select p.id,p.title from public.properties p
   where p.seller_user_id=auth.uid() and p.deleted_at is null
     and (property is null or p.id=property) and public.customer_kind()='seller'
 ), events as (
   select a.id, a.kind, a.status, lower(a.slot) as starts_at, p.id as property_id,
     coalesce(p.title, case when a.kind='shoot' then 'Professional photoshoot' else 'Property service' end) as title
   from public.appointments a left join owned p on p.id=a.property_id
   where public.customer_kind()='seller' and a.seller=auth.uid() and (property is null or p.id is not null)
     and a.kind in ('visit','shoot','assistance')
     and not exists(select 1 from public.managed_visit_stops s where s.appointment_id=a.id)
   union all
   select a.id,'visit',a.status,lower(s.access_slot),p.id,p.title
   from public.managed_visit_stops s join owned p on p.id=s.property_id
   join public.appointments a on a.id=s.appointment_id
 ), upcoming as (
   select distinct on (id,property_id) * from events
   where status in ('scheduled','proposed','awaiting_confirmation','reschedule_requested')
     and (starts_at is null or starts_at>=now())
   order by id,property_id,starts_at
 ), recent as (
   select * from upcoming order by starts_at nulls last,id,property_id limit 20
 )
 select coalesce(jsonb_agg(to_jsonb(recent) order by starts_at nulls last,id,property_id),'[]')
 from recent
$$;
revoke execute on function public.owner_workspace_agenda(uuid) from public,anon,authenticated;
grant execute on function public.owner_workspace_agenda(uuid) to authenticated;

create function public.notify_owner_property_interest() returns trigger
language plpgsql security definer set search_path='' as $$
declare recipient uuid;
begin
  if new.kind not in ('interest','enquiry') or new.property_id is null then return new;end if;
  select p.seller_user_id into recipient from public.properties p
    where p.id=new.property_id and p.status='published' and p.deleted_at is null;
  if recipient is not null and public.owner_account_active(recipient) then
    perform public.emit_customer_notification(recipient,'owner-property-interest:'||new.id,
      'listing',new.property_id,case when new.kind='interest'
        then 'A Seeker expressed interest in your listing' else 'Your property received a new enquiry' end);
  end if;
  return new;
end;
$$;
revoke execute on function public.notify_owner_property_interest() from public,anon,authenticated;
create trigger notify_new_owner_property_interest after insert on public.enquiries
for each row execute function public.notify_owner_property_interest();



-- An Owner can change visit preferences on a single property while a review is open.
-- Keep the same live review links and advance the snapshot under the property lock.
create or replace function public.save_availability(pid uuid, slots jsonb, version timestamptz)
returns void language plpgsql security definer set search_path='' as $$
declare previous public.properties; saved public.properties;
begin
  if jsonb_typeof(slots) is distinct from 'object' or pg_column_size(slots)>24000
  then raise exception 'Invalid availability';end if;
  select * into previous from public.properties
    where id=pid and updated_at=version and deleted_at is null
      and (public.is_admin() or (seller_user_id=auth.uid() and public.customer_kind()='seller'))
    for update;
  if not found then raise exception 'Listing unavailable or changed';end if;
  update public.properties set visit_availability=slots where id=pid returning * into saved;
  if previous.status='draft' and saved.visit_availability is distinct from previous.visit_availability then
    update public.concierge_listing_reviews r
      set content_hash=public.concierge_listing_hash(saved),
          snapshot=public.concierge_listing_snapshot(saved),
          content_revision=r.content_revision+1
      where r.property_id=saved.id and r.owner_contact_id=saved.seller_contact_id
        and r.revoked_at is null and r.content_hash=public.concierge_listing_hash(previous);
  end if;
end
$$;
commit;
