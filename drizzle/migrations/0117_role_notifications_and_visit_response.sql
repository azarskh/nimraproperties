-- Explicit role notification streams and final legacy Owner-only response gate.
begin;
create function public.customer_notification_role(p_entity text,p_id uuid) returns text
language plpgsql stable security definer set search_path='' as $$
declare uid uuid:=auth.uid();
begin
 if uid is null then return null;end if;
 if p_entity in ('listing','owner_visit','photoshoot','service') then return 'owner';end if;
 if p_entity in ('enquiry','seeker_visit','concierge_requirement') then return 'seeker';end if;
 if p_entity='concierge_deal' then return public.concierge_deal_role(p_id);end if;
 if p_entity='concierge_service' and exists(select from public.concierge_service_requests r
   join public.concierge_contacts c on c.id=r.contact_id where r.id=p_id and c.account_id=uid) then
  if exists(select from public.owner_service_requests s where s.concierge_request_id=p_id and s.owner_id=uid) then return 'owner';end if;
  return 'seeker';
 end if;
 return null;
end $$;
create function public.customer_notification_visible(p_entity text,p_id uuid) returns boolean
language plpgsql stable security definer set search_path='' as $$
declare role_value text;
begin
 if not public.dual_customer_profiles_enabled() or not (
  exists(select from public.buyer_profiles where user_id=auth.uid()) and exists(select from public.seller_profiles where user_id=auth.uid())) then
  -- Preserve the existing queue for legacy single-profile customers.
  return public.has_active_customer_role('owner') or public.has_active_customer_role('seeker');
 end if;
 role_value:=public.customer_notification_role(p_entity,p_id);
 return public.has_active_customer_role(role_value);
end $$;
revoke all on function public.customer_notification_role(text,uuid),public.customer_notification_visible(text,uuid) from public,anon,authenticated;
grant execute on function public.customer_notification_visible(text,uuid) to authenticated;
alter policy customer_notifications_read on public.customer_notifications using
 (recipient_id=(select auth.uid()) and public.customer_notification_visible(entity_type,entity_id));
alter policy customer_notifications_mark_read on public.customer_notifications using
 (recipient_id=(select auth.uid()) and public.customer_notification_visible(entity_type,entity_id))
 with check (recipient_id=(select auth.uid()) and public.customer_notification_visible(entity_type,entity_id));
create function public.customer_notifications_for_role(p_role text) returns setof public.customer_notifications
language plpgsql stable security definer set search_path='' as $$
begin
 if p_role is null or p_role not in ('owner','seeker') or not public.has_active_customer_role(p_role) then
  raise exception 'Customer role is unavailable' using errcode='42501';end if;
 return query select n.* from public.customer_notifications n where n.recipient_id=auth.uid()
 and (public.customer_notification_role(n.entity_type,n.entity_id)=p_role or not (
 exists(select from public.buyer_profiles where user_id=auth.uid()) and exists(select from public.seller_profiles where user_id=auth.uid())))
 order by n.created_at desc,n.id;
end $$;
revoke all on function public.customer_notifications_for_role(text) from public,anon,authenticated;
grant execute on function public.customer_notifications_for_role(text) to authenticated;

CREATE OR REPLACE FUNCTION public.respond_to_managed_visit_stop(appointment uuid, stop_position smallint, version uuid, available boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare a public.appointments; stop public.managed_visit_stops; who text:=case when public.is_admin() then 'admin' when public.has_active_customer_role('owner') then 'seller' else null end;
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
$function$;

create function public.mark_customer_notifications_for_role(p_role text,notification uuid default null,p_read boolean default true) returns void
language plpgsql security definer set search_path='' as $$
begin
 if p_role is null or p_role not in ('owner','seeker') or p_read is null or not public.has_active_customer_role(p_role) then
   raise exception 'Customer role is unavailable' using errcode='42501';end if;
 update public.customer_notifications n set read_at=case when p_read then coalesce(n.read_at,now()) else null end
 where n.recipient_id=auth.uid() and (notification is null or n.id=notification)
 and (public.customer_notification_role(n.entity_type,n.entity_id)=p_role or not (
 exists(select from public.buyer_profiles where user_id=auth.uid()) and exists(select from public.seller_profiles where user_id=auth.uid())));
end $$;
revoke all on function public.mark_customer_notifications_for_role(text,uuid,boolean) from public,anon,authenticated;
grant execute on function public.mark_customer_notifications_for_role(text,uuid,boolean) to authenticated;
notify pgrst,'reload schema';
commit;
