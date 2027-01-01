begin;

-- The holder of the current private review link may correct this draft only.
-- It stays private, and a new approval is required before publication.
create function public.edit_concierge_listing_review(review uuid, token text, patch jsonb, notes text default '')
returns void language plpgsql security definer set search_path='' as $$
declare original public.properties; updated public.properties; r public.concierge_listing_reviews; entry record; fields text;
begin
  if patch is null or jsonb_typeof(patch)<>'object' or patch='{}'::jsonb
    or pg_column_size(patch)>12000 or length(coalesce(notes,''))>1000
  then raise exception 'Provide valid edits to the current draft';end if;
  for entry in select key,value from jsonb_each(patch) loop
    if entry.key in ('price','carpet_area','builtup_area','maintenance','deposit') then
      if (entry.key='price' and jsonb_typeof(entry.value)<>'number')
        or (entry.key<>'price' and jsonb_typeof(entry.value) not in ('number','null'))
      then raise exception 'Enter valid numeric details';end if;
      if jsonb_typeof(entry.value)='number' and ((entry.value #>> '{}')::numeric<0 or (entry.value #>> '{}')::numeric>100000000000)
      then raise exception 'Enter a valid amount or area';end if;
    elsif entry.key in ('title','locality','description','bhk','furnishing','parking','possession_status') then
      if jsonb_typeof(entry.value) not in ('string','null') then raise exception 'Enter valid property details';end if;
      if entry.key in ('title','locality') and (jsonb_typeof(entry.value)<>'string' or length(trim(entry.value #>> '{}'))<2)
      then raise exception 'Title and locality are required';end if;
      if length(entry.value #>> '{}') > (case when entry.key='description' then 3000 when entry.key='title' then 120 else 150 end)
      then raise exception 'Property detail is too long';end if;
    elsif entry.key='amenities' then
      if jsonb_typeof(entry.value)<>'array' then raise exception 'Enter amenities as a list';end if;
      if jsonb_array_length(entry.value)>40 or exists(select 1 from jsonb_array_elements(entry.value) e where jsonb_typeof(e)<>'string' or length(e #>> '{}')>100)
      then raise exception 'Provide a valid amenities list';end if;
    else raise exception 'This detail cannot be modified through the private review';end if;
  end loop;
  select p.* into strict original from public.properties p join public.concierge_listing_reviews l on l.property_id=p.id
    where l.id=review for update of p;
  select * into strict r from public.concierge_listing_reviews l where l.id=review for update;
  if r.revoked_at is not null or r.expires_at<=now() or original.status<>'draft' or original.deleted_at is not null
    or r.status<>'awaiting_owner' or r.content_hash<>public.concierge_listing_hash(original)
    or public.customer_kind() in ('locked','admin')
    or not coalesce(r.token_hash=public.concierge_token_hash(token)
      or (public.customer_kind()='seller' and original.seller_user_id=auth.uid()),false)
  then raise exception 'Open the latest private review link';end if;
  update public.properties p set
    title=case when patch?'title' then trim(patch->>'title') else p.title end,
    locality=case when patch?'locality' then trim(patch->>'locality') else p.locality end,
    latitude=case when patch?'locality' and trim(patch->>'locality') is distinct from p.locality then null else p.latitude end,
    longitude=case when patch?'locality' and trim(patch->>'locality') is distinct from p.locality then null else p.longitude end,
    price=case when patch?'price' then (patch->>'price')::numeric else p.price end,
    bhk=case when patch?'bhk' then nullif(trim(patch->>'bhk'),'') else p.bhk end,
    description=case when patch?'description' then nullif(trim(patch->>'description'),'') else p.description end,
    carpet_area=case when patch?'carpet_area' then (patch->>'carpet_area')::numeric else p.carpet_area end,
    builtup_area=case when patch?'builtup_area' then (patch->>'builtup_area')::numeric else p.builtup_area end,
    maintenance=case when patch?'maintenance' then (patch->>'maintenance')::numeric else p.maintenance end,
    deposit=case when patch?'deposit' then (patch->>'deposit')::numeric else p.deposit end,
    furnishing=case when patch?'furnishing' then nullif(trim(patch->>'furnishing'),'') else p.furnishing end,
    parking=case when patch?'parking' then nullif(trim(patch->>'parking'),'') else p.parking end,
    possession_status=case when patch?'possession_status' then nullif(trim(patch->>'possession_status'),'') else p.possession_status end,
    amenities=case when patch?'amenities' then array(select jsonb_array_elements_text(patch->'amenities')) else p.amenities end
  where p.id=original.id returning p.* into updated;
  select string_agg(replace(key,'_',' '),', ' order by key) into fields from jsonb_object_keys(patch) as k(key);
  update public.concierge_listing_reviews l set status='changes_requested',
    snapshot=public.concierge_listing_snapshot(updated),content_hash=public.concierge_listing_hash(updated),
    corrections=left('Owner updated draft fields: '||fields||'. '||coalesce(notes,''),2000),responded_at=now()
  where l.id=review;
end;
$$;
revoke execute on function public.edit_concierge_listing_review(uuid,text,jsonb,text) from public;
grant execute on function public.edit_concierge_listing_review(uuid,text,jsonb,text) to anon,authenticated;
commit;
