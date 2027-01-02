-- Local regression fixture for 0089–0090. Run inside the migration rehearsal transaction.
do $portfolio$
declare
  owner_id uuid:=gen_random_uuid(); other_id uuid:=gen_random_uuid();
  contact uuid; other_contact uuid; p uuid; other_property uuid; review uuid; appointment uuid;
  first_version timestamptz; other_version timestamptz; token text:=repeat('9',64);
  form jsonb; result jsonb; attempt integer;
begin
  insert into auth.users(id,email,raw_user_meta_data) values
    (owner_id,owner_id::text||'@example.invalid','{"full_name":"Synthetic Owner"}'),
    (other_id,other_id::text||'@example.invalid','{"full_name":"Other Synthetic Owner"}');
  insert into public.seller_contacts(auth_user_id,full_name) values(owner_id,'Synthetic Owner') returning id into contact;
  insert into public.seller_contacts(auth_user_id,full_name) values(other_id,'Other Synthetic Owner') returning id into other_contact;
  insert into public.properties(seller_user_id,seller_contact_id,slug,title,category,property_type,bhk,locality,price,status,visit_availability)
    values(owner_id,contact,'rollback-qa-'||owner_id,'Synthetic portfolio listing','residential','Apartment','4 BHK+','Dhanori',5000000,'draft','{"instructions":"Keep this instruction"}')
    returning id,updated_at into p,first_version;
  insert into public.properties(seller_user_id,seller_contact_id,slug,title,category,property_type,locality,price,status)
    values(other_id,other_contact,'rollback-qa-'||other_id,'Synthetic villa','residential','Villa','Dhanori',6000000,'draft')
    returning id,updated_at into other_property,other_version;
  if (select discovery_type from public.properties where id=p) is distinct from '3 BHK & above'
    or (select discovery_type from public.properties where id=other_property) is distinct from 'Independent House'
    or public.property_discovery_type('plot','Agricultural Land',null) is distinct from 'Plot/Land'
    or public.property_discovery_type('commercial','Warehouse',null) is distinct from 'Commercial Property'
    or public.property_discovery_type('residential','Apartment',null) is not null
  then raise exception 'Unexpected legacy type mapping';end if;
  if exists(select 1 from public.properties q where q.id=p and public.concierge_listing_hash(q) is distinct from
     sha256(convert_to((to_jsonb(q)-array['updated_at','status','published_at','featured','interest_count','discovery_type'])::text,'UTF8')))
  then raise exception 'The derived column changed the legacy review digest';end if;

  insert into public.concierge_listing_reviews(property_id,owner_contact_id,version,snapshot,content_hash,token_hash,verification_reference,created_by)
  select id,contact,1,public.concierge_listing_snapshot(q),public.concierge_listing_hash(q),public.concierge_token_hash(token),
    'Synthetic Owner verified for rollback',owner_id from public.properties q where q.id=p
  returning id into review;
  perform set_config('request.jwt.claim.sub',other_id::text,true);
  set local role authenticated;
  if public.my_current_property_review(p) is not null
    or public.open_concierge_listing_review(review,null) is not null
    or (public.owner_portfolio_activity()?p::text)
  then raise exception 'Another Owner could access the draft or its metrics';end if;
  reset role;

  perform set_config('request.jwt.claim.sub',owner_id::text,true);
  set local role authenticated;
  result:=public.my_current_property_review(p);
  if result->>'id' is distinct from review::text or result?'token'
    or public.open_concierge_listing_review(review,null) is null
  then raise exception 'Linked Owner could not open the current review safely';end if;
  reset role;

  perform set_config('request.jwt.claim.sub','',true);
  set local role anon;
  if has_function_privilege('anon','public.owner_portfolio_activity()','execute')
    or has_function_privilege('anon','public.save_owner_availability_bulk(jsonb,jsonb)','execute')
    or has_function_privilege('anon','public.my_current_property_review(uuid)','execute')
    or public.open_concierge_listing_review(review,token) is null
  then raise exception 'Guest role scope or existing link failed';end if;
  reset role;

  perform set_config('request.jwt.claim.sub',owner_id::text,true);
  set local role authenticated;
  perform public.accept_owner_listing_terms(a->>'version') from public.owner_listing_terms() a where a is not null;
  form:='{"title":"Synthetic Owner application","owner_name":"Synthetic Owner","owner_phone":"9000098811","category":"residential","purpose":"sell","property_type":"Apartment","locality":"Dhanori","photo_paths":[],"details":{"media_plan":"nimra_photoshoot"}}';
  for attempt in 1..3 loop
    perform public.submit_seller_application(form||jsonb_build_object('title','Synthetic Owner application '||attempt));
  end loop;
  begin
    perform public.save_owner_availability_bulk(jsonb_build_array(jsonb_build_object('id',p,'version',first_version),
      jsonb_build_object('id',other_property,'version',other_version)), '{"days":{"Tuesday":["10:30"]},"dates":[],"duration":"30"}');
    raise exception 'Bulk update accepted someone else’s property';
  exception when raise_exception then
    if sqlerrm <> 'Listing unavailable or changed' then raise;end if;
  end;
  reset role;
  if (select visit_availability->'days' from public.properties where id=p) is not null
  then raise exception 'Failed bulk update changed an earlier selected record';end if;
  set local role authenticated;
  perform public.save_owner_availability_bulk(jsonb_build_array(jsonb_build_object('id',p,'version',first_version)),
    '{"days":{"Tuesday":["10:30"]},"dates":["2027-10-31"],"duration":"30"}');
  reset role;
  if not exists(select 1 from public.properties where id=p and visit_availability->>'instructions'='Keep this instruction'
    and visit_availability->'days'->'Tuesday'='["10:30"]' and status='draft')
    or public.open_concierge_listing_review(review,token) is null
    or (select content_revision from public.concierge_listing_reviews where id=review)<>2
    or (select count(*) from public.seller_applications where owner_user_id=owner_id)<>3
  then raise exception 'Bulk timings or unlimited application submission failed';end if;
end
$portfolio$;

do $private_readiness$
declare
  owner_id uuid:=gen_random_uuid(); other_id uuid:=gen_random_uuid(); administrator uuid:=gen_random_uuid();
  contact uuid; property uuid; listing uuid; review uuid; photo text;
  token text:=repeat('7',64); reply integer; media jsonb; value jsonb;
begin
  insert into auth.users(id,email,raw_user_meta_data) values
    (owner_id,owner_id::text||'@example.invalid','{"full_name":"Media Owner"}'),
    (other_id,other_id::text||'@example.invalid','{"full_name":"Another Owner"}'),
    (administrator,administrator::text||'@example.invalid','{"full_name":"Synthetic Administrator"}');
  insert into public.user_roles(user_id,role) values(administrator,'admin');
  insert into public.seller_contacts(auth_user_id,full_name) values(owner_id,'Media Owner') returning id into contact;
  insert into public.properties(seller_user_id,seller_contact_id,slug,title,category,property_type,locality,price,status)
    values(owner_id,contact,'rollback-qa-'||gen_random_uuid(),'Media fixture','residential','Apartment','Dhanori',9000000,'draft')
    returning id into property;
  insert into public.concierge_listing_reviews(property_id,owner_contact_id,version,snapshot,content_hash,token_hash,verification_reference,created_by)
  select id,contact,1,public.concierge_listing_snapshot(p),public.concierge_listing_hash(p),public.concierge_token_hash(token),
    'Synthetic checked Owner',administrator from public.properties p where p.id=property returning id into review;
  update storage.buckets set public=false where id='property-photos';
  photo:='concierge-review/'||review||'/'||gen_random_uuid()||'.jpg';
  insert into storage.objects(bucket_id,name) values('property-photos',photo);

  perform set_config('request.jwt.claim.sub',other_id::text,true);
  set local role authenticated;
  if public.can_attach_concierge_review_photo(review,null)
    or public.open_concierge_listing_review(review,null) is not null
    or public.owner_workspace_agenda(property)<>'[]'
  then raise exception 'Review media or agenda crossed Owner boundary';end if;
  if public.admin_property_document_state(property)<>'{}' then raise exception 'Private checks reached another Owner';end if;
  reset role;

  perform set_config('request.jwt.claim.sub',owner_id::text,true);
  set local role authenticated;
  if not public.can_attach_concierge_review_photo(review,null)
  then raise exception 'Linked Owner cannot attach private media';end if;
  reply:=public.save_owner_review_details(review,null,
    '{"owner_intake":{"pin_code":"411015","under_loan":"Yes","documents":{"title_document":"Yes"}}}',1);
  raise exception 'An invalid document key was accepted';
exception when raise_exception then
  if sqlerrm<>'Enter valid private location and document details' then raise;end if;
end
$private_readiness$;

do $owned_media$
declare
  owner_id uuid:=gen_random_uuid(); administrator uuid:=gen_random_uuid();
  contact uuid; property uuid; listing uuid; review uuid; photo text;
  token text:=repeat('8',64); current_revision integer; media jsonb; value jsonb;
begin
  insert into auth.users(id,email,raw_user_meta_data) values
    (owner_id,owner_id::text||'@example.invalid','{"full_name":"Media Owner"}'),
    (administrator,administrator::text||'@example.invalid','{"full_name":"Synthetic Administrator"}');
  insert into public.user_roles(user_id,role) values(administrator,'admin');
  insert into public.seller_contacts(auth_user_id,full_name) values(owner_id,'Media Owner') returning id into contact;
  insert into public.properties(seller_user_id,seller_contact_id,slug,title,category,property_type,locality,price,status)
    values(owner_id,contact,'rollback-qa-'||gen_random_uuid(),'Media fixture','residential','Apartment','Dhanori',9000000,'draft')
    returning id into property;
  insert into public.concierge_listing_reviews(property_id,owner_contact_id,version,snapshot,content_hash,token_hash,verification_reference,created_by)
  select id,contact,1,public.concierge_listing_snapshot(p),public.concierge_listing_hash(p),public.concierge_token_hash(token),
    'Synthetic checked Owner',administrator from public.properties p where p.id=property returning id into review;
  update storage.buckets set public=false where id='property-photos';
  photo:='concierge-review/'||review||'/'||gen_random_uuid()||'.jpg';
  insert into storage.objects(bucket_id,name) values('property-photos',photo);

  perform set_config('request.jwt.claim.sub',owner_id::text,true);
  set local role authenticated;
  current_revision:=public.save_owner_review_details(review,null,
    '{"owner_intake":{"pin_code":"411015","documents":{"property_tax":"Yes"},"latitude":18.56,"longitude":73.87}}',1);
  if current_revision<>2 or public.open_concierge_listing_review(review,null)->>'status'<>'awaiting_owner'
  then raise exception 'Save draft submitted the review or lost the lock';end if;
  media:=public.attach_concierge_review_photo_versioned(review,null,photo,'Kitchen',2);
  if media->>'revision'<>'3' or media->>'count'<>'1' then raise exception 'Tokenless upload failed';end if;
  begin
    perform public.remove_concierge_review_photo_versioned(review,null,photo,2);
    raise exception 'Stale media request was accepted';
  exception when raise_exception then
    if sqlerrm not like 'Draft updated.%' then raise;end if;
  end;
  if public.categorize_concierge_review_photo_versioned(review,null,photo,'Other',3)<>4
    or public.remove_concierge_review_photo_versioned(review,null,photo,4)<>5
  then raise exception 'Tokenless category or removal failed';end if;
  reset role;
  if public.listing_photo_live(photo)
  then raise exception 'Private uploaded photo was public';end if;
  if has_column_privilege('anon','public.properties','private_pricing','select')
    or has_function_privilege('anon','public.attach_concierge_review_photo_versioned(uuid,text,text,text,integer)','execute')
  then raise exception 'New private data or media write exposed to guests';end if;

  perform set_config('request.jwt.claim.sub',administrator::text,true);
  set local role authenticated;
  perform public.admin_record_document_verification(property,'property_tax','Yes','verified');
  value:=public.admin_property_document_state(property);
  if value->'property_tax'->>'state' is distinct from 'verified' then raise exception 'Verification missing';end if;
  reset role;
  perform set_config('request.jwt.claim.sub',owner_id::text,true);
  set local role authenticated;
  perform public.save_owner_review_details(review,null,'{"owner_intake":{"documents":{"property_tax":"Not sure"}}}',5);
  perform public.save_owner_review_details(review,null,'{"owner_intake":{"documents":{"property_tax":"Yes"}}}',6);
  reset role;
  if not exists (select 1 from public.property_document_verifications v where v.property_id=property and v.invalidated_at is not null)
  then raise exception 'Old verification remained after the declaration changed';end if;
  perform set_config('request.jwt.claim.sub','',true);
  set local role anon;
  if public.open_concierge_listing_review(review,token)->>'revision'<>'7'
  then raise exception 'Legacy guest review did not stay valid';end if;
  reset role;

  insert into public.properties(seller_user_id,seller_contact_id,slug,title,category,property_type,locality,price,status)
    values(owner_id,contact,'rollback-qa-'||gen_random_uuid(),'Published synthetic property','residential','Apartment','Dhanori',9000000,'published')
    returning id into listing;
  insert into public.enquiries(property_id,kind,name,phone) values(listing,'interest','Synthetic Seeker','9000098765');
  if (select count(*) from public.customer_notifications n where n.recipient_id=owner_id
     and n.entity_id=listing and n.event_key like 'owner-property-interest:%')<>1
  then raise exception 'Owner interest notification missing or duplicated';end if;
end
$owned_media$;
