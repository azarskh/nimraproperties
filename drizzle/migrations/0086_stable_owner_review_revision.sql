begin;

-- Token version remains stable for routine changes. Revision is the concurrency token for the exact draft.
alter table public.concierge_listing_reviews add column content_revision integer not null default 1 check(content_revision>0);
alter table public.concierge_listing_reviews add column media_hash bytea;

create function public.concierge_review_media_hash(property uuid) returns bytea
language sql stable security definer set search_path='' as $$
  select sha256(convert_to(coalesce(jsonb_agg(jsonb_build_object(
    'id',w.id,'duration_ms',w.duration_ms)
    order by w.id),'[]'::jsonb)::text,'UTF8'))
  from public.property_walkthroughs w where w.property_id=property and w.status in ('pending','approved')
$$;
revoke all on function public.concierge_review_media_hash(uuid) from public,anon,authenticated;

-- Existing approved reviews with a video changed after approval need a fresh response.
update public.concierge_listing_reviews l set media_hash=case
  when l.status='approved' and exists(select 1 from public.property_walkthroughs w
    where w.property_id=l.property_id and (w.created_at>l.responded_at or (w.status in ('rejected','superseded') and w.reviewed_at>l.responded_at)))
  then sha256(convert_to('requires fresh media review','UTF8'))
  else public.concierge_review_media_hash(l.property_id) end;
alter table public.concierge_listing_reviews alter column media_hash set not null;

create function public.initialize_concierge_review_media_hash() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  new.media_hash:=public.concierge_review_media_hash(new.property_id);
  return new;
end;
$$;
revoke all on function public.initialize_concierge_review_media_hash() from public,anon,authenticated;
create trigger concierge_review_current_media before insert on public.concierge_listing_reviews
for each row execute function public.initialize_concierge_review_media_hash();

create function public.admin_refresh_concierge_listing_review(property uuid) returns integer
language plpgsql security definer set search_path='' as $$
declare p public.properties; r public.concierge_listing_reviews; current_hash bytea; current_media bytea;
begin
  if not public.is_admin() then raise exception 'Administrator required'; end if;
  select * into strict p from public.properties where id=property and status='draft' and deleted_at is null for update;
  select * into strict r from public.concierge_listing_reviews l where l.property_id=property order by l.version desc limit 1 for update;
  if r.revoked_at is not null or r.expires_at<=now() or r.owner_contact_id is distinct from p.seller_contact_id
  then raise exception 'The private link is expired, revoked or belongs to a different Owner'; end if;
  current_hash:=public.concierge_listing_hash(p);
  current_media:=public.concierge_review_media_hash(p.id);
  if r.content_hash=current_hash and r.media_hash=current_media and r.status<>'changes_requested' then return r.content_revision; end if;
  update public.concierge_listing_reviews l set content_hash=current_hash, media_hash=current_media,
    snapshot=public.concierge_listing_snapshot(p),content_revision=l.content_revision+1,status='awaiting_owner',
    responded_at=null,corrections=null,owner_changes='{}'::jsonb where l.id=r.id
    returning l.content_revision into r.content_revision;
  return r.content_revision;
end;
$$;
revoke all on function public.admin_refresh_concierge_listing_review(uuid) from public,anon;
grant execute on function public.admin_refresh_concierge_listing_review(uuid) to authenticated;

-- Existing review ID and hashed token continue to resolve; a stale draft cannot be opened until Admin refreshes it.
create or replace function public.open_concierge_listing_review(review uuid, token text default null)
returns jsonb language sql stable security definer set search_path='' as $$
  select jsonb_build_object('id',l.id,'version',l.version,'revision',l.content_revision,'status',l.status,'listing',public.concierge_listing_snapshot(p))
  from public.concierge_listing_reviews l join public.properties p on p.id=l.property_id
  where l.id=review and l.revoked_at is null and l.expires_at>now()
    and p.status='draft' and p.deleted_at is null and l.content_hash=public.concierge_listing_hash(p)
    and l.media_hash=public.concierge_review_media_hash(p.id)
    and public.customer_kind()<>'locked'
    and (public.is_admin() or (public.customer_kind()='seller' and p.seller_user_id=auth.uid())
      or l.token_hash=public.concierge_token_hash(token))
$$;
create or replace function public.admin_concierge_listing_status(property uuid) returns jsonb
language sql stable security definer set search_path='' as $$
  select jsonb_build_object('id',l.id,'status',l.status,'version',l.version,'revision',l.content_revision,
    'corrections',l.corrections,'responded_at',l.responded_at,'owner_changes',l.owner_changes,
    'expires_at',l.expires_at,'revoked',l.revoked_at is not null,
    'recipient_changed',l.owner_contact_id is distinct from p.seller_contact_id,
    'stale',l.content_hash<>public.concierge_listing_hash(p) or l.media_hash<>public.concierge_review_media_hash(p.id))
  from public.concierge_listing_reviews l join public.properties p on p.id=l.property_id
  where l.property_id=property and public.is_admin() order by l.version desc limit 1
$$;
create or replace function public.require_concierge_listing_permission() returns trigger
language plpgsql security definer set search_path='' as $$
declare review public.concierge_listing_reviews;
begin
  if old.status<>'draft' or new.status<>'published' then return new;end if;
  select * into review from public.concierge_listing_reviews where property_id=new.id order by version desc limit 1;
  if not found then return new;end if;
  if review.status<>'approved' or review.revoked_at is not null
    or review.owner_contact_id is distinct from new.seller_contact_id
    or review.content_hash<>public.concierge_listing_hash(new)
    or review.media_hash<>public.concierge_review_media_hash(new.id)
    or new.price<=0
  then raise exception 'Obtain approval for the current draft and set an asking price before publishing';end if;
  return new;
end;
$$;

-- Same row-lock order as the existing protected writers. A concurrent refresh or media edit
-- cannot race between comparison and the actual mutation.
create function public.lock_concierge_review_revision(review uuid, token text, expected_revision integer) returns void
language plpgsql security definer set search_path='' as $$
declare p public.properties; r public.concierge_listing_reviews;
begin
  select p0.* into strict p from public.properties p0 join public.concierge_listing_reviews l on p0.id=l.property_id where l.id=review for update of p0;
  select * into strict r from public.concierge_listing_reviews l where l.id=review for update;
  if r.revoked_at is not null or r.expires_at<=now() or r.status<>'awaiting_owner' or p.status<>'draft' or p.deleted_at is not null
    or not coalesce(r.token_hash=public.concierge_token_hash(token) or (public.customer_kind()='seller' and p.seller_user_id=auth.uid()),false)
  then raise exception 'Open your current private review link'; end if;
  if expected_revision is null or expected_revision<>r.content_revision or r.content_hash<>public.concierge_listing_hash(p)
    or r.media_hash<>public.concierge_review_media_hash(p.id) or r.owner_contact_id is distinct from p.seller_contact_id
  then raise exception 'Draft updated. Refresh the same private review link before continuing.'; end if;
end;
$$;
revoke all on function public.lock_concierge_review_revision(uuid,text,integer) from public,anon,authenticated;

create function public.submit_concierge_owner_review_versioned(review uuid, token text, patch jsonb, notes text, permission boolean, expected_revision integer)
returns void language plpgsql security definer set search_path='' as $$
begin
  perform public.lock_concierge_review_revision(review,token,expected_revision);
  perform public.submit_concierge_owner_review(review,token,patch,notes,permission);
end;
$$;
create function public.respond_concierge_listing_review_versioned(review uuid, token text, response text, corrections text, expected_revision integer)
returns void language plpgsql security definer set search_path='' as $$
begin
  perform public.lock_concierge_review_revision(review,token,expected_revision);
  -- The versioned submit RPC is the only approval path; this endpoint is note-only.
  if response<>'changes_requested' then raise exception 'Submit the updated draft and publish permission together'; end if;
  perform public.respond_concierge_listing_review(review,token,response,corrections);
end;
$$;
create function public.attach_concierge_review_photo_versioned(review uuid, token text, object_path text, photo_category text, expected_revision integer)
returns jsonb language plpgsql security definer set search_path='' as $$
declare n integer; revision integer;
begin
  perform public.lock_concierge_review_revision(review,token,expected_revision);
  n:=public.attach_categorized_concierge_review_photo(review,token,object_path,photo_category);
  update public.concierge_listing_reviews l set content_revision=l.content_revision+1 where l.id=review returning l.content_revision into revision;
  return jsonb_build_object('count',n,'revision',revision);
end;
$$;
create function public.categorize_concierge_review_photo_versioned(review uuid, token text, object_path text, photo_category text, expected_revision integer)
returns integer language plpgsql security definer set search_path='' as $$
declare revision integer;
begin
  perform public.lock_concierge_review_revision(review,token,expected_revision);
  perform public.set_concierge_review_photo_category(review,token,object_path,photo_category);
  update public.concierge_listing_reviews l set content_revision=l.content_revision+1 where l.id=review returning l.content_revision into revision;
  return revision;
end;
$$;
create function public.remove_concierge_review_photo_versioned(review uuid, token text, object_path text, expected_revision integer)
returns integer language plpgsql security definer set search_path='' as $$
declare revision integer;
begin
  perform public.lock_concierge_review_revision(review,token,expected_revision);
  perform public.remove_concierge_review_photo(review,token,object_path);
  update public.concierge_listing_reviews l set content_revision=l.content_revision+1 where l.id=review returning l.content_revision into revision;
  return revision;
end;
$$;

revoke all on function public.submit_concierge_owner_review_versioned(uuid,text,jsonb,text,boolean,integer),
  public.respond_concierge_listing_review_versioned(uuid,text,text,text,integer),
  public.attach_concierge_review_photo_versioned(uuid,text,text,text,integer),
  public.categorize_concierge_review_photo_versioned(uuid,text,text,text,integer),
  public.remove_concierge_review_photo_versioned(uuid,text,text,integer) from public,anon,authenticated;
grant execute on function public.submit_concierge_owner_review_versioned(uuid,text,jsonb,text,boolean,integer),
  public.respond_concierge_listing_review_versioned(uuid,text,text,text,integer) to anon,authenticated;
grant execute on function public.attach_concierge_review_photo_versioned(uuid,text,text,text,integer),
  public.categorize_concierge_review_photo_versioned(uuid,text,text,text,integer),
  public.remove_concierge_review_photo_versioned(uuid,text,text,integer) to service_role;
-- Old clients fail closed during deployment. These implementations remain callable by the
-- SECURITY DEFINER wrappers only; no direct unversioned writes may bypass the concurrency guard.
revoke execute on function public.submit_concierge_owner_review(uuid,text,jsonb,text,boolean),
  public.respond_concierge_listing_review(uuid,text,text,text),
  public.edit_concierge_listing_review(uuid,text,jsonb,text),
  public.attach_categorized_concierge_review_photo(uuid,text,text,text),
  public.attach_concierge_review_photo(uuid,text,text),
  public.set_concierge_review_photo_category(uuid,text,text,text),
  public.remove_concierge_review_photo(uuid,text,text) from public,anon,authenticated,service_role;


create or replace function public.concierge_review_photo_paths(review uuid, token text)
returns jsonb language sql stable security definer set search_path='' as $$
  select coalesce((select jsonb_agg(jsonb_build_object('path', x.path,
    'category', coalesce((select m->>'category' from jsonb_array_elements(p.photo_metadata) m where m->>'path'=x.path limit 1),'Other'))
    order by x.pos) from unnest(p.photos) with ordinality x(path,pos)), '[]'::jsonb)
  from public.concierge_listing_reviews l join public.properties p on p.id=l.property_id
  where l.id=review and l.revoked_at is null and l.expires_at>now()
    and p.status='draft' and p.deleted_at is null and l.content_hash=public.concierge_listing_hash(p)
    and l.media_hash=public.concierge_review_media_hash(p.id)
    and l.token_hash=public.concierge_token_hash(token)
$$;

create or replace function public.authenticated_concierge_review_photo_paths(review uuid)
returns jsonb language sql stable security definer set search_path='' as $$
  select coalesce((select jsonb_agg(jsonb_build_object('path', x.path,
    'category', coalesce((select m->>'category' from jsonb_array_elements(p.photo_metadata) m where m->>'path'=x.path limit 1),'Other'))
    order by x.pos) from unnest(p.photos) with ordinality x(path,pos)), '[]'::jsonb)
  from public.concierge_listing_reviews l join public.properties p on p.id=l.property_id
  where l.id=review and l.revoked_at is null and l.expires_at>now()
    and p.status='draft' and p.deleted_at is null and l.content_hash=public.concierge_listing_hash(p)
    and l.media_hash=public.concierge_review_media_hash(p.id)
    and (public.is_admin() or (public.customer_kind()='seller' and p.seller_user_id=auth.uid()))
$$;

create or replace function public.concierge_review_walkthrough_paths(review uuid, token text)
returns jsonb language sql stable security definer set search_path='' as $$
  select coalesce((select jsonb_agg(jsonb_build_object('path',w.object_path,'status',w.status,'duration_ms',w.duration_ms) order by w.created_at desc)
    from public.property_walkthroughs w where w.property_id=p.id and w.status in ('pending','approved')), '[]'::jsonb)
  from public.concierge_listing_reviews l join public.properties p on p.id=l.property_id
  where l.id=review and l.revoked_at is null and l.expires_at>now()
    and p.status='draft' and p.deleted_at is null and l.content_hash=public.concierge_listing_hash(p)
    and l.media_hash=public.concierge_review_media_hash(p.id)
    and l.token_hash=public.concierge_token_hash(token)
$$;

create or replace function public.authenticated_concierge_review_walkthrough_paths(review uuid)
returns jsonb language sql stable security definer set search_path='' as $$
  select coalesce((select jsonb_agg(jsonb_build_object('path',w.object_path,'status',w.status,'duration_ms',w.duration_ms) order by w.created_at desc)
    from public.property_walkthroughs w where w.property_id=p.id and w.status in ('pending','approved')), '[]'::jsonb)
  from public.concierge_listing_reviews l join public.properties p on p.id=l.property_id
  where l.id=review and l.revoked_at is null and l.expires_at>now()
    and p.status='draft' and p.deleted_at is null and l.content_hash=public.concierge_listing_hash(p)
    and l.media_hash=public.concierge_review_media_hash(p.id)
    and (public.is_admin() or (public.customer_kind()='seller' and p.seller_user_id=auth.uid()))
$$;

commit;
