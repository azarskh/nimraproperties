begin;
-- Private review media never becomes public. Only the current capability may request signed previews.
create function public.concierge_review_photo_paths(review uuid, token text)
returns jsonb language sql stable security definer set search_path='' as $$
  select coalesce((select jsonb_agg(jsonb_build_object('path', x.path,
    'category', coalesce((select m->>'category' from jsonb_array_elements(p.photo_metadata) m where m->>'path'=x.path limit 1),'Other'))
    order by x.pos) from unnest(p.photos) with ordinality x(path,pos)), '[]'::jsonb)
  from public.concierge_listing_reviews l join public.properties p on p.id=l.property_id
  where l.id=review and l.revoked_at is null and l.expires_at>now()
    and p.status='draft' and p.deleted_at is null and l.content_hash=public.concierge_listing_hash(p)
    and l.token_hash=public.concierge_token_hash(token)
$$;

create function public.set_concierge_review_photo_category(review uuid, token text, object_path text, photo_category text)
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
    or not coalesce(r.token_hash=public.concierge_token_hash(token),false)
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

create function public.attach_categorized_concierge_review_photo(review uuid, token text, object_path text, photo_category text)
returns integer language plpgsql security definer set search_path='' as $$
declare n integer;
begin
  n:=public.attach_concierge_review_photo(review,token,object_path);
  perform public.set_concierge_review_photo_category(review,token,object_path,photo_category);
  return n;
end;
$$;
revoke execute on function public.concierge_review_photo_paths(uuid,text), public.set_concierge_review_photo_category(uuid,text,text,text), public.attach_categorized_concierge_review_photo(uuid,text,text,text) from public,anon,authenticated;
grant execute on function public.concierge_review_photo_paths(uuid,text), public.set_concierge_review_photo_category(uuid,text,text,text), public.attach_categorized_concierge_review_photo(uuid,text,text,text) to service_role;
-- Logged-in Admin or the linked Owner may preview the same current draft without exposing its token.
create function public.authenticated_concierge_review_photo_paths(review uuid)
returns jsonb language sql stable security definer set search_path='' as $$
  select coalesce((select jsonb_agg(jsonb_build_object('path', x.path,
    'category', coalesce((select m->>'category' from jsonb_array_elements(p.photo_metadata) m where m->>'path'=x.path limit 1),'Other'))
    order by x.pos) from unnest(p.photos) with ordinality x(path,pos)), '[]'::jsonb)
  from public.concierge_listing_reviews l join public.properties p on p.id=l.property_id
  where l.id=review and l.revoked_at is null and l.expires_at>now()
    and p.status='draft' and p.deleted_at is null and l.content_hash=public.concierge_listing_hash(p)
    and (public.is_admin() or (public.customer_kind()='seller' and p.seller_user_id=auth.uid()))
$$;
revoke execute on function public.authenticated_concierge_review_photo_paths(uuid) from public,anon;
grant execute on function public.authenticated_concierge_review_photo_paths(uuid) to authenticated;
commit;
