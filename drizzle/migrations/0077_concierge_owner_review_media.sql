begin;

create function public.can_attach_concierge_review_photo(review uuid, token text) returns boolean
language sql stable security definer set search_path='' as $$
  select exists (
    select 1 from public.concierge_listing_reviews l
    join public.properties p on p.id=l.property_id
    where l.id=review and l.revoked_at is null and l.expires_at>now()
      and l.status='awaiting_owner' and l.token_hash=public.concierge_token_hash(token)
      and p.status='draft' and p.deleted_at is null
      and l.content_hash=public.concierge_listing_hash(p) and cardinality(p.photos)<8
      and exists(select 1 from storage.buckets b where b.id='property-photos' and not b.public)
  )
$$;

-- The server accepts only an already stored photo in the namespace for this review.
-- Update the review and draft under the same lock order as the approval workflow.
create function public.attach_concierge_review_photo(review uuid, token text, object_path text)
returns integer language plpgsql security definer set search_path='' as $$
declare original public.properties; updated public.properties;
begin
  if split_part(object_path,'/',1) is distinct from 'concierge-review'
    or split_part(object_path,'/',2) is distinct from review::text
    or split_part(object_path,'/',3) !~ '^[0-9a-f-]{36}[.](jpg|png|webp)$'
    or split_part(object_path,'/',4) <> ''
  then raise exception 'Invalid review photo';end if;

  select p.* into strict original from public.properties p
    join public.concierge_listing_reviews l on l.property_id=p.id
    where l.id=review for update of p;
  perform 1 from public.concierge_listing_reviews l where l.id=review for update;
  if not public.can_attach_concierge_review_photo(review,token)
    or not exists(select 1 from storage.objects where bucket_id='property-photos' and name=object_path)
    or object_path=any(original.photos)
  then raise exception 'Open the latest Owner review or remove a photo before continuing';end if;

  update public.properties p
    set photos=array_append(p.photos,object_path),
        photo_metadata=case when jsonb_typeof(p.photo_metadata)='array' then p.photo_metadata else '[]'::jsonb end
          || jsonb_build_array(jsonb_build_object('path',object_path,'category','Other',
            'position',cardinality(p.photos),'is_cover',cardinality(p.photos)=0))
    where p.id=original.id returning p.* into updated;
  update public.concierge_listing_reviews l
    set content_hash=public.concierge_listing_hash(updated),
        snapshot=public.concierge_listing_snapshot(updated)
    where l.id=review;
  return cardinality(updated.photos);
end;
$$;

revoke execute on function public.can_attach_concierge_review_photo(uuid,text),
  public.attach_concierge_review_photo(uuid,text,text) from public,anon,authenticated;
grant execute on function public.can_attach_concierge_review_photo(uuid,text),
  public.attach_concierge_review_photo(uuid,text,text) to service_role;

grant execute on function public.listing_photo_used(text) to service_role;

commit;
