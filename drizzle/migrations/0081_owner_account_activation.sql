begin;

create table public.owner_account_invites (
  id uuid primary key default gen_random_uuid(),
  contact_id uuid not null references public.seller_contacts(id),
  email text not null,
  phone text not null,
  token_hash bytea not null unique,
  verified_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now()+interval '24 hours'),
  revoked_at timestamptz,
  claimed_at timestamptz,
  claimed_by uuid references auth.users(id)
);
alter table public.owner_account_invites enable row level security;
revoke all on public.owner_account_invites from public,anon,authenticated;
create unique index owner_one_pending_invite on public.owner_account_invites(contact_id)
  where revoked_at is null and claimed_at is null;

create function public.admin_prepare_owner_account_invite(contact uuid, verified boolean)
returns jsonb language plpgsql security definer set search_path='' as $$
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
     or exists(select 1 from public.buyer_profiles b where b.user_id=u.id)
     or exists(select 1 from public.seller_contacts x where x.auth_user_id=u.id and x.id<>contact)))
  then raise exception 'The email is associated with another customer or staff record';end if;
  update public.owner_account_invites i set revoked_at=now()
    where i.contact_id=contact and i.revoked_at is null and i.claimed_at is null;
  insert into public.owner_account_invites(contact_id,email,phone,token_hash,verified_by)
    values(contact,recipient,recipient_phone,public.concierge_token_hash(token),auth.uid()) returning id into invite;
  return jsonb_build_object('id',invite,'token',token);
end;
$$;

create function public.admin_revoke_owner_account_invite(contact uuid) returns void
language plpgsql security definer set search_path='' as $$
begin
  if not coalesce(public.is_admin(),false) then raise exception 'Administrator required' using errcode='42501';end if;
  perform 1 from public.seller_contacts where id=contact for update;
  update public.owner_account_invites i set revoked_at=now()
    where i.contact_id=contact and i.revoked_at is null and i.claimed_at is null;
end;
$$;

create function public.admin_edit_owner_contact(contact uuid, owner_name text, owner_email text, owner_phone text)
returns void language plpgsql security definer set search_path='' as $$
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
        or exists(select 1 from public.buyer_profiles b where b.user_id=u.id)
        or exists(select 1 from public.seller_contacts x where x.auth_user_id=u.id)))
  then raise exception 'This email belongs to a different account or contact';end if;
  update public.seller_contacts set full_name=trim(owner_name),email=email_value,phone=phone_value where id=contact;
  if lower(trim(c.email)) is distinct from email_value or public.concierge_phone(c.phone) is distinct from phone_value then
    update public.owner_account_invites i set revoked_at=now()
      where i.contact_id=contact and i.revoked_at is null and i.claimed_at is null;
  end if;
end;
$$;

create function public.owner_account_invite_available(invite uuid, token text, email text) returns boolean
language sql stable security definer set search_path='' as $$
  select exists(select 1 from public.owner_account_invites i join public.seller_contacts c on c.id=i.contact_id
    where i.id=invite and i.token_hash=public.concierge_token_hash(token)
      and i.email=lower(trim(owner_account_invite_available.email))
      and c.auth_user_id is null and lower(trim(c.email))=i.email and public.concierge_phone(c.phone)=i.phone
      and i.revoked_at is null and i.claimed_at is null and i.expires_at>now())
$$;

-- Ownership remains immutable except when filling an empty link with the account
-- already associated with the same seller contact by the verified claim transaction.
create or replace function public.preserve_listing_identity() returns trigger
language plpgsql set search_path='' as $$
begin
  if (new.ref_code,new.id,new.application_id,new.seller_contact_id)
    is distinct from (old.ref_code,old.id,old.application_id,old.seller_contact_id)
    or (new.seller_user_id is distinct from old.seller_user_id and not (
      old.seller_user_id is null and new.seller_user_id is not null and exists (
        select 1 from public.seller_contacts c where c.id=old.seller_contact_id and c.auth_user_id=new.seller_user_id
      )))
  then raise exception 'Listing identity and seller cannot be changed';end if;
  return new;
end;
$$;

create function public.link_invited_owner(invite uuid, target uuid) returns void
language plpgsql security definer set search_path='' as $$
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
    or exists(select 1 from public.buyer_profiles b where b.user_id=target)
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
$$;

create function public.claim_owner_account_invite(invite uuid, token text) returns void
language plpgsql security definer set search_path='' as $$
declare target uuid:=auth.uid(); account_email text;
begin
  select email into account_email from auth.users where id=target;
  if public.customer_kind()='seller' and exists (
    select 1 from public.owner_account_invites i join public.seller_contacts c on c.id=i.contact_id
    where i.id=invite and i.claimed_by=target and c.auth_user_id=target and i.revoked_at is null
      and i.expires_at>now() and i.email=lower(trim(account_email))
      and i.token_hash=public.concierge_token_hash(token)
  ) then return;end if;
  if public.customer_kind() is distinct from 'seller' or not public.owner_account_invite_available(invite,token,account_email)
  then raise exception 'Sign in to the intended Owner account and open a current setup link';end if;
  perform public.link_invited_owner(invite,target);
end;
$$;

-- Supabase Auth creates the account and its profile first. A trusted server
-- creation assigns this app-metadata field after checking the one-time token.
-- Trigger failure rolls back the account and the link together.
create function public.claim_new_invited_owner() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if new.raw_app_meta_data ? 'nimra_owner_invite' then
    perform public.link_invited_owner((new.raw_app_meta_data->>'nimra_owner_invite')::uuid,new.id);
  end if;
  return new;
end;
$$;
create trigger zz_claim_new_nimra_owner after insert on auth.users
  for each row execute function public.claim_new_invited_owner();

revoke execute on function public.admin_prepare_owner_account_invite(uuid,boolean),
  public.admin_revoke_owner_account_invite(uuid), public.admin_edit_owner_contact(uuid,text,text,text),
  public.owner_account_invite_available(uuid,text,text), public.claim_owner_account_invite(uuid,text),
  public.link_invited_owner(uuid,uuid), public.claim_new_invited_owner() from public,anon,authenticated;
grant execute on function public.admin_prepare_owner_account_invite(uuid,boolean),
  public.admin_revoke_owner_account_invite(uuid), public.admin_edit_owner_contact(uuid,text,text,text),
  public.claim_owner_account_invite(uuid,text) to authenticated;
grant execute on function public.owner_account_invite_available(uuid,text,text) to service_role;


-- An authenticated claim fills previously empty ownership only, never replaces media or notes.
create or replace function public.check_submission_photos() returns trigger language plpgsql set search_path='' as $$
begin
  if auth.uid() is not null and not public.is_admin() then
    if old.owner_user_id is null and new.owner_user_id=auth.uid()
      and new.seller_contact_id=old.seller_contact_id
      and new.photo_paths is not distinct from old.photo_paths
      and new.admin_notes is not distinct from old.admin_notes
      and exists(select 1 from public.seller_contacts c where c.id=new.seller_contact_id and c.auth_user_id=auth.uid())
    then return new;end if;
    if new.admin_notes is distinct from old.admin_notes or cardinality(new.photo_paths)>8
      or exists(select from unnest(new.photo_paths) p where split_part(p,'/',1) is distinct from auth.uid()::text)
    then raise exception 'Invalid seller changes';end if;
  end if;
  return new;
end $$;
create function public.owner_listing_photo_visible(object_path text) returns boolean
language sql stable security definer set search_path='' as $$
  select public.customer_kind()='seller' and (
    exists(select 1 from public.properties p where p.seller_user_id=auth.uid() and p.deleted_at is null and object_path=any(p.photos))
    or exists(select 1 from public.seller_applications a where a.owner_user_id=auth.uid() and object_path=any(a.photo_paths)))
$$;
revoke execute on function public.owner_listing_photo_visible(text) from public;
grant execute on function public.owner_listing_photo_visible(text) to anon,authenticated;
alter policy listing_photo_visibility on storage.objects using (
  bucket_id <> 'property-photos' or public.is_admin()
  or (storage.foldername(name))[1] = auth.uid()::text
  or public.listing_photo_live(name) or public.owner_listing_photo_visible(name));
create policy owner_imported_listing_photo_read on storage.objects for select to authenticated
  using(bucket_id='property-photos' and public.owner_listing_photo_visible(name));
create or replace function public.save_revision(pid uuid, expected uuid, listed_at timestamptz, proposed jsonb, submit_review boolean, restart boolean)
returns void language plpgsql security definer set search_path='' as $$
declare p public.properties; r public.listing_revisions; v public.properties; snapshot jsonb;
begin
 if public.customer_kind() is distinct from 'seller' then raise exception 'Seller required'; end if;
 select * into strict p from public.properties where id=pid and seller_user_id=auth.uid() and status in ('published','draft') and deleted_at is null for update;
 select * into r from public.listing_revisions where property_id=pid for update;
 snapshot:=public.revision_fields(p);
 if p.status='draft' and submit_review then
   if exists(select 1 from public.visit_operations_settings cfg where cfg.id=1 and cfg.owner_terms_version is not null and not exists(select 1 from public.owner_listing_acknowledgements a where a.owner_id=auth.uid() and a.terms_version=cfg.owner_terms_version)) then raise exception 'Accept the current Owner agreement before submission';end if;
 end if;
 if r.version is distinct from expected or r.status='pending_review' or
    (r.status in ('changes_requested','draft','rejected') and (r.baseline<>snapshot and r.baseline<>(snapshot - array['facing','furnishing','floor_number','total_floors','property_age','possession_status'])) and restart is not true)
    or p.updated_at is distinct from listed_at then raise exception 'Refresh your listing'; end if;
 if jsonb_typeof(proposed) is distinct from 'object' or not proposed ?& array(select jsonb_object_keys(snapshot - array['facing','furnishing','floor_number','total_floors','property_age','possession_status']))
 then raise exception 'Incomplete proposal'; end if;
 select * into v from jsonb_populate_record(p,proposed);
 if coalesce(length(trim(v.title)),0)<3 or coalesce(length(trim(v.locality)),0)<2
 or coalesce(length(trim(v.property_type)),0)=0 or coalesce(v.category,'') not in ('plot','commercial','residential')
 or coalesce(v.purpose,'') not in ('sell','rent','lease') or coalesce(v.price,-1)<0
 or v.carpet_area<0 or v.builtup_area<0 or v.carpet_area>v.builtup_area
 or v.amenities is null or v.photos is null or cardinality(v.photos)>8
 or (p.status='draft' and submit_review and cardinality(v.photos)=0)
 or cardinality(v.photos)<>(select count(distinct x) from unnest(v.photos) x)
 or jsonb_array_length(v.photo_metadata) is distinct from cardinality(v.photos)
 or v.price_negotiable is null or v.listing_terms is null or v.private_pricing is null or v.visit_availability is null
 then raise exception 'Invalid property details'; end if;
 if exists(select from unnest(v.photos) with ordinality u(path,i)
 where (v.photo_metadata->(i::int-1)->>'path') is distinct from path
 or (not(path=any(p.photos)) and (split_part(path,'/',1)<>auth.uid()::text
 or path ~ '(^|/)\.\.(/|$)' or not exists(select from storage.objects o where o.bucket_id='property-photos' and o.name=path))))
 then raise exception 'Invalid photo'; end if;
 insert into public.listing_revisions(property_id,baseline,proposal,status)
 values(pid,snapshot,public.revision_fields(v),case when submit_review then 'pending_review' else 'draft' end)
 on conflict(property_id) do update set version=gen_random_uuid(),baseline=excluded.baseline,proposal=excluded.proposal,
 status=excluded.status,updated_at=now(),remarks=case when submit_review or r.status='approved' then '' else r.remarks end;
end $$;

create or replace function public.pending_revisions() returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('id',p.id,'ref',p.ref_code,'title',p.title,'version',r.version,
 'listing_status',p.status,'current',public.revision_fields(p),'proposal',r.proposal,'stale',(r.baseline<>public.revision_fields(p) and r.baseline<>(public.revision_fields(p) - array['facing','furnishing','floor_number','total_floors','property_age','possession_status'])) or p.status not in ('published','draft') or p.deleted_at is not null)
 order by r.updated_at),'[]'::jsonb) from public.listing_revisions r join public.properties p on p.id=r.property_id
 where public.is_admin() and r.status='pending_review'
$$;

create or replace function public.review_revision(pid uuid, expected uuid, decision text, note text)
returns void language plpgsql security definer set search_path='' as $$
declare p public.properties; r public.listing_revisions; v public.properties;
begin
 if public.is_admin() is not true or coalesce(decision,'') not in ('approved','rejected','changes_requested') or
 (decision<>'approved' and coalesce(trim(note),'')='') then raise exception 'Invalid decision'; end if;
 select * into strict p from public.properties where id=pid for update;
 select * into strict r from public.listing_revisions where property_id=pid and version=expected and status='pending_review' for update;
 if decision='approved' then
   if p.status not in ('published','draft') or p.deleted_at is not null or (r.baseline<>public.revision_fields(p) and r.baseline<>(public.revision_fields(p) - array['facing','furnishing','floor_number','total_floors','property_age','possession_status']))
   then raise exception 'Listing changed'; end if;
   select * into v from jsonb_populate_record(p,r.proposal);
   update public.properties set
   title=v.title,
   category=v.category,
   purpose=v.purpose,
   property_type=v.property_type,
   locality=v.locality,
   price=v.price,
   bhk=v.bhk,
   address=v.address,
   description=v.description,
   carpet_area=v.carpet_area,
   builtup_area=v.builtup_area,
   amenities=v.amenities,
   photos=v.photos,
   photo_metadata=v.photo_metadata,
   price_negotiable=v.price_negotiable,
   maintenance=v.maintenance,
   deposit=v.deposit,
   facing=v.facing,
   furnishing=v.furnishing,
   floor_number=v.floor_number,
   total_floors=v.total_floors,
   property_age=v.property_age,
   possession_status=v.possession_status,
   listing_terms=v.listing_terms,
   private_pricing=v.private_pricing,
   visit_availability=v.visit_availability
   where id=pid returning * into p;
   if p.status='draft' then
     update public.concierge_listing_reviews set revoked_at=now() where property_id=pid and revoked_at is null;
     insert into public.concierge_listing_reviews(property_id,owner_contact_id,version,snapshot,content_hash,token_hash,status,verification_reference,responded_at,created_by)
     values(pid,p.seller_contact_id,(select coalesce(max(x.version),0)+1 from public.concierge_listing_reviews x where x.property_id=pid),public.concierge_listing_snapshot(p),public.concierge_listing_hash(p),public.concierge_token_hash(replace(gen_random_uuid()::text||gen_random_uuid()::text,'-','')),'approved','Authenticated Owner submitted this draft for publication review.',now(),auth.uid());
   end if;
 end if;
 update public.listing_revisions set version=gen_random_uuid(),status=decision,remarks=trim(coalesce(note,'')),updated_at=now() where property_id=pid;
 insert into public.activity_logs(actor_id,actor_email,entity_type,entity_id,entity_ref,action)
 values(auth.uid(),auth.jwt()->>'email','properties',pid,p.ref_code,'revision_'||decision);
end $$;


commit;
