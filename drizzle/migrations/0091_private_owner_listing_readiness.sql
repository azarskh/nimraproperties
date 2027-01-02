begin;

-- Owner declarations are intentionally stored under the existing private listing data.
-- Only approved public specifications are returned by public catalogue queries.
create function public.valid_owner_listing_intake(value jsonb) returns boolean
language plpgsql immutable set search_path='' as $$
declare entry record;
begin
  if value is null then return true;end if;
  if jsonb_typeof(value)<>'object' or pg_column_size(value)>5000
    or value-array['pin_code','maps_url','latitude','longitude','under_loan','occupancy_status','follow_up','documents']<>'{}'
    or (value?'latitude') is distinct from (value?'longitude')
  then return false;end if;
  for entry in select * from jsonb_each(value) loop
    if entry.key='documents' then
      if jsonb_typeof(entry.value)<>'object'
        or entry.value-array['sale_deed','index_ii','property_tax','occupancy_certificate',
          'share_certificate','maintenance_clearance','land_record','ownership_proof','identity_proof',
          'registered_rental','tenancy_agreement','rental_restrictions','lender_clearance']<>'{}'
        or exists(select 1 from jsonb_each(entry.value) d where jsonb_typeof(d.value)<>'string'
          or d.value #>> '{}' not in ('Yes','No','Not sure','Not applicable'))
      then return false;end if;
    elsif entry.key in ('latitude','longitude') then
      if jsonb_typeof(entry.value)<>'number' then return false;end if;
      if abs((entry.value #>> '{}')::numeric) > (case when entry.key='latitude' then 90 else 180 end)
      then return false;end if;
    elsif jsonb_typeof(entry.value)<>'string' then return false;
    elsif entry.key in ('under_loan','follow_up') and entry.value #>> '{}' not in ('Yes','No') then return false;
    elsif entry.key='occupancy_status' and entry.value #>> '{}' not in ('Vacant','Tenant occupied','Self occupied') then return false;
    elsif entry.key='pin_code' and entry.value #>> '{}' !~ '^[1-9][0-9]{5}$' then return false;
    elsif entry.key='maps_url' and (length(entry.value #>> '{}')>500 or
      entry.value #>> '{}' !~* '^https://(www[.]google[.]com/maps[/?]|maps[.]app[.]goo[.]gl/|maps[.]google[.]com/)') then return false;
    end if;
  end loop;
  return true;
end;
$$;
alter table public.properties add constraint valid_private_owner_intake
  check(public.valid_owner_listing_intake(private_pricing->'owner_intake')) not valid;
alter table public.seller_applications add constraint valid_private_application_owner_intake
  check(public.valid_owner_listing_intake(details->'private_pricing'->'owner_intake')) not valid;

create table public.property_document_verifications (
  id uuid primary key default gen_random_uuid(),
  property_id uuid not null references public.properties(id),
  document_key text not null,
  declared_answer text not null,
  state text not null check(state in ('verification_needed','verified')),
  actor_id uuid not null references auth.users(id),
  recorded_at timestamptz not null default now(),
  invalidated_at timestamptz
);
create index property_document_verification_history
  on public.property_document_verifications(property_id,document_key,recorded_at desc,id desc);
alter table public.property_document_verifications enable row level security;
revoke all privileges on public.property_document_verifications from public,anon,authenticated;

create function public.invalidate_owner_document_verifications() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  update public.property_document_verifications v set invalidated_at=now()
  where v.property_id=new.id and v.invalidated_at is null
    and (old.private_pricing->'owner_intake'->'documents'->>v.document_key) is distinct from
      (new.private_pricing->'owner_intake'->'documents'->>v.document_key);
  return null;
end;
$$;
revoke execute on function public.invalidate_owner_document_verifications() from public,anon,authenticated;
create trigger owner_document_declaration_changed after update of private_pricing on public.properties
for each row when (old.private_pricing is distinct from new.private_pricing)
execute function public.invalidate_owner_document_verifications();

create function public.admin_property_document_state(property uuid) returns jsonb
language sql stable security definer set search_path='' as $$
  select coalesce(jsonb_object_agg(key,jsonb_build_object('answer',answer,
    'state',coalesce(event.state,'owner_declared'),'recorded_at',event.recorded_at)), '{}'::jsonb)
  from public.properties p cross join lateral jsonb_each_text(
    coalesce(p.private_pricing->'owner_intake'->'documents','{}')) d(key,answer)
  left join lateral (
    select v.state,v.declared_answer,v.recorded_at,v.invalidated_at from public.property_document_verifications v
    where v.property_id=p.id and v.document_key=d.key order by v.recorded_at desc,v.id desc limit 1
  ) event on event.declared_answer=d.answer and event.invalidated_at is null
  where p.id=property and p.deleted_at is null and public.is_admin()
$$;

create function public.admin_record_document_verification(property uuid, item text, answer text, decision text)
returns void language plpgsql security definer set search_path='' as $$
declare stored text;
begin
  if not coalesce(public.is_admin(),false) then raise exception 'Administrator required' using errcode='42501';end if;
  if decision is null or decision not in ('verified','verification_needed') then raise exception 'Choose a verification status';end if;
  select p.private_pricing->'owner_intake'->'documents'->>item into stored from public.properties p
    where p.id=property and p.deleted_at is null for update;
  if stored is null or stored is distinct from answer or (decision='verified' and stored<>'Yes')
  then raise exception 'Check the latest Owner declaration before recording verification';end if;
  insert into public.property_document_verifications(property_id,document_key,declared_answer,state,actor_id)
    values(property,item,stored,decision,auth.uid());
end;
$$;
revoke execute on function public.admin_property_document_state(uuid), public.admin_record_document_verification(uuid,text,text,text)
  from public,anon,authenticated;
grant execute on function public.admin_property_document_state(uuid), public.admin_record_document_verification(uuid,text,text,text)
  to authenticated;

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
    'listing_terms',p.listing_terms,'private_pricing',jsonb_build_object('minimum',p.private_pricing->'minimum','owner_intake',p.private_pricing->'owner_intake'),
    'visit_availability',p.visit_availability)
$$;

create function public.write_owner_review_details(review uuid, token text, patch jsonb, notes text, permission boolean, submit_for_approval boolean)
returns void language plpgsql security definer set search_path='' as $$
declare original public.properties; updated public.properties; candidate public.properties;
  r public.concierge_listing_reviews; entry record; effective jsonb; snapshot_before jsonb;
  snapshot_after jsonb; changes jsonb; names text;
begin
  if (submit_for_approval and permission is not true) or patch is null or jsonb_typeof(patch)<>'object'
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
    elsif entry.key='owner_intake' then
      if jsonb_typeof(entry.value) is distinct from 'object' or not public.valid_owner_listing_intake(entry.value)
      then raise exception 'Enter valid private location and document details';end if;
    elsif entry.key='visit_availability' then
      if jsonb_typeof(entry.value)<>'object' or pg_column_size(entry.value)>7000 or
        (entry.value - array['days','duration','dates','instructions','access'])<>'{}'::jsonb
      then raise exception 'Enter valid visit availability'; end if;
    else raise exception 'This field cannot be modified through the private review';
    end if;
  end loop;
  effective:=patch-array['minimum_price','owner_intake'];
  if patch ?| array['minimum_price','owner_intake'] then
    effective:=effective||jsonb_build_object('private_pricing',original.private_pricing
      || case when patch?'minimum_price' then jsonb_build_object('minimum',patch->'minimum_price') else '{}'::jsonb end
      || case when patch?'owner_intake' then jsonb_build_object('owner_intake',patch->'owner_intake') else '{}'::jsonb end);
  end if;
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
  select coalesce(jsonb_object_agg(key,jsonb_build_object('before',coalesce(r.owner_changes->key->'before',snapshot_before->key),'after',snapshot_after->key)),'{}'::jsonb),
    string_agg(replace(key,'_',' '),', ' order by key) into changes,names
    from jsonb_object_keys(snapshot_after) k(key) where snapshot_before->key is distinct from snapshot_after->key;
  update public.concierge_listing_reviews l
    set status=case when submit_for_approval then 'approved' else l.status end,
        snapshot=snapshot_after, content_hash=public.concierge_listing_hash(updated),
        owner_changes=r.owner_changes||changes,
        corrections=case when submit_for_approval then
          left(concat(case when names is not null then 'Owner updated: '||names||'. ' else '' end,trim(coalesce(notes,''))),2000)
          else l.corrections end,
        responded_at=case when submit_for_approval then now() else l.responded_at end,
        content_revision=case when submit_for_approval then l.content_revision else l.content_revision+1 end
    where l.id=review;
end;
$$;

revoke execute on function public.write_owner_review_details(uuid,text,jsonb,text,boolean,boolean)
  from public,anon,authenticated,service_role;

create or replace function public.submit_concierge_owner_review(review uuid, token text, patch jsonb, notes text, permission boolean)
returns void language sql security definer set search_path='' as $$
  select public.write_owner_review_details(review,token,patch,notes,permission,true)
$$;

create function public.save_owner_review_details(review uuid, token text, patch jsonb, expected_revision integer)
returns integer language plpgsql security definer set search_path='' as $$
declare revision integer;
begin
  perform public.lock_concierge_review_revision(review,token,expected_revision);
  perform public.write_owner_review_details(review,token,patch,'',false,false);
  select content_revision into strict revision from public.concierge_listing_reviews where id=review;
  return revision;
end;
$$;
revoke execute on function public.save_owner_review_details(uuid,text,jsonb,integer) from public,anon,authenticated;
grant execute on function public.save_owner_review_details(uuid,text,jsonb,integer) to anon,authenticated;

commit;
