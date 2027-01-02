begin;

-- A linked authenticated Owner may upload a walkthrough from the current
-- private review. Guest capabilities cannot grant direct video storage writes.
create function public.can_attach_concierge_review_walkthrough(review uuid,expected_revision integer)
returns boolean language sql stable security definer set search_path='' as $$
  select exists(select 1 from public.concierge_listing_reviews l join public.properties p on p.id=l.property_id
    where l.id=review and l.status='awaiting_owner' and l.revoked_at is null and l.expires_at>now()
      and p.status='draft' and p.deleted_at is null and p.seller_user_id=auth.uid()
      and public.customer_kind()='seller' and l.content_revision=expected_revision
      and l.owner_contact_id=p.seller_contact_id and l.content_hash=public.concierge_listing_hash(p)
      and l.media_hash=public.concierge_review_media_hash(p.id))
$$;
revoke execute on function public.can_attach_concierge_review_walkthrough(uuid,integer) from public,anon;
grant execute on function public.can_attach_concierge_review_walkthrough(uuid,integer) to authenticated;

-- Called only after server validation of uploaded MP4 contents. Recheck the
-- linked account, review revision and hashes under the existing row lock order.
create function public.register_verified_review_walkthrough(review uuid,actor uuid,object_path text,
  duration_ms integer,byte_size integer,expected_revision integer)
returns integer language plpgsql security definer set search_path='' as $$
declare p public.properties; r public.concierge_listing_reviews; next_revision integer;
begin
  select p0.* into strict p from public.properties p0 join public.concierge_listing_reviews l on p0.id=l.property_id
    where l.id=review for update of p0;
  select * into strict r from public.concierge_listing_reviews l where l.id=review for update;
  if r.revoked_at is not null or r.expires_at<=now() or r.status<>'awaiting_owner'
    or p.status<>'draft' or p.deleted_at is not null or p.seller_user_id is distinct from actor
    or actor is null or r.owner_contact_id is distinct from p.seller_contact_id
    or expected_revision is null or r.content_revision<>expected_revision
    or r.content_hash<>public.concierge_listing_hash(p) or r.media_hash<>public.concierge_review_media_hash(p.id)
  then raise exception 'Draft updated or unavailable. Refresh your current private review.';end if;
  perform public.register_verified_walkthrough(p.id,actor,object_path,duration_ms,byte_size);
  update public.concierge_listing_reviews l set media_hash=public.concierge_review_media_hash(p.id),
    content_revision=l.content_revision+1 where l.id=review returning l.content_revision into next_revision;
  return next_revision;
end;
$$;
revoke execute on function public.register_verified_review_walkthrough(uuid,uuid,text,integer,integer,integer)
  from public,anon,authenticated;
grant execute on function public.register_verified_review_walkthrough(uuid,uuid,text,integer,integer,integer) to service_role;
commit;
