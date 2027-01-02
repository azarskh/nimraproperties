begin;

-- Contact-only records and registered Owner accounts have independent identity.
-- The Auth ban blocks sign-in; a database-side guard also rejects outstanding JWTs.
alter table public.seller_contacts add column deactivated_at timestamptz;
create table public.owner_access_states (
  account_id uuid primary key references auth.users(id) on delete cascade,
  deactivated_at timestamptz,
  sessions_invalidated_at timestamptz not null,
  prior_banned_until timestamptz
);
alter table public.owner_access_states enable row level security;
revoke all on public.owner_access_states from public,anon,authenticated;

create function public.owner_contact_active(contact uuid) returns boolean
language sql stable security definer set search_path='' as $$
  select exists(select 1 from public.seller_contacts c where c.id=contact and c.deactivated_at is null
    and not exists(select 1 from public.owner_access_states s where s.account_id=c.auth_user_id and s.deactivated_at is not null))
$$;

create function public.owner_account_active(account uuid) returns boolean
language sql stable security definer set search_path='' as $$
  select not exists(select 1 from public.owner_access_states s where s.account_id=account and s.deactivated_at is not null)
    and not exists(select 1 from public.seller_contacts c where c.auth_user_id=account and c.deactivated_at is not null)
$$;

-- An old JWT must never regain access simply because the Owner is reactivated.
-- Auth sessions are removed on deactivation; a new session must have been issued.
create function public.nimra_account_access_allowed() returns boolean
language sql stable security definer set search_path='' as $$
  select auth.uid() is null or (
    exists(select 1 from auth.users u where u.id=auth.uid())
    and public.owner_account_active(auth.uid())
    and not exists(select 1 from public.owner_access_states s where s.account_id=auth.uid()
      and not exists(select 1 from auth.sessions a where a.user_id=auth.uid()
        and a.id::text=auth.jwt()->>'session_id' and a.created_at>=s.sessions_invalidated_at))
  )
$$;

create function public.nimra_owner_request_guard() returns void
language plpgsql stable security definer set search_path='' as $$
begin
  if not public.nimra_account_access_allowed() then
    raise exception 'This Owner account is inactive or requires a fresh sign-in. Contact Nimra.' using errcode='42501';
  end if;
end $$;

revoke execute on function public.owner_contact_active(uuid), public.owner_account_active(uuid),
  public.nimra_account_access_allowed(), public.nimra_owner_request_guard() from public,anon,authenticated;
grant execute on function public.nimra_account_access_allowed(),public.nimra_owner_request_guard() to anon,authenticated,service_role;

-- Guard SECURITY DEFINER RPCs as well as table requests via PostgREST.
-- Do not silently replace any pre-existing API hook.
do $$
begin
  if exists(select 1 from pg_db_role_setting s cross join lateral unnest(s.setconfig) cfg
    where s.setrole=(select oid from pg_roles where rolname='authenticator')
      and cfg like 'pgrst.db_pre_request=%' and cfg<>'pgrst.db_pre_request=public.nimra_owner_request_guard')
  then raise exception 'Existing PostgREST pre-request guard must be composed explicitly';end if;
end $$;
alter role authenticator set pgrst.db_pre_request = 'public.nimra_owner_request_guard';

-- Direct/existing JWT reads also need RLS checks (including Storage).
create policy nimra_owner_access_gate on public.properties as restrictive for all to authenticated
  using ((select public.nimra_account_access_allowed())) with check ((select public.nimra_account_access_allowed()));
create policy nimra_owner_access_gate on public.property_status_requests as restrictive for all to authenticated
  using ((select public.nimra_account_access_allowed())) with check ((select public.nimra_account_access_allowed()));
create policy nimra_owner_access_gate on storage.objects as restrictive for all to authenticated
  using ((select public.nimra_account_access_allowed())) with check ((select public.nimra_account_access_allowed()));

create or replace function public.customer_kind() returns text
language sql stable security definer set search_path='' as $$
  select case when public.is_admin() then 'admin'
  when not public.nimra_account_access_allowed() then 'locked'
  when exists(select from public.password_resets where target=auth.uid() and state='issuing') then 'locked'
  when exists(select from public.buyer_profiles where user_id=auth.uid() and must_change_password)
  or exists(select from public.seller_profiles where user_id=auth.uid() and must_change_password) then 'locked'
  when exists(select from public.buyer_profiles where user_id=auth.uid()) then 'buyer'
  when exists(select from public.seller_profiles where user_id=auth.uid()) then 'seller' else 'guest' end
$$;

-- Resolve either a contact ID or a self-registered Owner profile ID, never staff or Seekers.
create function public.admin_owner_identity(target uuid)
returns table(contact_id uuid, account_id uuid)
language plpgsql stable security definer set search_path='' as $$
begin
  if not coalesce(public.is_admin(),false) then raise exception 'Administrator required' using errcode='42501';end if;
  return query
  select c.id,c.auth_user_id from public.seller_contacts c
  where (c.id=target or c.auth_user_id=target)
     and (c.auth_user_id is null or (
       exists(select 1 from public.seller_profiles p where p.user_id=c.auth_user_id)
       and not exists(select 1 from public.user_roles r where r.user_id=c.auth_user_id)
       and not exists(select 1 from public.buyer_profiles p where p.user_id=c.auth_user_id)))
  union all
  select null::uuid,p.user_id from public.seller_profiles p where p.user_id=target
     and not exists(select 1 from public.seller_contacts c where c.auth_user_id=p.user_id)
     and not exists(select 1 from public.user_roles r where r.user_id=p.user_id)
     and not exists(select 1 from public.buyer_profiles b where b.user_id=p.user_id);
end $$;
revoke execute on function public.admin_owner_identity(uuid) from public,anon,authenticated;

create function public.admin_owner_records() returns table(
  id uuid,auth_user_id uuid,email text,full_name text,phone text,alternate_phone text,address text,
  must_change_password boolean,created_at timestamptz,listing_count bigint,is_active boolean
) language plpgsql stable security definer set search_path='' as $$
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
   and not exists(select 1 from public.buyer_profiles b where b.user_id=c.auth_user_id))
 union all
 select p.user_id,p.user_id,u.email::text,p.full_name,p.phone,p.alternate_phone,p.address,p.must_change_password,p.created_at,
   ((select count(*) from public.seller_applications a where a.owner_user_id=p.user_id)
   +(select count(*) from public.properties l where l.seller_user_id=p.user_id and l.application_id is null))::bigint,
   public.owner_account_active(p.user_id)
 from public.seller_profiles p join auth.users u on u.id=p.user_id
 where not exists(select 1 from public.seller_contacts c where c.auth_user_id=p.user_id)
   and not exists(select 1 from public.user_roles r where r.user_id=p.user_id)
   and not exists(select 1 from public.buyer_profiles b where b.user_id=p.user_id);
end $$;

create function public.admin_update_owner_record(target uuid, owner_name text, owner_email text, owner_phone text,
  owner_alternate_phone text, owner_address text) returns void language plpgsql security definer set search_path='' as $$
declare identity record; stored_email text; previous_email text; previous_phone text;
  phone_value text:=public.concierge_phone(nullif(trim(owner_phone),''));
  alternate_value text:=public.concierge_phone(nullif(trim(owner_alternate_phone),''));
  address_value text:=nullif(trim(owner_address),'');
begin
 select * into strict identity from public.admin_owner_identity(target);
 if identity.contact_id is not null then
   select email,phone into previous_email,previous_phone from public.seller_contacts where id=identity.contact_id for update;
   select * into strict identity from public.admin_owner_identity(target);
 elsif identity.account_id is not null then select email,phone into previous_email,previous_phone from public.seller_profiles where user_id=identity.account_id for update;end if;
 if coalesce(length(trim(owner_name)),0) not between 2 and 100
   or (nullif(trim(owner_phone),'') is not null and phone_value is null)
   or (nullif(trim(owner_alternate_phone),'') is not null and alternate_value is null)
   or length(coalesce(address_value,''))>500 then raise exception 'Enter valid Owner contact information';end if;
 if identity.account_id is not null then
   select u.email into strict stored_email from auth.users u where u.id=identity.account_id for update;
   if lower(trim(stored_email)) is distinct from lower(trim(owner_email)) then raise exception 'The verified sign-in email cannot be changed here';end if;
 end if;
 if identity.contact_id is not null then
   if identity.account_id is null then
     perform public.admin_edit_owner_contact(identity.contact_id,owner_name,owner_email,owner_phone);
   else
     update public.seller_contacts set full_name=trim(owner_name),phone=phone_value where id=identity.contact_id;
   end if;
   update public.seller_contacts set alternate_phone=alternate_value,address=address_value where id=identity.contact_id;
 end if;
 if identity.account_id is not null then
   if exists(select 1 from public.seller_contacts c where c.auth_user_id is distinct from identity.account_id
     and phone_value is not null and public.concierge_phone(c.phone)=phone_value)
   then raise exception 'This phone belongs to another Owner contact';end if;
   update public.seller_profiles set full_name=trim(owner_name),phone=coalesce(phone_value,''),alternate_phone=alternate_value,address=address_value
     where user_id=identity.account_id;
 end if;
 if (identity.account_id is null and nullif(lower(trim(previous_email)),'') is distinct from nullif(lower(trim(owner_email)),''))
    or public.concierge_phone(previous_phone) is distinct from phone_value then
   perform public.revoke_owner_private_capabilities(identity.contact_id,identity.account_id,clock_timestamp());
   if identity.account_id is not null then
     update auth.users set recovery_token='',recovery_sent_at=null where id=identity.account_id;
     delete from auth.one_time_tokens where user_id=identity.account_id and token_type::text='recovery_token';
   end if;
 end if;
 insert into public.activity_logs(actor_id,actor_email,entity_type,entity_id,action)
 values(auth.uid(),auth.jwt()->>'email','owner_accounts',target,'contact_updated');
end $$;

create function public.admin_create_owner_contact(owner_name text,owner_email text,owner_phone text,
 owner_alternate_phone text,owner_address text) returns uuid language plpgsql security definer set search_path='' as $$
declare result uuid;
begin
 if not coalesce(public.is_admin(),false) then raise exception 'Administrator required' using errcode='42501';end if;
 if nullif(trim(owner_email),'') is null and nullif(trim(owner_phone),'') is null then raise exception 'Enter a phone or email';end if;
 if exists(select 1 from auth.users u where lower(trim(u.email))=lower(trim(owner_email))) then
   raise exception 'An account already exists with that email. Open the existing Owner instead.';
 end if;
 insert into public.seller_contacts(full_name) values(trim(owner_name)) returning id into result;
 perform public.admin_update_owner_record(result,owner_name,owner_email,owner_phone,owner_alternate_phone,owner_address);
 return result;
end $$;

-- A verified contact tied to a deactivated Owner must not regain private link access.
create function public.concierge_owner_contact_active(contact uuid) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.concierge_contacts c where c.id=contact
   and (c.owner_contact_id is null or public.owner_contact_active(c.owner_contact_id))
   and (c.account_id is null or public.owner_account_active(c.account_id)))
$$;

create function public.guard_owner_private_link() returns trigger
language plpgsql security definer set search_path='' as $$
declare active boolean;
begin
 if new.revoked_at is not null then return new;end if;
 if tg_table_name='concierge_listing_reviews' then
   active:=public.owner_contact_active(new.owner_contact_id);
 elsif tg_table_name='owner_account_invites' then
   active:=public.owner_contact_active(new.contact_id);
 elsif tg_table_name='concierge_intake_links' then
   active:=public.concierge_owner_contact_active(new.contact_id);
 elsif tg_table_name='concierge_service_share_links' then
   select public.concierge_owner_contact_active(r.contact_id) into active from public.concierge_service_requests r where r.id=new.request_id;
 elsif tg_table_name='concierge_collections' then
   select public.concierge_owner_contact_active(r.contact_id) into active from public.concierge_requirements r where r.id=new.requirement_id;
 end if;
 if not coalesce(active,false) then raise exception 'This Owner contact is inactive. Reactivate it before issuing a new private link';end if;
 return new;
end $$;
create trigger owner_review_active_guard before insert or update on public.concierge_listing_reviews
  for each row execute function public.guard_owner_private_link();
create trigger owner_invitation_active_guard before insert or update on public.owner_account_invites
  for each row execute function public.guard_owner_private_link();
create trigger concierge_intake_owner_active_guard before insert or update on public.concierge_intake_links
  for each row execute function public.guard_owner_private_link();
create trigger concierge_service_share_owner_active_guard before insert or update on public.concierge_service_share_links
  for each row execute function public.guard_owner_private_link();
create trigger concierge_collection_owner_active_guard before insert or update on public.concierge_collections
  for each row execute function public.guard_owner_private_link();
revoke execute on function public.guard_owner_private_link(), public.concierge_owner_contact_active(uuid) from public,anon,authenticated;

create or replace function public.concierge_service_access(request uuid, token text) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.concierge_service_requests r join public.concierge_contacts c on c.id=r.contact_id
   where r.id=request and public.customer_kind()<>'locked'
     and (public.is_admin() or (public.concierge_owner_contact_active(c.id) and (
       c.account_id=auth.uid()
       or (r.expires_at>now() and r.token_hash=public.concierge_token_hash(token))
       or (c.verified_at is not null and exists(select 1 from public.concierge_service_share_links l
         where l.request_id=r.id and l.revoked_at is null and l.expires_at>now()
           and l.token_hash=public.concierge_token_hash(token)))))))
$$;

create or replace function public.concierge_can_read(requirement uuid, access_secret text) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.concierge_requirements r join public.concierge_contacts c on c.id=r.contact_id
   where r.id=requirement and public.customer_kind()<>'locked'
     and (public.is_admin() or (public.concierge_owner_contact_active(c.id) and (
       c.account_id=auth.uid() or ((r.source='website' and c.account_id is null
         or exists(select 1 from public.concierge_intake_links l where l.requirement_id=r.id and l.revoked_at is null))
         and r.created_at>now()-interval '30 days'
         and r.guest_secret_hash=public.concierge_token_hash(access_secret))))))
$$;

create or replace function public.concierge_collection_access(collection uuid, token text, access_secret text) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.concierge_collections l join public.concierge_requirements r on r.id=l.requirement_id
   where l.id=collection and l.expires_at>now() and l.revoked_at is null and public.customer_kind()<>'locked'
     and (public.is_admin() or public.concierge_owner_contact_active(r.contact_id))
     and (l.token_hash=public.concierge_token_hash(token) or public.concierge_can_read(l.requirement_id,access_secret)))
$$;

create function public.revoke_owner_private_capabilities(contact uuid, account uuid, stamp timestamptz) returns void
language plpgsql security definer set search_path='' as $$
begin
   update public.owner_account_invites set revoked_at=stamp where contact_id=contact and revoked_at is null;
   update public.concierge_listing_reviews set revoked_at=stamp where owner_contact_id=contact and revoked_at is null;
   update public.concierge_intake_links l set revoked_at=stamp
     from public.concierge_contacts c where c.id=l.contact_id and l.revoked_at is null
       and (c.owner_contact_id=contact or c.account_id=account);
   update public.concierge_collections l set revoked_at=stamp
     from public.concierge_requirements r join public.concierge_contacts c on c.id=r.contact_id
     where r.id=l.requirement_id and l.revoked_at is null and (c.owner_contact_id=contact or c.account_id=account);
   update public.concierge_requirements r set guest_secret_hash=public.concierge_token_hash(replace(gen_random_uuid()::text||gen_random_uuid()::text,'-',''))
     from public.concierge_contacts c where c.id=r.contact_id and (c.owner_contact_id=contact or c.account_id=account);
   update public.concierge_service_share_links l set revoked_at=stamp
     from public.concierge_service_requests r join public.concierge_contacts c on c.id=r.contact_id
     where r.id=l.request_id and l.revoked_at is null and (c.owner_contact_id=contact or c.account_id=account);
   update public.concierge_service_requests r set expires_at=least(r.expires_at,stamp)
     from public.concierge_contacts c where c.id=r.contact_id and (c.owner_contact_id=contact or c.account_id=account);

end $$;
revoke execute on function public.revoke_owner_private_capabilities(uuid,uuid,timestamptz) from public,anon,authenticated;

create function public.admin_set_owner_active(target uuid, active boolean) returns void
language plpgsql security definer set search_path='' as $$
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
   if not active then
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
 if not active then perform public.revoke_owner_private_capabilities(identity.contact_id,identity.account_id,stamp);end if;
 insert into public.activity_logs(actor_id,actor_email,entity_type,entity_id,action)
   values(auth.uid(),auth.jwt()->>'email','owner_accounts',target,case when active then 'reactivated' else 'deactivated' end);
end $$;

-- Discover every current FK referencing an Owner contact, profile or Auth identity.
-- Session/auth-internal records are credentials; every public business-history link
-- (including even revoked invitations) blocks permanent deletion.
create function public.owner_delete_blocker(contact uuid, account uuid) returns text
language plpgsql stable security definer set search_path='' as $$
declare relation record; linked boolean; key uuid;
begin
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
end $$;

create function public.admin_owner_delete_blocker(target uuid) returns text
language plpgsql stable security definer set search_path='' as $$
declare identity record;
begin
 select * into strict identity from public.admin_owner_identity(target);
 return public.owner_delete_blocker(identity.contact_id,identity.account_id);
end $$;

create function public.admin_delete_owner_record(target uuid, confirmation text) returns void
language plpgsql security definer set search_path='' as $$
declare identity record; reason text;
begin
 if confirmation is distinct from 'DELETE' then raise exception 'Type DELETE to confirm permanent removal';end if;
 select * into strict identity from public.admin_owner_identity(target);
 if identity.contact_id is not null then
   perform 1 from public.seller_contacts where id=identity.contact_id for update;
   -- Account activation may have linked the contact while the Admin waited.
   select * into strict identity from public.admin_owner_identity(target);
 end if;
 if identity.account_id is not null then
   perform 1 from auth.users where id=identity.account_id for update;
   perform 1 from public.seller_profiles where user_id=identity.account_id for update;
 end if;
 reason:=public.owner_delete_blocker(identity.contact_id,identity.account_id);
 if reason is not null then raise exception '%',reason;end if;
 if identity.contact_id is not null then delete from public.seller_contacts where id=identity.contact_id;end if;
 if identity.account_id is not null then delete from auth.users where id=identity.account_id;end if;
 insert into public.activity_logs(actor_id,actor_email,entity_type,entity_id,action)
 values(auth.uid(),auth.jwt()->>'email','owner_accounts',target,'deleted_empty_owner');
end $$;

revoke execute on function public.owner_delete_blocker(uuid,uuid),public.admin_owner_records(),
  public.admin_update_owner_record(uuid,text,text,text,text,text),
  public.admin_create_owner_contact(text,text,text,text,text),public.admin_set_owner_active(uuid,boolean),
  public.admin_owner_delete_blocker(uuid),public.admin_delete_owner_record(uuid,text) from public,anon,authenticated;
grant execute on function public.admin_owner_records(),public.admin_update_owner_record(uuid,text,text,text,text,text),
  public.admin_create_owner_contact(text,text,text,text,text),public.admin_set_owner_active(uuid,boolean),
  public.admin_owner_delete_blocker(uuid),public.admin_delete_owner_record(uuid,text) to authenticated;
-- Service-role-only check for recovery preparation; no user-directory exposure.
grant execute on function public.owner_account_active(uuid) to service_role;
notify pgrst,'reload config';
notify pgrst,'reload schema';
commit;
