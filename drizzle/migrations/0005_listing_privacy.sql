begin;
-- Buyer queries run anonymously. Authenticated table reads are for staff or the owner.
create policy listing_private_fields on public.properties as restrictive for select to authenticated
using (public.is_admin() or seller_user_id = auth.uid());

create function public.listing_photo_used(object_path text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists(select from public.properties where object_path = any(photos))
      or exists(select from public.seller_applications where object_path = any(photo_paths))
$$;
revoke execute on function public.listing_photo_used(text) from public, anon;
grant execute on function public.listing_photo_used(text) to authenticated;

create function public.listing_photo_live(object_path text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists(select from public.properties where status='published' and object_path=any(photos))
$$;
grant execute on function public.listing_photo_live(text) to anon, authenticated;
create policy listing_photo_visibility on storage.objects as restrictive for select to anon, authenticated
using (bucket_id <> 'property-photos' or public.is_admin()
  or (storage.foldername(name))[1] = auth.uid()::text
  or public.listing_photo_live(name));
create policy keep_linked_photos on storage.objects as restrictive for delete to authenticated
using (bucket_id <> 'property-photos' or not public.listing_photo_used(name));
create policy immutable_linked_photos on storage.objects as restrictive for update to authenticated
using (bucket_id <> 'property-photos' or not public.listing_photo_used(name))
with check (bucket_id <> 'property-photos' or not public.listing_photo_used(name));

create function public.check_submission_photos() returns trigger language plpgsql set search_path='' as $$
begin
  if auth.uid() is not null and not public.is_admin() then
    if new.admin_notes is distinct from old.admin_notes or cardinality(new.photo_paths)>8
      or exists(select from unnest(new.photo_paths) p where split_part(p,'/',1) is distinct from auth.uid()::text)
    then raise exception 'Invalid seller changes'; end if;
  end if;
  return new;
end $$;
create trigger check_submission_photos before update on public.seller_applications
for each row execute function public.check_submission_photos();
commit;
