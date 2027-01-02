-- Run after 0109 in isolated rollback transaction only. No live data.
do $owner_private_service$
#variable_conflict use_variable
declare owner_id uuid:=gen_random_uuid(); other_id uuid:=gen_random_uuid(); admin_id uuid; contact uuid; other_contact uuid;
  own_draft uuid:=gen_random_uuid(); own_published uuid:=gen_random_uuid(); other_draft uuid:=gen_random_uuid(); own_archived uuid:=gen_random_uuid();
  unlisted_req uuid; draft_req uuid; published_req uuid; bad uuid; secret text:=repeat('9',64); property_count integer; app_count integer; caught boolean;
  form jsonb:='{"name":"Synthetic service Owner","phone":"9000098818","location":"Apartment · Private home · Dhanori","contact_via":"website","source":"website","consent":true,"items":[{"code":"cleaning","notes":"Clean two rooms"}]}';
  version text:='2027-01-03-v3'; record jsonb;
begin
  select user_id into strict admin_id from public.user_roles where role='admin' limit 1;
  insert into auth.users(id,email,raw_user_meta_data) values
    (owner_id,owner_id||'@example.invalid','{"full_name":"QA Service Owner"}'),
    (other_id,other_id||'@example.invalid','{"full_name":"QA Other Owner"}');
  insert into public.seller_contacts(auth_user_id,full_name) values(owner_id,'QA Service Owner') returning id into contact;
  insert into public.seller_contacts(auth_user_id,full_name) values(other_id,'QA Other Owner') returning id into other_contact;
  insert into public.properties(id,seller_user_id,seller_contact_id,slug,title,category,purpose,property_type,locality,price,status) values
    (own_draft,owner_id,contact,'qa-private-draft-'||own_draft,'QA Pending Owner Property','residential','sell','Apartment','Dhanori',5000000,'draft'),
    (own_published,owner_id,contact,'qa-private-published-'||own_published,'QA Published Owner Property','residential','sell','Apartment','Dhanori',5000000,'draft'),
    (other_draft,other_id,other_contact,'qa-other-draft-'||other_draft,'QA Other Owner Property','residential','sell','Apartment','Dhanori',5000000,'draft'),
    (own_archived,owner_id,contact,'qa-archived-'||own_archived,'QA Archived Owner Property','residential','sell','Apartment','Dhanori',5000000,'archived');
  perform set_config('request.jwt.claim.sub',admin_id::text,true);
  perform public.admin_attest_property_terms(own_published,version,true,'phone');
  update public.properties set status='published' where id=own_published;
  select count(*) into property_count from public.properties;
  select count(*) into app_count from public.seller_applications;
  perform set_config('request.jwt.claim.sub',owner_id::text,true);
  set local role authenticated;
  if public.customer_kind()<>'seller' then raise exception 'QA Owner not active';end if;
  unlisted_req:=(public.submit_concierge_services_with_terms(form||jsonb_build_object('property_id',null),gen_random_uuid(),secret,version,true,false)->>'id')::uuid;
  draft_req:=(public.submit_concierge_services_with_terms(form||jsonb_build_object('property_id',own_draft,'location','QA Pending Owner Property'),gen_random_uuid(),secret,version,true,false)->>'id')::uuid;
  published_req:=(public.submit_concierge_services_with_terms(form||jsonb_build_object('property_id',own_published,'location','QA Published Owner Property'),gen_random_uuid(),secret,version,true,false)->>'id')::uuid;
  if public.open_concierge_service(unlisted_req,null) is null or public.open_concierge_service(draft_req,null) is null then raise exception 'Owner cannot reopen own private request';end if;
  if not exists(select 1 from jsonb_array_elements(public.owner_service_records()) e where e->>'concierge_request_id'=draft_req::text) then raise exception 'Owner history missing concierge request';end if;
  foreach bad in array array[other_draft,own_archived] loop
    caught:=false;begin perform public.submit_concierge_services_with_terms(form||jsonb_build_object('property_id',bad),gen_random_uuid(),secret,version,true,false);exception when others then caught:=true;end;
    if not caught then raise exception 'Unauthorized or archived property accepted';end if;
  end loop;
  caught:=false;begin perform public.request_owner_service('promotion',null,'QA promotion');exception when others then caught:=true;end;if not caught then raise exception 'Unlisted promotion accepted';end if;
  caught:=false;begin perform public.request_owner_service('promotion',own_draft,'QA promotion');exception when others then caught:=true;end;if not caught then raise exception 'Draft promotion accepted';end if;
  reset role;
  if (select count(*) from public.properties)<>property_count or (select count(*) from public.seller_applications)<>app_count then raise exception 'Service intake created property/listing records';end if;
  if not exists(select 1 from public.concierge_service_requests r where r.id=unlisted_req and r.property_id is null and r.location=form->>'location')
    or not exists(select 1 from public.concierge_service_requests r where r.id=draft_req and r.property_id=own_draft)
    or not exists(select 1 from public.concierge_service_requests r where r.id=published_req and r.property_id=own_published)
    or not exists(select 1 from public.owner_service_requests r where r.concierge_request_id=unlisted_req and r.owner_id=owner_id and r.property_id is null)
    or (select status from public.properties where id=own_draft)<>'draft'
  then raise exception 'Private service property context or visibility changed';end if;
  perform set_config('request.jwt.claim.sub',other_id::text,true);set local role authenticated;
  if public.open_concierge_service(draft_req,null) is not null or public.open_concierge_service(unlisted_req,null) is not null then raise exception 'Other Owner could read private service';end if;
  reset role;
  perform set_config('request.jwt.claim.sub',admin_id::text,true);set local role authenticated;
  if jsonb_array_length(public.admin_nimra_terms('service_request',draft_req))<>1
    or not exists(select 1 from jsonb_array_elements(public.admin_concierge_service_queue()) e where e->>'id'=unlisted_req::text)
  then raise exception 'Admin service queue or consent missing';end if;
  reset role;
end $owner_private_service$;
