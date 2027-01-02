-- Role ownership of service requests is immutable and private. Preserve historical
-- associations without asserting role when the old guest record is ambiguous.
begin;
alter table public.concierge_service_requests add column requester_role text not null default 'legacy'
 check(requester_role in ('owner','seeker','guest','staff','legacy'));
update public.concierge_service_requests r set requester_role=case
 when exists(select 1 from public.owner_service_requests s where s.concierge_request_id=r.id and s.owner_id is not null)
   or r.property_id is not null or r.application_id is not null then 'owner'
 when c.account_id is not null and c.owner_contact_id is null
   and exists(select 1 from public.buyer_profiles b where b.user_id=c.account_id)
   and not exists(select 1 from public.seller_profiles p where p.user_id=c.account_id) then 'seeker'
 when c.account_id is null and c.owner_contact_id is null then 'guest'
 else 'legacy' end
from public.concierge_contacts c where c.id=r.contact_id;

-- Unrelated global auth bans still lock the shared identity. Owner-only suspension
-- does not set banned_until, so Seeker remains available.
create or replace function public.nimra_account_access_allowed() returns boolean
language sql stable security definer set search_path='' as $$
select auth.uid() is null or (
 exists(select from auth.users where id=auth.uid()) and (
 (public.dual_customer_profiles_enabled()
  and exists(select from public.seller_profiles where user_id=auth.uid())
  and exists(select from public.buyer_profiles where user_id=auth.uid())
  and exists(select from auth.users u where u.id=auth.uid() and (u.banned_until is null or u.banned_until<=now())))
 or (not (public.dual_customer_profiles_enabled()
    and exists(select from public.seller_profiles where user_id=auth.uid())
    and exists(select from public.buyer_profiles where user_id=auth.uid()))
  and public.owner_account_active(auth.uid())
  and not exists(select 1 from public.owner_access_states s where s.account_id=auth.uid()
    and not exists(select 1 from auth.sessions a where a.user_id=auth.uid()
      and a.id::text=auth.jwt()->>'session_id' and a.created_at>=s.sessions_invalidated_at)))))
$$;

-- An explicitly Seeker-created service stays accessible independently of the
-- Owner role. Old ambiguous guest/Owner contact records fail closed on suspension.
create or replace function public.concierge_service_context_active(request uuid) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.concierge_service_requests r join public.concierge_contacts c on c.id=r.contact_id
 where r.id=request and (
 (public.dual_customer_profiles_enabled() and r.requester_role='seeker' and c.account_id is not null
   and exists(select from public.buyer_profiles b where b.user_id=c.account_id))
 or ((c.owner_contact_id is null or public.owner_contact_active(c.owner_contact_id))
     and (c.account_id is null or public.owner_account_active(c.account_id))))
 and not exists(select 1 from public.owner_service_requests s where s.concierge_request_id=r.id
   and s.owner_id is not null and not public.owner_account_active(s.owner_id)))
$$;
create or replace function public.concierge_service_access(request uuid,token text) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.concierge_service_requests r join public.concierge_contacts c on c.id=r.contact_id
 where r.id=request and public.customer_kind()<>'locked' and
 (public.is_admin() or (public.concierge_service_context_active(r.id) and (
 (c.account_id=auth.uid() and (
  not public.dual_customer_profiles_enabled()
  or (r.requester_role='owner' and public.has_active_customer_role('owner'))
  or (r.requester_role='seeker' and public.has_active_customer_role('seeker'))
  or (r.requester_role in ('guest','staff','legacy') and
    (case when c.owner_contact_id is not null then public.has_active_customer_role('owner')
    else public.has_active_customer_role('owner') or public.has_active_customer_role('seeker') end))))
 or (r.expires_at>now() and r.token_hash=public.concierge_token_hash(token))
 or (c.verified_at is not null and exists(select 1 from public.concierge_service_share_links l
 where l.request_id=r.id and l.revoked_at is null and l.expires_at>now() and l.token_hash=public.concierge_token_hash(token)))))))
$$;

create or replace function public.customer_notification_role(p_entity text,p_id uuid) returns text
language plpgsql stable security definer set search_path='' as $$
declare uid uuid:=auth.uid(); request_role text; linked_owner uuid;
begin
 if uid is null then return null;end if;
 if p_entity in ('listing','owner_visit','photoshoot','service') then return 'owner';end if;
 if p_entity in ('enquiry','seeker_visit','concierge_requirement') then return 'seeker';end if;
 if p_entity='concierge_deal' then return public.concierge_deal_role(p_id);end if;
 if p_entity='concierge_service' then
  select r.requester_role,c.owner_contact_id into request_role,linked_owner from public.concierge_service_requests r
   join public.concierge_contacts c on c.id=r.contact_id where r.id=p_id and c.account_id=uid;
  if request_role in ('owner','seeker') then return request_role;end if;
  if linked_owner is not null then return 'owner';end if;
  if request_role is not null then return 'seeker';end if;
 end if;
 return null;
end $$;

CREATE OR REPLACE FUNCTION public.submit_concierge_services_core(form jsonb, request_key uuid, access_secret text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare kana text:=public.customer_kind(); source_channel text:=form->>'source';
  phone_value text:=public.concierge_phone(form->>'phone'); email_value text:=nullif(trim(form->>'email'),'');
  contact uuid; property uuid; application uuid; app_row public.seller_applications; location_value text:=trim(form->>'location'); account uuid; owner_account uuid; line uuid; item record;
  service_request public.concierge_service_requests; signature bytea:=public.concierge_token_hash(access_secret);
begin
  if request_key is null or signature is null or kana='locked'
    or coalesce(source_channel,'') not in ('website','phone','whatsapp')
    or (source_channel<>'website' and kana<>'admin')
    or coalesce(length(trim(form->>'name')),0) not between 2 and 100
    or coalesce(length(trim(form->>'location')),0) not between 2 and 150
    or phone_value is null or (email_value is not null and (length(email_value)>254 or email_value !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'))
    or coalesce(form->>'contact_via','') not in ('website','phone','whatsapp')
    or form->'consent' is distinct from 'true'::jsonb or jsonb_typeof(form->'items') is distinct from 'array'
    or jsonb_array_length(form->'items') not between 1 and 8 or pg_column_size(form)>14000
  then raise exception 'Check the property details, contact consent and selected services';end if;
  if exists(select 1 from jsonb_array_elements(form->'items') e left join public.owner_services s
      on s.code=e->>'code' and s.available and s.code not in ('video','promotion')
      where s.code is null or coalesce(length(trim(e->>'notes')),0) not between 5 and 1500)
    or jsonb_array_length(form->'items')<>(select count(distinct e->>'code') from jsonb_array_elements(form->'items') e)
  then raise exception 'Select distinct available services and describe the work needed';end if;
  property:=nullif(form->>'property_id','')::uuid;
  if kana in ('seller','buyer') then account:=auth.uid();end if;
  if kana='seller' then owner_account:=auth.uid();end if;
  if property is not null and not exists(select 1 from public.properties p where p.id=property
    and p.deleted_at is null and p.status in ('published','draft') and p.slug not like 'demo-%' and p.seller_user_id=owner_account)
  then raise exception 'Choose one of your own listings';end if;
  application:=nullif(form->>'application_id','')::uuid;
  if application is not null then
    if owner_account is null or property is not null then raise exception 'Choose one of your own pending submissions';end if;
    select a.* into app_row from public.seller_applications a where a.id=application
      and a.owner_user_id=owner_account and a.property_id is null
      and a.status in ('pending_review','under_verification','changes_requested','awaiting_payment','ready_to_publish') for share;
    if not found then raise exception 'Choose one of your own pending submissions';end if;
    -- Trusted snapshot of the selected private application; the existing workbook location keeps its reference.
    location_value:=left(concat_ws(', ',nullif(trim(app_row.ref_code),''),nullif(trim(app_row.title),''),nullif(trim(app_row.locality),'')),150);
    if coalesce(length(location_value),0)<2 then raise exception 'Pending submission lacks property details';end if;
  end if;


  perform pg_advisory_xact_lock(hashtextextended(request_key::text,1));
  select r.* into service_request from public.concierge_service_requests r
    where r.request_key=submit_concierge_services_core.request_key;
  if found then
    if service_request.token_hash is distinct from signature then raise exception 'Start a new service request';end if;
    return jsonb_build_object('id',service_request.id,'reference',service_request.reference);
  end if;
  if account is not null then
    insert into public.concierge_contacts as c(account_id,full_name,phone,email,contact_via)
      values(account,trim(form->>'name'),phone_value,email_value,form->>'contact_via')
      on conflict(account_id) do update set contact_via=excluded.contact_via,consent_at=now(),updated_at=now()
      returning c.id into contact;
  else
    insert into public.concierge_contacts(full_name,phone,email,contact_via)
      values(trim(form->>'name'),phone_value,email_value,form->>'contact_via') returning id into contact;
  end if;
  insert into public.concierge_service_requests(contact_id,source,location,property_id,application_id,preferred_date,request_key,token_hash,requester_role)
    values(contact,source_channel,location_value,property,application,nullif(form->>'preferred_date','')::date,request_key,signature,case kana when 'seller' then 'owner' when 'buyer' then 'seeker' when 'admin' then 'staff' else 'guest' end)
    returning * into service_request;
  for item in select e->>'code' as code,trim(e->>'notes') as notes from jsonb_array_elements(form->'items') e loop
    insert into public.appointments(kind,seller,property_id,preferences)
      values('assistance',owner_account,property,item.notes) returning id into line;
    insert into public.owner_service_requests(id,owner_id,property_id,service_code,request_notes,concierge_request_id)
      values(line,owner_account,property,item.code,item.notes,service_request.id);
  end loop;
  return jsonb_build_object('id',service_request.id,'reference',service_request.reference);
end;
$function$;

CREATE OR REPLACE FUNCTION public.admin_set_owner_active(target uuid, active boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare identity record; previous_active boolean; previous_ban timestamptz; stamp timestamptz:=clock_timestamp();
declare permanent_ban constant timestamptz:='9999-12-31 00:00:00+00';
begin
 if active is null then raise exception 'Choose a valid account state';end if;
 select * into strict identity from public.admin_owner_identity(target);
 if identity.contact_id is not null then
   perform 1 from public.seller_contacts where id=identity.contact_id for update;
   -- Account activation may have linked the contact while the Admin waited.
   select * into strict identity from public.admin_owner_identity(target);
 end if;
 if identity.account_id is not null then select banned_until into strict previous_ban from auth.users where id=identity.account_id for update;end if;
 previous_active:=case when identity.contact_id is not null then public.owner_contact_active(identity.contact_id)
   else public.owner_account_active(identity.account_id) end;
 if previous_active=active then return;end if;
 if identity.contact_id is not null then update public.seller_contacts set deactivated_at=case when active then null else stamp end where id=identity.contact_id;end if;
 if identity.account_id is not null then
     if public.dual_customer_profiles_enabled() and exists(select from public.buyer_profiles b where b.user_id=identity.account_id) then
       -- Shared sign-in stays available. This is an Owner-only security epoch.
       insert into public.owner_access_states(account_id,deactivated_at,sessions_invalidated_at,prior_banned_until)
         values(identity.account_id,case when active then null else stamp end,stamp,null)
         on conflict(account_id) do update set deactivated_at=excluded.deactivated_at,
          sessions_invalidated_at=excluded.sessions_invalidated_at,prior_banned_until=null;
     elsif not active then
     insert into public.owner_access_states(account_id,deactivated_at,sessions_invalidated_at,prior_banned_until)
       values(identity.account_id,stamp,stamp,previous_ban)
       on conflict(account_id) do update set deactivated_at=excluded.deactivated_at,
          sessions_invalidated_at=excluded.sessions_invalidated_at,prior_banned_until=excluded.prior_banned_until;
     update auth.users set banned_until=permanent_ban,recovery_token='',recovery_sent_at=null where id=identity.account_id;
     delete from auth.sessions where user_id=identity.account_id;
     delete from auth.refresh_tokens where user_id=identity.account_id::text;
     delete from auth.one_time_tokens where user_id=identity.account_id;
   else
     update auth.users u set banned_until=s.prior_banned_until
       from public.owner_access_states s where u.id=identity.account_id and s.account_id=u.id and u.banned_until=permanent_ban;
     update public.owner_access_states set deactivated_at=null,prior_banned_until=null where account_id=identity.account_id;
   end if;
 end if;
 if not active then
     if public.dual_customer_profiles_enabled() and exists(select from public.buyer_profiles b where b.user_id=identity.account_id) then
       -- Only Owner capabilities are revoked, never Seeker requests/collections.
       update public.owner_account_invites set revoked_at=stamp where contact_id=identity.contact_id and revoked_at is null;
       update public.concierge_listing_reviews r set revoked_at=stamp where r.revoked_at is null
         and (r.owner_contact_id=identity.contact_id or exists(select 1 from public.properties p where p.id=r.property_id and p.seller_user_id=identity.account_id));
       update public.concierge_service_share_links l set revoked_at=stamp where l.revoked_at is null
         and exists(select 1 from public.concierge_service_requests r join public.concierge_contacts c on c.id=r.contact_id where r.id=l.request_id and r.requester_role<>'seeker' and (c.account_id=identity.account_id or c.owner_contact_id=identity.contact_id or exists(select from public.owner_service_requests s where s.concierge_request_id=r.id and s.owner_id=identity.account_id)));
       update public.concierge_service_requests r set expires_at=least(r.expires_at,stamp),token_hash=public.concierge_token_hash(replace(gen_random_uuid()::text||gen_random_uuid()::text,'-',''))
         where r.requester_role<>'seeker' and (exists(select from public.concierge_contacts c where c.id=r.contact_id and (c.account_id=identity.account_id or c.owner_contact_id=identity.contact_id)) or exists(select from public.owner_service_requests s where s.concierge_request_id=r.id and s.owner_id=identity.account_id));
     else perform public.revoke_owner_private_capabilities(identity.contact_id,identity.account_id,stamp);
     end if;
   end if;
 insert into public.activity_logs(actor_id,actor_email,entity_type,entity_id,action)
   values(auth.uid(),auth.jwt()->>'email','owner_accounts',target,case when active then 'reactivated' else 'deactivated' end);
end $function$;

notify pgrst,'reload schema';
commit;
