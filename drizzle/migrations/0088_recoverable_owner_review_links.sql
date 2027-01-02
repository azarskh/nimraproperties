begin;

-- Recoverable tokens remain encrypted in Supabase Vault; only the identifier lives
-- on the private review row. Existing hashed links continue working unchanged.
alter table public.concierge_listing_reviews add column recovery_secret_id uuid;

create or replace function public.prepare_concierge_listing_review(property uuid, verification text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare p public.properties; number integer; review uuid;
  token text:=encode(extensions.gen_random_bytes(32),'hex'); saved_secret uuid;
begin
  if not public.is_admin() or coalesce(length(trim(verification)),0) not between 10 and 500
  then raise exception 'Verify the Owner and their authority before preparing the review';end if;
  select * into strict p from public.properties where id=property and status='draft' and deleted_at is null
    and seller_contact_id is not null for update;
  if not public.owner_contact_active(p.seller_contact_id) then raise exception 'Owner is inactive';end if;
  update public.concierge_listing_reviews set revoked_at=now() where property_id=property and revoked_at is null;
  select coalesce(max(l.version),0)+1 into number from public.concierge_listing_reviews l where l.property_id=property;
  saved_secret:=vault.create_secret(token,'nimra-owner-review-'||gen_random_uuid()::text,'Private Owner draft-review capability');
  insert into public.concierge_listing_reviews(property_id,owner_contact_id,version,snapshot,content_hash,
    token_hash,verification_reference,created_by,recovery_secret_id)
    values(property,p.seller_contact_id,number,public.concierge_listing_snapshot(p),public.concierge_listing_hash(p),
      public.concierge_token_hash(token),trim(verification),auth.uid(),saved_secret) returning id into review;
  return jsonb_build_object('id',review,'token',token,'version',number);
end;
$$;

create or replace function public.admin_concierge_listing_status(property uuid) returns jsonb
language sql stable security definer set search_path='' as $$
  select jsonb_build_object('id',l.id,'status',l.status,'version',l.version,'revision',l.content_revision,
    'corrections',l.corrections,'responded_at',l.responded_at,'owner_changes',l.owner_changes,
    'expires_at',l.expires_at,'revoked',l.revoked_at is not null,
    'recipient_changed',l.owner_contact_id is distinct from p.seller_contact_id,
    'recoverable',l.recovery_secret_id is not null,
    'stale',l.content_hash<>public.concierge_listing_hash(p) or l.media_hash<>public.concierge_review_media_hash(p.id))
  from public.concierge_listing_reviews l join public.properties p on p.id=l.property_id
  where l.property_id=property and public.is_admin() order by l.version desc limit 1
$$;

-- The Admin must explicitly opt in to rotating an older hash-only link. This
-- changes only its capability, not the review ID, revision, approval, or expiry.
-- A valid recoverable link is returned verbatim on every subsequent request.
create function public.admin_get_concierge_listing_review_link(property uuid, expected_review uuid, prepare_legacy boolean default false)
returns jsonb language plpgsql security definer set search_path='' as $$
declare p public.properties; r public.concierge_listing_reviews; token text; saved_secret uuid;
begin
  if not public.is_admin() then raise exception 'Administrator required' using errcode='42501';end if;
  select * into strict p from public.properties where id=property and status='draft' and deleted_at is null for update;
  select * into strict r from public.concierge_listing_reviews l where l.property_id=property order by l.version desc limit 1 for update;
  if r.id is distinct from expected_review or r.revoked_at is not null or r.expires_at<=now()
    or r.owner_contact_id is distinct from p.seller_contact_id or not public.owner_contact_active(r.owner_contact_id)
    or r.content_hash<>public.concierge_listing_hash(p) or r.media_hash<>public.concierge_review_media_hash(p.id)
  then raise exception 'Open the current saved review before sharing';end if;
  if r.recovery_secret_id is null then
    if not coalesce(prepare_legacy,false) then raise exception 'An older link needs one-time preparation';end if;
    token:=encode(extensions.gen_random_bytes(32),'hex');
    saved_secret:=vault.create_secret(token,'nimra-owner-review-'||gen_random_uuid()::text,'Private Owner draft-review capability');
    update public.concierge_listing_reviews set token_hash=public.concierge_token_hash(token),
      recovery_secret_id=saved_secret where id=r.id;
  else
    select s.decrypted_secret into token from vault.decrypted_secrets s where s.id=r.recovery_secret_id;
    if token is null or public.concierge_token_hash(token) is distinct from r.token_hash
    then raise exception 'The saved link is unavailable. Prepare a replacement if needed';end if;
  end if;
  return jsonb_build_object('id',r.id,'token',token,'version',r.version);
end;
$$;
revoke all on function public.admin_get_concierge_listing_review_link(uuid,uuid,boolean) from public,anon,authenticated,service_role;
grant execute on function public.admin_get_concierge_listing_review_link(uuid,uuid,boolean) to authenticated;
-- Vault secrets are never returned in review status, workbook exports, or public draft APIs.
notify pgrst, 'reload schema';
commit;
