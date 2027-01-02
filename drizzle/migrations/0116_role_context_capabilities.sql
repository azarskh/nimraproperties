-- Phase 4: shared person context with role-scoped owner capabilities and verified invites.
-- Hard release gate remains off. No account or data merger.
begin;
create or replace function public.concierge_owner_contact_active(contact uuid) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.concierge_contacts c where c.id=contact and (
 (public.dual_customer_profiles_enabled() and c.account_id is not null and exists(select from public.buyer_profiles where user_id=c.account_id))
 or ((c.owner_contact_id is null or public.owner_contact_active(c.owner_contact_id)) and
 (c.account_id is null or public.owner_account_active(c.account_id)))))
$$;
create function public.concierge_service_context_active(request uuid) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.concierge_service_requests r join public.concierge_contacts c on c.id=r.contact_id
 where r.id=request and public.concierge_owner_contact_active(c.id)
 and not exists(select 1 from public.owner_service_requests s
 where s.concierge_request_id=r.id and s.owner_id is not null and not public.owner_account_active(s.owner_id)))
$$;
revoke all on function public.concierge_service_context_active(uuid) from public,anon,authenticated;
create or replace function public.guard_owner_private_link() returns trigger
language plpgsql security definer set search_path='' as $$
declare active boolean;
begin
 if new.revoked_at is not null then return new;end if;
 if tg_table_name='concierge_listing_reviews' then active:=public.owner_contact_active(new.owner_contact_id);
 elsif tg_table_name='owner_account_invites' then active:=public.owner_contact_active(new.contact_id);
 elsif tg_table_name='concierge_intake_links' then active:=public.concierge_owner_contact_active(new.contact_id);
 elsif tg_table_name='concierge_service_share_links' then active:=public.concierge_service_context_active(new.request_id);
 elsif tg_table_name='concierge_collections' then
 select public.concierge_owner_contact_active(r.contact_id) into active from public.concierge_requirements r where r.id=new.requirement_id;
 end if;
 if not coalesce(active,false) then raise exception 'This Owner contact is inactive. Reactivate access before issuing a new private link';end if;
 return new;
end $$;
create or replace function public.concierge_service_access(request uuid, token text) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.concierge_service_requests r join public.concierge_contacts c on c.id=r.contact_id
 where r.id=request and public.customer_kind()<>'locked' and
 (public.is_admin() or (public.concierge_service_context_active(r.id) and (
 (c.account_id=auth.uid() and (not exists(select 1 from public.owner_service_requests s where s.concierge_request_id=r.id and s.owner_id=c.account_id)
     or public.has_active_customer_role('owner')))
 or (r.expires_at>now() and r.token_hash=public.concierge_token_hash(token))
 or (c.verified_at is not null and exists(select 1 from public.concierge_service_share_links l
 where l.request_id=r.id and l.revoked_at is null and l.expires_at>now() and l.token_hash=public.concierge_token_hash(token)))))))
$$;
-- Prevent a UID from appearing as both parties to new bookings and deals.
create function public.prevent_same_customer_visit() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.kind='visit' and new.buyer is not null and (
 new.buyer=new.seller or exists(select from public.properties p left join public.seller_contacts c on c.id=p.seller_contact_id
 where p.id=new.property_id and (p.seller_user_id=new.buyer or c.auth_user_id=new.buyer))) then
 raise exception 'You cannot request a guided visit for your own property' using errcode='23514';end if;
 return new;
end $$;
create trigger prevent_same_customer_visit before insert or update of buyer,seller,property_id,kind on public.appointments
 for each row execute function public.prevent_same_customer_visit();
create function public.prevent_same_customer_visit_stop() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if exists(select 1 from public.managed_visit_requests r join public.properties p on p.id=new.property_id
 left join public.seller_contacts c on c.id=p.seller_contact_id where r.appointment_id=new.appointment_id
 and (r.buyer_id=p.seller_user_id or r.buyer_id=c.auth_user_id)) then
 raise exception 'You cannot request a guided visit for your own property' using errcode='23514';end if;
 return new;
end $$;
create trigger prevent_same_customer_visit_stop before insert or update of property_id,appointment_id on public.managed_visit_stops
 for each row execute function public.prevent_same_customer_visit_stop();
create function public.prevent_same_customer_deal() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if exists(select from public.concierge_requirements r join public.concierge_contacts c on c.id=r.contact_id join public.seller_contacts o on o.id=new.owner_contact_id
 where r.id=new.requirement_id and c.account_id is not null and c.account_id=o.auth_user_id) then
 raise exception 'Owner and Seeker must be different people for this transaction' using errcode='23514';end if;
 return new;
end $$;
create trigger prevent_same_customer_deal before insert or update of requirement_id,owner_contact_id on public.concierge_deals
 for each row execute function public.prevent_same_customer_deal();
revoke all on function public.prevent_same_customer_visit(),public.prevent_same_customer_visit_stop(),public.prevent_same_customer_deal() from public,anon,authenticated;

CREATE OR REPLACE FUNCTION public.admin_edit_owner_contact(contact uuid, owner_name text, owner_email text, owner_phone text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare c public.seller_contacts;
  email_value text:=nullif(lower(trim(owner_email)),'');
  phone_value text:=public.concierge_phone(owner_phone);
begin
  if not coalesce(public.is_admin(),false) then raise exception 'Administrator required' using errcode='42501';end if;
  if coalesce(length(trim(owner_name)),0) not between 2 and 100
    or (email_value is not null and (length(email_value)>254 or email_value !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'))
    or (nullif(trim(owner_phone),'') is not null and phone_value is null)
  then raise exception 'Enter valid Owner contact information';end if;
  if email_value is not null then
    perform pg_advisory_xact_lock(hashtextextended('owner-contact:'||email_value,0));
  end if;
  select * into strict c from public.seller_contacts where id=contact for update;
  if c.auth_user_id is not null and lower(trim(c.email)) is distinct from email_value
  then raise exception 'The linked sign-in email cannot be changed here';end if;
  if exists(select 1 from public.seller_contacts x where x.id<>contact and (lower(trim(x.email))=email_value or public.concierge_phone(x.phone)=phone_value))
    or exists(select 1 from auth.users u where lower(trim(u.email))=email_value
      and u.id is distinct from c.auth_user_id
      and (exists(select 1 from public.user_roles r where r.user_id=u.id)
        or (not public.dual_customer_profiles_enabled() and exists(select 1 from public.buyer_profiles b where b.user_id=u.id))
        or exists(select 1 from public.seller_contacts x where x.auth_user_id=u.id)))
  then raise exception 'This email belongs to a different account or contact';end if;
  update public.seller_contacts set full_name=trim(owner_name),email=email_value,phone=phone_value where id=contact;
  if lower(trim(c.email)) is distinct from email_value or public.concierge_phone(c.phone) is distinct from phone_value then
    update public.owner_account_invites i set revoked_at=now()
      where i.contact_id=contact and i.revoked_at is null and i.claimed_at is null;
  end if;
end;
$function$;

CREATE OR REPLACE FUNCTION public.admin_prepare_owner_account_invite(contact uuid, verified boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare c public.seller_contacts; invite uuid;
  recipient text; recipient_phone text;
  token text:=replace(gen_random_uuid()::text||gen_random_uuid()::text,'-','');
begin
  if not coalesce(public.is_admin(),false) or verified is distinct from true
  then raise exception 'Administrator contact verification required' using errcode='42501';end if;
  select * into strict c from public.seller_contacts where id=contact for update;
  recipient:=lower(trim(c.email));
  recipient_phone:=public.concierge_phone(c.phone);
  if c.auth_user_id is not null then raise exception 'This Owner already has account access';end if;
  if recipient is null or length(recipient)>254 or recipient !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
    or recipient_phone is null then raise exception 'Add a valid verified email and mobile number';end if;
  if exists(select 1 from public.seller_contacts x where x.id<>contact and (lower(trim(x.email))=recipient or public.concierge_phone(x.phone)=recipient_phone))
  then raise exception 'Resolve this duplicate email or mobile before inviting the Owner';end if;
  if exists(select 1 from auth.users u where lower(trim(u.email))=recipient and
    (exists(select 1 from public.user_roles r where r.user_id=u.id)
     or (not public.dual_customer_profiles_enabled() and exists(select 1 from public.buyer_profiles b where b.user_id=u.id))
     or exists(select 1 from public.seller_contacts x where x.auth_user_id=u.id and x.id<>contact)))
  then raise exception 'The email is associated with another customer or staff record';end if;
  update public.owner_account_invites i set revoked_at=now()
    where i.contact_id=contact and i.revoked_at is null and i.claimed_at is null;
  insert into public.owner_account_invites(contact_id,email,phone,token_hash,verified_by)
    values(contact,recipient,recipient_phone,public.concierge_token_hash(token),auth.uid()) returning id into invite;
  return jsonb_build_object('id',invite,'token',token);
end;
$function$;

CREATE OR REPLACE FUNCTION public.link_invited_owner(invite uuid, target uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare c public.seller_contacts; i public.owner_account_invites;
begin
  select owner.* into strict c from public.seller_contacts owner
    join public.owner_account_invites a on a.contact_id=owner.id where a.id=invite for update of owner;
  select * into strict i from public.owner_account_invites where id=invite for update;
  if i.expires_at<=now() or i.revoked_at is not null or i.claimed_at is not null
    or c.auth_user_id is not null or lower(trim(c.email)) is distinct from i.email
    or public.concierge_phone(c.phone) is distinct from i.phone
    or not exists(select 1 from auth.users u where u.id=target and lower(trim(u.email))=i.email)
    or not exists(select 1 from public.seller_profiles s where s.user_id=target and not s.must_change_password)
    or exists(select 1 from public.user_roles r where r.user_id=target)
    or (not public.dual_customer_profiles_enabled() and exists(select 1 from public.buyer_profiles b where b.user_id=target))
    or exists(select 1 from public.seller_contacts s where s.auth_user_id=target)
    or exists(select 1 from public.properties p where p.seller_contact_id=c.id and p.seller_user_id is not null and p.seller_user_id<>target)
    or exists(select 1 from public.seller_applications a where a.seller_contact_id=c.id and a.owner_user_id is not null and a.owner_user_id<>target)
  then raise exception 'This account could not be linked. Ask Nimra to review the contact';end if;

  update public.seller_profiles set full_name=c.full_name,phone=coalesce(c.phone,''),alternate_phone=c.alternate_phone,address=c.address where user_id=target;
  update public.seller_contacts set auth_user_id=target where id=c.id;
  update public.concierge_listing_reviews r set content_hash=public.concierge_listing_hash(jsonb_populate_record(p,jsonb_build_object('seller_user_id',target)))
    from public.properties p where p.seller_contact_id=c.id and p.seller_user_id is null and r.property_id=p.id and r.content_hash=public.concierge_listing_hash(p) and r.revoked_at is null;
  update public.properties set seller_user_id=target where seller_contact_id=c.id and seller_user_id is null;
  update public.seller_applications set owner_user_id=target where seller_contact_id=c.id and owner_user_id is null;
  update public.owner_account_invites set claimed_at=now(),claimed_by=target where id=invite;
end;
$function$;

create or replace function public.claim_owner_account_invite(invite uuid, token text) returns void
language plpgsql security definer set search_path='' as $$
declare target uuid:=auth.uid(); account_email text; i public.owner_account_invites; c public.seller_contacts;
begin
 if target is null then raise exception 'Sign in to the intended account';end if;
 select lower(trim(email)) into strict account_email from auth.users where id=target for update;
 if public.has_active_customer_role('owner') and exists(select 1 from public.owner_account_invites x join public.seller_contacts y on y.id=x.contact_id
   where x.id=invite and x.claimed_by=target and y.auth_user_id=target and x.revoked_at is null and x.expires_at>now() and x.email=account_email and x.token_hash=public.concierge_token_hash(token)) then return;end if;
 if not public.owner_account_invite_available(invite,token,account_email) then raise exception 'Sign in to the intended account and open a current setup link';end if;
 if not public.has_active_customer_role('owner') then
  if not public.dual_customer_profiles_enabled() or not public.has_active_customer_role('seeker')
   or exists(select from public.seller_profiles where user_id=target) or exists(select from public.user_roles where user_id=target) then
   raise exception 'Owner access is unavailable. Ask Nimra to review this setup link';end if;
  select x.* into strict i from public.owner_account_invites x where x.id=invite;
  select y.* into strict c from public.seller_contacts y where y.id=i.contact_id and y.deactivated_at is null for update;
  if not public.owner_account_active(target) or not public.owner_account_invite_available(invite,token,account_email) then raise exception 'Owner access is unavailable';end if;
  insert into public.seller_profiles(user_id,email,full_name,phone,alternate_phone,address)
    values(target,account_email,c.full_name,coalesce(c.phone,''),c.alternate_phone,c.address);
 end if;
 perform public.link_invited_owner(invite,target);
end $$;
CREATE OR REPLACE FUNCTION public.record_nimra_terms(record_kind text, record_id uuid, action text, version text, accepted boolean, assisted boolean DEFAULT false, source text DEFAULT 'website'::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
 declare role_name text; owner_contact uuid; owner_user uuid; linked_user uuid;
begin
 perform public.require_nimra_terms(version,accepted,assisted);
 if record_id is null or record_kind is null or action is null or source not in ('website','private_link','phone','whatsapp') then raise exception 'Invalid acceptance record';end if;
 role_name:=case when assisted then 'admin_attestation'
 when record_kind in ('property','property_application','owner_review') and public.has_active_customer_role('owner') then 'owner'
 when record_kind='visit' and public.has_active_customer_role('seeker') then 'seeker'
 when record_kind='service_request' and public.has_active_customer_role('owner') and exists(select 1 from public.owner_service_requests s where s.concierge_request_id=record_id and s.owner_id=auth.uid()) then 'owner'
 when record_kind='service_quote' and public.has_active_customer_role('owner') and exists(select 1 from public.concierge_service_quotes q join public.owner_service_requests s on s.id=q.line_id where q.id=record_id and s.owner_id=auth.uid()) then 'owner'
 when public.customer_kind()='seller' then 'owner' when public.customer_kind()='buyer' then 'seeker' else 'guest' end;
 if record_kind='property_application' then
  select a.seller_contact_id,a.owner_user_id into strict owner_contact,owner_user from public.seller_applications a where a.id=record_id for share;
 elsif record_kind='property' then
  select p.seller_contact_id,p.seller_user_id into strict owner_contact,owner_user from public.properties p where p.id=record_id for share;
 elsif record_kind='owner_review' then
  select p.seller_contact_id,p.seller_user_id into strict owner_contact,owner_user from public.concierge_listing_reviews r join public.properties p on p.id=r.property_id where r.id=record_id and r.owner_contact_id is not distinct from p.seller_contact_id for share of r,p;
 end if;
 if record_kind in ('property','property_application','owner_review') then
  if owner_contact is not null then select c.auth_user_id into strict linked_user from public.seller_contacts c where c.id=owner_contact for share;end if;
  if owner_contact is null and owner_user is null or (owner_user is not null and linked_user is not null and owner_user<>linked_user) then raise exception 'Owner identity is missing or inconsistent';end if;
  owner_user:=coalesce(owner_user,linked_user);
 end if;
 insert into public.nimra_terms_acceptances(record_kind,record_id,action,version,actor_id,actor_role,source,assisted,subject_owner_contact_id,subject_owner_user_id)
 values(record_kind,record_id,action,version,auth.uid(),role_name,source,assisted,owner_contact,owner_user);
end;$function$;


notify pgrst,'reload schema';
commit;
