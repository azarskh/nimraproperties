begin;

-- Keep the same review capability, revision and storage namespaces. Authenticated
-- writes use the Owner session and never need to retrieve the guest token.
create or replace function public.can_attach_concierge_review_photo(review uuid, token text) returns boolean
language sql stable security definer set search_path='' as $$
  select exists (
    select 1 from public.concierge_listing_reviews l
    join public.properties p on p.id=l.property_id
    where l.id=review and l.revoked_at is null and l.expires_at>now()
      and l.status='awaiting_owner'
      and (l.token_hash=public.concierge_token_hash(token)
        or (token is null and public.customer_kind()='seller' and p.seller_user_id=auth.uid()))
      and l.media_hash=public.concierge_review_media_hash(p.id)
      and l.owner_contact_id=p.seller_contact_id
      and p.status='draft' and p.deleted_at is null
      and l.content_hash=public.concierge_listing_hash(p) and cardinality(p.photos)<8
      and exists(select 1 from storage.buckets b where b.id='property-photos' and not b.public)
  )
$$;

create or replace function public.set_concierge_review_photo_category(review uuid, token text, object_path text, photo_category text)
returns void language plpgsql security definer set search_path='' as $$
declare original public.properties; updated public.properties; r public.concierge_listing_reviews;
begin
  if photo_category is null or photo_category not in ('Living Room','Master Bedroom','Additional Bedrooms','Kitchen','Bathroom','Balcony','Gallery/Terrace','Building Exterior','Society Amenities','Parking','Other')
  then raise exception 'Choose a valid photo category'; end if;
  select p.* into strict original from public.properties p join public.concierge_listing_reviews l on p.id=l.property_id where l.id=review for update of p;
  select * into strict r from public.concierge_listing_reviews l where l.id=review for update;
  if r.revoked_at is not null or r.expires_at<=now() or r.status<>'awaiting_owner'
    or original.status<>'draft' or original.deleted_at is not null
    or r.content_hash<>public.concierge_listing_hash(original)
    or not coalesce(r.token_hash=public.concierge_token_hash(token)
      or (token is null and public.customer_kind()='seller' and original.seller_user_id=auth.uid()),false)
    or not coalesce(object_path=any(original.photos),false)
  then raise exception 'Open the latest private review'; end if;
  update public.properties p set photo_metadata=(
    select jsonb_agg(coalesce((select m from jsonb_array_elements(original.photo_metadata) m where m->>'path'=x.path limit 1),
      jsonb_build_object('path', x.path, 'category','Other','position',x.pos-1,'is_cover',x.pos=1))
      || case when x.path=object_path then jsonb_build_object('category',photo_category) else '{}'::jsonb end order by x.pos)
    from unnest(original.photos) with ordinality x(path,pos))
  where p.id=original.id returning p.* into updated;
  update public.concierge_listing_reviews l set content_hash=public.concierge_listing_hash(updated),
    snapshot=public.concierge_listing_snapshot(updated) where l.id=review;
end;
$$;

create or replace function public.remove_concierge_review_photo(review uuid, token text, object_path text)
returns void language plpgsql security definer set search_path='' as $$
declare original public.properties; updated public.properties; r public.concierge_listing_reviews;
begin
  select p.* into strict original from public.properties p join public.concierge_listing_reviews l on p.id=l.property_id where l.id=review for update of p;
  select * into strict r from public.concierge_listing_reviews l where l.id=review for update;
  if r.revoked_at is not null or r.expires_at<=now() or r.status<>'awaiting_owner'
    or original.status<>'draft' or original.deleted_at is not null
    or r.content_hash<>public.concierge_listing_hash(original)
    or not coalesce(r.token_hash=public.concierge_token_hash(token)
      or (token is null and public.customer_kind()='seller' and original.seller_user_id=auth.uid()),false)
    or not coalesce(object_path=any(original.photos),false)
  then raise exception 'Open the latest private review'; end if;
  update public.properties p set
    photos=array_remove(original.photos,object_path),
    photo_metadata=coalesce((
      select jsonb_agg(
        coalesce((select m from jsonb_array_elements(original.photo_metadata) m where m->>'path'=x.path limit 1),
          jsonb_build_object('path',x.path,'category','Other'))
        || jsonb_build_object('position',x.pos-1,'is_cover',x.pos=1) order by x.pos)
      from unnest(array_remove(original.photos,object_path)) with ordinality x(path,pos)
    ),'[]'::jsonb)
  where p.id=original.id returning p.* into updated;
  update public.concierge_listing_reviews l set content_hash=public.concierge_listing_hash(updated),
    snapshot=public.concierge_listing_snapshot(updated) where l.id=review;
end;
$$;

revoke execute on function public.can_attach_concierge_review_photo(uuid,text),
  public.attach_concierge_review_photo_versioned(uuid,text,text,text,integer),
  public.categorize_concierge_review_photo_versioned(uuid,text,text,text,integer),
  public.remove_concierge_review_photo_versioned(uuid,text,text,integer) from public,anon;
grant execute on function public.can_attach_concierge_review_photo(uuid,text),
  public.attach_concierge_review_photo_versioned(uuid,text,text,text,integer),
  public.categorize_concierge_review_photo_versioned(uuid,text,text,text,integer),
  public.remove_concierge_review_photo_versioned(uuid,text,text,integer) to authenticated;

commit;
