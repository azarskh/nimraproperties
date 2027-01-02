begin;
alter table public.concierge_listing_reviews add column owner_changes jsonb not null default '{}'::jsonb;

-- Share only owner-facing listing data with the verified review recipient.
-- Never include contact records, internal notes, account identifiers, or raw storage credentials.
create or replace function public.concierge_listing_snapshot(p public.properties) returns jsonb
language sql stable set search_path='' as $$
 select jsonb_build_object('reference',p.ref_code,'title',p.title,'description',p.description,
    'locality',p.locality,'city',p.city,'address',p.address,'project_name',p.project_name,
    'category',p.category,'purpose',p.purpose,'property_type',p.property_type,'bhk',p.bhk,
    'price',p.price,'negotiated_price',p.negotiated_price,'price_negotiable',p.price_negotiable,
    'carpet_area',p.carpet_area,'builtup_area',p.builtup_area,'total_floors',p.total_floors,
    'floor_number',p.floor_number,'property_age',p.property_age,'facing',p.facing,
    'furnishing',p.furnishing,'parking',p.parking,'maintenance',p.maintenance,'deposit',p.deposit,
    'amenities',p.amenities,'possession_status',p.possession_status,'landmarks',p.landmarks,
    'listing_terms',p.listing_terms,'private_pricing',jsonb_build_object('minimum',p.private_pricing->'minimum'),
    'visit_availability',p.visit_availability)
$$;

-- Recompute the allowed projection from the current hash-verified record, so previously
-- issued review links gain the complete form without regenerating or changing their tokens.
create or replace function public.open_concierge_listing_review(review uuid, token text default null)
returns jsonb language sql stable security definer set search_path='' as $$
  select jsonb_build_object('id',l.id,'version',l.version,'status',l.status,'listing',public.concierge_listing_snapshot(p))
  from public.concierge_listing_reviews l join public.properties p on p.id=l.property_id
  where l.id=review and l.revoked_at is null and l.expires_at>now()
    and p.status='draft' and p.deleted_at is null and l.content_hash=public.concierge_listing_hash(p)
    and public.customer_kind()<>'locked'
    and (public.is_admin() or (public.customer_kind()='seller' and p.seller_user_id=auth.uid())
      or l.token_hash=public.concierge_token_hash(token))
$$;

-- The recipient can submit the corrected draft AND the authority to publish it in one transaction.
-- It remains a draft. Only Admin may publish, after checking the exact changes.
create function public.submit_concierge_owner_review(review uuid, token text, patch jsonb, notes text, permission boolean)
returns void language plpgsql security definer set search_path='' as $$
declare original public.properties; updated public.properties; candidate public.properties;
  r public.concierge_listing_reviews; entry record; effective jsonb; snapshot_before jsonb;
  snapshot_after jsonb; changes jsonb; names text;
begin
  if permission is not true or patch is null or jsonb_typeof(patch)<>'object'
    or pg_column_size(patch)>26000 or length(coalesce(notes,''))>1000 then
    raise exception 'Confirm authority to publish and provide valid property details';
  end if;
  select p.* into strict original from public.properties p join public.concierge_listing_reviews l on l.property_id=p.id where l.id=review for update of p;
  select * into strict r from public.concierge_listing_reviews l where l.id=review for update;
  if r.revoked_at is not null or r.expires_at<=now() or original.status<>'draft'
    or original.deleted_at is not null or r.status<>'awaiting_owner'
    or r.content_hash<>public.concierge_listing_hash(original)
    or public.customer_kind() in ('locked','admin')
    or not coalesce(r.token_hash=public.concierge_token_hash(token)
      or (public.customer_kind()='seller' and original.seller_user_id=auth.uid()),false)
    then raise exception 'Open the latest private review link'; end if;

  for entry in select key,value from jsonb_each(patch) loop
    if entry.key in ('price','negotiated_price','carpet_area','builtup_area','maintenance','deposit','minimum_price') then
      if jsonb_typeof(entry.value) not in ('number','null') or (entry.key='price' and jsonb_typeof(entry.value)<>'number')
        or (jsonb_typeof(entry.value)='number' and ((entry.value #>> '{}')::numeric<0 or (entry.value #>> '{}')::numeric>100000000000))
      then raise exception 'Enter valid price or area'; end if;
    elsif entry.key in ('floor_number','total_floors') then
      if jsonb_typeof(entry.value) not in ('number','null') or (jsonb_typeof(entry.value)='number' and
        ((entry.value #>> '{}') !~ (case when entry.key='floor_number' then '^-?[0-9]{1,3}$' else '^[0-9]{1,3}$' end))) then raise exception 'Enter valid floor number'; end if;
    elsif entry.key in ('title','locality','city','address','project_name','description','bhk','property_type','category','purpose','furnishing','parking','possession_status','property_age','facing') then
      if jsonb_typeof(entry.value) not in ('string','null') or length(entry.value #>> '{}') >
        (case when entry.key='description' then 3000 when entry.key='address' then 500 when entry.key='title' then 120 else 150 end)
      then raise exception 'Enter valid listing text'; end if;
    elsif entry.key='amenities' then
      if jsonb_typeof(entry.value)<>'array' then raise exception 'Enter amenities as a list'; end if;
      if jsonb_array_length(entry.value)>100 or exists(select 1 from jsonb_array_elements(entry.value) e where jsonb_typeof(e)<>'string' or length(e #>> '{}')>100)
      then raise exception 'Enter valid amenities'; end if;
    elsif entry.key='price_negotiable' then
      if jsonb_typeof(entry.value)<>'boolean' then raise exception 'Choose whether price is negotiable'; end if;
    elsif entry.key='landmarks' then
      if jsonb_typeof(entry.value)<>'array' or pg_column_size(entry.value)>4000 then raise exception 'Enter valid landmarks'; end if;
      if exists(select 1 from jsonb_array_elements(entry.value) e where jsonb_typeof(e)<>'object' or e-array['name','distance']<>'{}'::jsonb or jsonb_typeof(e->'name') is distinct from 'string' or jsonb_typeof(e->'distance') is distinct from 'string' or length(trim(e->>'name')) not between 1 and 100 or length(trim(e->>'distance')) not between 1 and 50) then raise exception 'Enter valid landmark names and distances'; end if;
    elsif entry.key='listing_terms' then
      if jsonb_typeof(entry.value)<>'object' or pg_column_size(entry.value)>10000 then raise exception 'Enter valid listing terms'; end if;
    elsif entry.key='visit_availability' then
      if jsonb_typeof(entry.value)<>'object' or pg_column_size(entry.value)>7000 or
        (entry.value - array['days','duration','dates','instructions','access'])<>'{}'::jsonb
      then raise exception 'Enter valid visit availability'; end if;
    else raise exception 'This field cannot be modified through the private review';
    end if;
  end loop;
  effective:=patch-'minimum_price';
  if patch?'minimum_price' then effective:=effective||jsonb_build_object('private_pricing',
    original.private_pricing||jsonb_build_object('minimum',patch->'minimum_price')); end if;
  select * into candidate from jsonb_populate_record(original,effective);
  if coalesce(length(trim(candidate.title)),0)<3 or coalesce(length(trim(candidate.city)),0)<2
    or coalesce(length(trim(candidate.locality)),0)<2 or coalesce(length(trim(candidate.property_type)),0)<1
    or coalesce(candidate.category,'') not in ('residential','commercial','plot') or coalesce(candidate.purpose,'') not in ('sell','rent','lease')
    or coalesce(candidate.price,-1)<0 or candidate.carpet_area>candidate.builtup_area
    or (candidate.floor_number>candidate.total_floors)
  then raise exception 'Check required property details, price, area and floor values'; end if;

  snapshot_before:=public.concierge_listing_snapshot(original);
  if effective<>'{}'::jsonb then
    update public.properties p set title=trim(candidate.title),city=trim(candidate.city),locality=trim(candidate.locality),
      address=candidate.address,project_name=candidate.project_name,category=candidate.category,purpose=candidate.purpose,
      property_type=candidate.property_type,bhk=candidate.bhk,description=candidate.description,
      price=candidate.price,negotiated_price=candidate.negotiated_price,price_negotiable=candidate.price_negotiable,
      carpet_area=candidate.carpet_area,builtup_area=candidate.builtup_area,maintenance=candidate.maintenance,deposit=candidate.deposit,
      total_floors=candidate.total_floors,floor_number=candidate.floor_number,property_age=candidate.property_age,
      facing=candidate.facing,furnishing=candidate.furnishing,parking=candidate.parking,possession_status=candidate.possession_status,
      amenities=candidate.amenities,landmarks=candidate.landmarks,listing_terms=candidate.listing_terms,
      private_pricing=candidate.private_pricing,visit_availability=candidate.visit_availability,
      latitude=case when (candidate.city,candidate.locality,candidate.address) is distinct from (original.city,original.locality,original.address) then null else p.latitude end,
      longitude=case when (candidate.city,candidate.locality,candidate.address) is distinct from (original.city,original.locality,original.address) then null else p.longitude end
    where p.id=original.id returning p.* into updated;
  else updated:=original; end if;
  snapshot_after:=public.concierge_listing_snapshot(updated);
  select coalesce(jsonb_object_agg(key,jsonb_build_object('before',snapshot_before->key,'after',snapshot_after->key)),'{}'::jsonb),
    string_agg(replace(key,'_',' '),', ' order by key) into changes,names
    from jsonb_object_keys(snapshot_after) k(key) where snapshot_before->key is distinct from snapshot_after->key;
  update public.concierge_listing_reviews l set status='approved',snapshot=snapshot_after,
    content_hash=public.concierge_listing_hash(updated),owner_changes=r.owner_changes||changes,
    corrections=left(concat(case when names is not null then 'Owner updated: '||names||'. ' else '' end,trim(coalesce(notes,''))),2000),
    responded_at=now() where l.id=review;
end;
$$;
revoke execute on function public.submit_concierge_owner_review(uuid,text,jsonb,text,boolean) from public;
grant execute on function public.submit_concierge_owner_review(uuid,text,jsonb,text,boolean) to anon,authenticated;

create or replace function public.admin_concierge_listing_status(property uuid) returns jsonb
language sql stable security definer set search_path='' as $$
  select jsonb_build_object('id',l.id,'status',l.status,'version',l.version,
    'corrections',l.corrections,'responded_at',l.responded_at,'owner_changes',l.owner_changes,
    'stale',l.content_hash<>public.concierge_listing_hash(p))
  from public.concierge_listing_reviews l join public.properties p on p.id=l.property_id
  where l.property_id=property and public.is_admin() order by l.version desc limit 1
$$;
commit;
