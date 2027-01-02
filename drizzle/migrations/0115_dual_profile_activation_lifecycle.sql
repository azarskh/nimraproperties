-- Phase 3: real activation path and separate Owner-role security epoch.
-- Do not enable until all mixed-context and private capability changes are reviewed.
begin;
create function public.dual_customer_profiles_enabled() returns boolean
language sql immutable security definer set search_path='' as $$select false$$;
revoke all on function public.dual_customer_profiles_enabled() from public,anon,authenticated;
create or replace function public.nimra_account_access_allowed() returns boolean
language sql stable security definer set search_path='' as $$
select auth.uid() is null or (exists(select from auth.users where id=auth.uid()) and (
 (public.dual_customer_profiles_enabled() and exists(select from public.seller_profiles where user_id=auth.uid()) and exists(select from public.buyer_profiles where user_id=auth.uid()))
 or (public.owner_account_active(auth.uid()) and not exists(select 1 from public.owner_access_states s where s.account_id=auth.uid()
 and not exists(select 1 from auth.sessions a where a.user_id=auth.uid() and a.id::text=auth.jwt()->>'session_id' and a.created_at>=s.sessions_invalidated_at)) )
))
$$;
create or replace function public.customer_access() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare uid uuid:=auth.uid(); om boolean:=false; sm boolean:=false; enabled boolean:=public.dual_customer_profiles_enabled(); locked boolean:=false; staff boolean:=false;
begin
 if uid is not null then
  staff:=public.is_admin();
  if not staff then
   select exists(select from public.seller_profiles where user_id=uid),exists(select from public.buyer_profiles where user_id=uid) into om,sm;
   locked:=not public.nimra_account_access_allowed()
    or exists(select from public.password_resets where target=uid and state='issuing')
    or exists(select from public.buyer_profiles where user_id=uid and must_change_password)
    or exists(select from public.seller_profiles where user_id=uid and must_change_password)
    or (om and sm and not enabled);
   if om and not locked then
    om:=public.owner_account_active(uid) and not exists(select 1 from public.owner_access_states s where s.account_id=uid
      and not exists(select 1 from auth.sessions a where a.user_id=uid and a.id::text=auth.jwt()->>'session_id' and a.created_at>=s.sessions_invalidated_at));
   end if;
  end if;
 end if;
 return jsonb_build_object('owner',om and not locked and not staff,'seeker',sm and not locked and not staff,'admin',staff,'locked',locked,'dual_enabled',enabled);
end $$;
create or replace function public.customer_kind() returns text
language plpgsql stable security definer set search_path='' as $$
declare access jsonb:=public.customer_access(); intent text:=current_setting('nimra.customer_role',true);
begin
 if (access->>'admin')::boolean then return 'admin';end if;
 if (access->>'locked')::boolean then return 'locked';end if;
 if intent in ('owner','seeker') and (access->>intent)::boolean then return case when intent='owner' then 'seller' else 'buyer' end;end if;
 if (access->>'seeker')::boolean then return 'buyer';end if;
 if (access->>'owner')::boolean then return 'seller';end if;
 return 'guest';
end $$;
create or replace function public.handle_auth_user_seller_profile() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if lower(coalesce(new.email,''))='nimra.properties09@gmail.com' or new.raw_user_meta_data->>'account_kind'='buyer' then return new;end if;
 insert into public.seller_profiles(user_id,email,full_name,phone)
 values(new.id,coalesce(new.email,''),coalesce(new.raw_user_meta_data->>'full_name',''),coalesce(new.raw_user_meta_data->>'phone',''))
 on conflict(user_id) do update set email=excluded.email,
 full_name=case when public.seller_profiles.full_name='' then excluded.full_name else public.seller_profiles.full_name end,
 phone=case when public.seller_profiles.phone='' then excluded.phone else public.seller_profiles.phone end;
 return new;
end $$;
create or replace function public.exclude_buyer_profile() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if exists(select from public.buyer_profiles where user_id=new.user_id) and not public.dual_customer_profiles_enabled() then return null;end if;
 return new;
end $$;
create or replace function public.activate_customer_profile(p_role text,p_name text,p_phone text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid(); access jsonb; email_value text; phone_value text:=public.concierge_phone(trim(p_phone));
begin
 if uid is null then raise exception 'Sign in to manage your profiles' using errcode='42501';end if;
 if p_role is null or p_role not in ('owner','seeker') then raise exception 'Choose Owner or Seeker' using errcode='22023';end if;
 select lower(trim(u.email)) into strict email_value from auth.users u where u.id=uid for update;
 access:=public.customer_access();
 if (access->>'admin')::boolean or (access->>'locked')::boolean or exists(select from public.user_roles where user_id=uid) then
  raise exception 'Customer profile activation is unavailable for this account' using errcode='42501';end if;
 if (access->>p_role)::boolean then return access;end if;
 if not public.dual_customer_profiles_enabled() then raise exception 'Adding another customer profile is not available yet' using errcode='0A000';end if;
 if not ((access->>'owner')::boolean or (access->>'seeker')::boolean) then raise exception 'Complete your existing account first' using errcode='42501';end if;
 if p_role='owner' and exists(select from public.seller_profiles where user_id=uid) then raise exception 'Owner access is inactive or requires a fresh sign-in. Contact Nimra.' using errcode='42501';end if;
 if email_value is null or length(email_value)>254 or coalesce(length(trim(p_name)),0) not between 2 and 100 or phone_value is null then raise exception 'Enter valid contact information' using errcode='22023';end if;
 if p_role='owner' then
  perform pg_advisory_xact_lock(hashtextextended('owner-contact:'||email_value,0));
  if exists(select 1 from public.seller_contacts c where (lower(trim(c.email))=email_value or public.concierge_phone(c.phone)=phone_value) and c.auth_user_id is distinct from uid) then
   raise exception 'An existing Owner contact needs a verified setup link from Nimra' using errcode='42501';end if;
  insert into public.seller_profiles(user_id,email,full_name,phone) values(uid,email_value,trim(p_name),phone_value) on conflict(user_id) do nothing;
 else
  insert into public.buyer_profiles(user_id,email,full_name,phone) values(uid,email_value,trim(p_name),phone_value) on conflict(user_id) do nothing;
 end if;
 return public.customer_access();
end $$;
create function public.set_customer_rpc_intent(p_role text) returns void
language plpgsql security definer set search_path='' as $$
begin
 if p_role is null or p_role not in ('owner','seeker') or not public.has_active_customer_role(p_role) then raise exception 'Customer role is unavailable' using errcode='42501';end if;
 perform set_config('nimra.customer_role',p_role,true);
end $$;
revoke all on function public.set_customer_rpc_intent(text) from public,anon,authenticated;

CREATE OR REPLACE FUNCTION public.admin_owner_identity(target uuid)
 RETURNS TABLE(contact_id uuid, account_id uuid)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if not coalesce(public.is_admin(),false) then raise exception 'Administrator required' using errcode='42501';end if;
  return query
  select c.id,c.auth_user_id from public.seller_contacts c
  where (c.id=target or c.auth_user_id=target)
     and (c.auth_user_id is null or (
       exists(select 1 from public.seller_profiles p where p.user_id=c.auth_user_id)
       and not exists(select 1 from public.user_roles r where r.user_id=c.auth_user_id)
       and (public.dual_customer_profiles_enabled() or not exists(select 1 from public.buyer_profiles p where p.user_id=c.auth_user_id))))
  union all
  select null::uuid,p.user_id from public.seller_profiles p where p.user_id=target
     and not exists(select 1 from public.seller_contacts c where c.auth_user_id=p.user_id)
     and not exists(select 1 from public.user_roles r where r.user_id=p.user_id)
     and (public.dual_customer_profiles_enabled() or not exists(select 1 from public.buyer_profiles b where b.user_id=p.user_id));
end $function$;

CREATE OR REPLACE FUNCTION public.admin_owner_records()
 RETURNS TABLE(id uuid, auth_user_id uuid, email text, full_name text, phone text, alternate_phone text, address text, must_change_password boolean, created_at timestamp with time zone, listing_count bigint, is_active boolean)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
 if not coalesce(public.is_admin(),false) then raise exception 'Administrator required' using errcode='42501';end if;
 return query
 select c.id,c.auth_user_id,coalesce(u.email::text,c.email),coalesce(nullif(p.full_name,''),c.full_name),
   coalesce(nullif(p.phone,''),c.phone),coalesce(p.alternate_phone,c.alternate_phone),coalesce(p.address,c.address),
   coalesce(p.must_change_password,false),c.created_at,
   ((select count(*) from public.seller_applications a where a.seller_contact_id=c.id or a.owner_user_id=c.auth_user_id)
   +(select count(*) from public.properties l where (l.seller_contact_id=c.id or l.seller_user_id=c.auth_user_id) and l.application_id is null))::bigint,
   public.owner_contact_active(c.id)
 from public.seller_contacts c
 left join public.seller_profiles p on p.user_id=c.auth_user_id
 left join auth.users u on u.id=c.auth_user_id
 where c.auth_user_id is null or (p.user_id is not null
   and not exists(select 1 from public.user_roles r where r.user_id=c.auth_user_id)
   and (public.dual_customer_profiles_enabled() or not exists(select 1 from public.buyer_profiles b where b.user_id=c.auth_user_id)))
 union all
 select p.user_id,p.user_id,u.email::text,p.full_name,p.phone,p.alternate_phone,p.address,p.must_change_password,p.created_at,
   ((select count(*) from public.seller_applications a where a.owner_user_id=p.user_id)
   +(select count(*) from public.properties l where l.seller_user_id=p.user_id and l.application_id is null))::bigint,
   public.owner_account_active(p.user_id)
 from public.seller_profiles p join auth.users u on u.id=p.user_id
 where not exists(select 1 from public.seller_contacts c where c.auth_user_id=p.user_id)
   and not exists(select 1 from public.user_roles r where r.user_id=p.user_id)
   and (public.dual_customer_profiles_enabled() or not exists(select 1 from public.buyer_profiles b where b.user_id=p.user_id));
end $function$;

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
         and exists(select 1 from public.owner_service_requests s where s.concierge_request_id=l.request_id and s.owner_id=identity.account_id);
       update public.concierge_service_requests r set expires_at=least(r.expires_at,stamp)
         where exists(select 1 from public.owner_service_requests s where s.concierge_request_id=r.id and s.owner_id=identity.account_id);
     else perform public.revoke_owner_private_capabilities(identity.contact_id,identity.account_id,stamp);
     end if;
   end if;
 insert into public.activity_logs(actor_id,actor_email,entity_type,entity_id,action)
   values(auth.uid(),auth.jwt()->>'email','owner_accounts',target,case when active then 'reactivated' else 'deactivated' end);
end $function$;

CREATE OR REPLACE FUNCTION public.owner_delete_blocker(contact uuid, account uuid)
 RETURNS text
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare relation record; linked boolean; key uuid;
begin
   if account is not null and exists(select from public.buyer_profiles where user_id=account) then return 'This sign-in also has a Seeker profile. Retain the account and deactivate Owner access instead.';end if;
   if account is not null and public.owner_account_active(account) then return 'Deactivate this registered Owner before permanent deletion.';end if;
 for relation in
   select n.nspname schema_name,c.relname table_name,a.attname column_name,f.confrelid
   from pg_constraint f join pg_class c on c.oid=f.conrelid join pg_namespace n on n.oid=c.relnamespace
   join pg_attribute a on a.attrelid=c.oid and a.attnum=f.conkey[1]
   where f.contype='f' and cardinality(f.conkey)=1 and n.nspname='public' and f.confrelid in
     ('public.seller_contacts'::regclass,'public.seller_profiles'::regclass,'auth.users'::regclass)
     and not (f.confrelid='auth.users'::regclass and c.relname in ('seller_contacts','seller_profiles','owner_access_states'))
 loop
   key:=case when relation.confrelid='public.seller_contacts'::regclass then contact else account end;
   if key is null then continue;end if;
   execute format('select exists(select 1 from %I.%I where %I=$1)',relation.schema_name,relation.table_name,relation.column_name)
     into linked using key;
   if linked then return 'This Owner has a linked listing, request or account history. Retain the record and deactivate access instead.';end if;
 end loop;
 if account is not null and (
   exists(select 1 from public.activity_logs a where a.actor_id=account)
   or exists(select 1 from storage.objects o where o.owner=account or o.owner_id=account::text or split_part(o.name,'/',1)=account::text))
 then return 'This Owner has activity history or uploaded files. Retain the record and deactivate access instead.';end if;
 return null;
end $function$;


create function public.calendar_items_for_role(p_role text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare previous text:=current_setting('nimra.customer_role',true);result jsonb;
begin
 perform public.set_customer_rpc_intent(p_role);
 result:=public.calendar_items();
 perform set_config('nimra.customer_role',coalesce(previous,''),true);
 return result;
end $$;
revoke all on function public.calendar_items_for_role(text) from public,anon,authenticated;
grant execute on function public.calendar_items_for_role(text) to authenticated;

create function public.managed_visit_itinerary_for_role(p_role text,appointment uuid default null) returns jsonb
language plpgsql security definer set search_path='' as $$
declare previous text:=current_setting('nimra.customer_role',true);result jsonb;
begin
 perform public.set_customer_rpc_intent(p_role);
 result:=public.managed_visit_itinerary(appointment);
 perform set_config('nimra.customer_role',coalesce(previous,''),true);
 return result;
end $$;
revoke all on function public.managed_visit_itinerary_for_role(text,uuid) from public,anon,authenticated;
grant execute on function public.managed_visit_itinerary_for_role(text,uuid) to authenticated;

create function public.calendar_action_for_role(p_role text,payload jsonb) returns void
language plpgsql security definer set search_path='' as $$
declare previous text:=current_setting('nimra.customer_role',true);
begin
 perform public.set_customer_rpc_intent(p_role);
 perform public.calendar_action(payload);
 perform set_config('nimra.customer_role',coalesce(previous,''),true);
 return;
end $$;
revoke all on function public.calendar_action_for_role(text,jsonb) from public,anon,authenticated;
grant execute on function public.calendar_action_for_role(text,jsonb) to authenticated;

create function public.submit_concierge_services_with_terms_for_role(p_role text,form jsonb,request_key uuid,access_secret text,terms_version text,accepted_terms boolean,assisted boolean default false) returns jsonb
language plpgsql security definer set search_path='' as $$
declare previous text:=current_setting('nimra.customer_role',true);result jsonb;
begin
 perform public.set_customer_rpc_intent(p_role);
 result:=public.submit_concierge_services_with_terms(form,request_key,access_secret,terms_version,accepted_terms,assisted);
 perform set_config('nimra.customer_role',coalesce(previous,''),true);
 return result;
end $$;
revoke all on function public.submit_concierge_services_with_terms_for_role(text,jsonb,uuid,text,text,boolean,boolean) from public,anon,authenticated;
grant execute on function public.submit_concierge_services_with_terms_for_role(text,jsonb,uuid,text,text,boolean,boolean) to authenticated;

notify pgrst,'reload schema';
commit;
