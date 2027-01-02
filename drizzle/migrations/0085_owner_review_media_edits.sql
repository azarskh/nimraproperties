begin;

-- Only a current private capability or the linked authenticated account can see draft videos.
create function public.concierge_review_walkthrough_paths(review uuid, token text)
returns jsonb language sql stable security definer set search_path='' as $$
  select coalesce((select jsonb_agg(jsonb_build_object('path',w.object_path,'status',w.status,'duration_ms',w.duration_ms) order by w.created_at desc)
    from public.property_walkthroughs w where w.property_id=p.id and w.status in ('pending','approved')), '[]'::jsonb)
  from public.concierge_listing_reviews l join public.properties p on p.id=l.property_id
  where l.id=review and l.revoked_at is null and l.expires_at>now()
    and p.status='draft' and p.deleted_at is null and l.content_hash=public.concierge_listing_hash(p)
    and l.token_hash=public.concierge_token_hash(token)
$$;

create function public.authenticated_concierge_review_walkthrough_paths(review uuid)
returns jsonb language sql stable security definer set search_path='' as $$
  select coalesce((select jsonb_agg(jsonb_build_object('path',w.object_path,'status',w.status,'duration_ms',w.duration_ms) order by w.created_at desc)
    from public.property_walkthroughs w where w.property_id=p.id and w.status in ('pending','approved')), '[]'::jsonb)
  from public.concierge_listing_reviews l join public.properties p on p.id=l.property_id
  where l.id=review and l.revoked_at is null and l.expires_at>now()
    and p.status='draft' and p.deleted_at is null and l.content_hash=public.concierge_listing_hash(p)
    and (public.is_admin() or (public.customer_kind()='seller' and p.seller_user_id=auth.uid()))
$$;

-- Remove only the reference from the current private draft, not the Storage object.
create function public.remove_concierge_review_photo(review uuid, token text, object_path text)
returns void language plpgsql security definer set search_path='' as $$
declare original public.properties; updated public.properties; r public.concierge_listing_reviews;
begin
  select p.* into strict original from public.properties p join public.concierge_listing_reviews l on p.id=l.property_id where l.id=review for update of p;
  select * into strict r from public.concierge_listing_reviews l where l.id=review for update;
  if r.revoked_at is not null or r.expires_at<=now() or r.status<>'awaiting_owner'
    or original.status<>'draft' or original.deleted_at is not null
    or r.content_hash<>public.concierge_listing_hash(original)
    or not coalesce(r.token_hash=public.concierge_token_hash(token),false)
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
revoke execute on function public.concierge_review_walkthrough_paths(uuid,text),public.remove_concierge_review_photo(uuid,text,text) from public,anon,authenticated;
grant execute on function public.concierge_review_walkthrough_paths(uuid,text),public.remove_concierge_review_photo(uuid,text,text) to service_role;
revoke execute on function public.authenticated_concierge_review_walkthrough_paths(uuid) from public,anon;
grant execute on function public.authenticated_concierge_review_walkthrough_paths(uuid) to authenticated;
commit;
