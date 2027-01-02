-- Run after 0110 in an isolated rollback only. No production writes.
do $pending_application_service$
#variable_conflict use_variable
declare owner_id uuid:=gen_random_uuid(); other_id uuid:=gen_random_uuid(); admin_id uuid; owner_contact uuid; other_contact uuid;
  application uuid:=gen_random_uuid(); foreign_application uuid:=gen_random_uuid(); rejected_application uuid:=gen_random_uuid();
  linked_application uuid:=gen_random_uuid(); linked_property uuid:=gen_random_uuid(); req uuid; bad_id uuid;
  property_count integer; application_count integer; caught boolean; result jsonb; secret text:=repeat('b',64);
  version text:='2027-01-03-v3'; form jsonb:='{"name":"QA Owner","phone":"9000098818","source":"website","contact_via":"website","consent":true,"location":"Untrusted location supplied by client","items":[{"code":"cleaning","notes":"Clean rooms before handover"}]}';
begin
  select user_id into strict admin_id from public.user_roles where role='admin' limit 1;
  insert into auth.users(id,email,raw_user_meta_data) values (owner_id,owner_id||'@example.invalid','{"full_name":"QA Service Owner"}'),(other_id,other_id||'@example.invalid','{"full_name":"QA Other Owner"}');
  insert into public.seller_contacts(auth_user_id,full_name) values(owner_id,'QA Service Owner') returning id into owner_contact;
  insert into public.seller_contacts(auth_user_id,full_name) values(other_id,'QA Other Owner') returning id into other_contact;
  insert into public.properties(id,seller_user_id,seller_contact_id,slug,title,category,property_type,locality,status) values(linked_property,owner_id,owner_contact,'qa-linked-'||linked_property,'QA linked draft','residential','Apartment','Dhanori','draft');
  insert into public.seller_applications(id,owner_user_id,seller_contact_id,owner_name,owner_phone,title,category,purpose,property_type,locality,status,property_id,ref_code) values
   (application,owner_id,owner_contact,'QA Owner','9000098818','QA Awaiting Approval','residential','sell','Apartment','Dhanori','under_verification',null,'QA-'||left(application::text,12)),
   (foreign_application,other_id,other_contact,'QA Other Owner','9000098819','QA Other Pending','residential','sell','Apartment','Dhanori','pending_review',null,'QA-'||left(foreign_application::text,12)),
   (rejected_application,owner_id,owner_contact,'QA Owner','9000098818','QA Rejected','residential','sell','Apartment','Dhanori','rejected',null,'QA-'||left(rejected_application::text,12)),
   (linked_application,owner_id,owner_contact,'QA Owner','9000098818','QA Linked','residential','sell','Apartment','Dhanori','under_verification',linked_property,'QA-'||left(linked_application::text,12));
  select count(*) into property_count from public.properties;select count(*) into application_count from public.seller_applications;
  perform set_config('request.jwt.claim.sub',owner_id::text,true);set local role authenticated;
  req:=(public.submit_concierge_services_with_terms(form||jsonb_build_object('application_id',application,'property_id',null),gen_random_uuid(),secret,version,true,false)->>'id')::uuid;
  result:=public.open_concierge_service(req,null);
  if result is null or result->>'location' not like '%QA Awaiting Approval%Dhanori' or result->'admin_contact'<>'null'::jsonb then raise exception 'Owner private service scope or trusted context failed';end if;
  foreach bad_id in array array[foreign_application,rejected_application,linked_application] loop
    caught:=false;begin perform public.submit_concierge_services_with_terms(form||jsonb_build_object('application_id',bad_id),gen_random_uuid(),secret,version,true,false);exception when others then caught:=true;end;if not caught then raise exception 'Invalid, foreign, or already linked application accepted';end if;
  end loop;
  caught:=false;begin perform public.submit_concierge_services_with_terms(form||jsonb_build_object('application_id',application,'property_id',linked_property),gen_random_uuid(),secret,version,true,false);exception when others then caught:=true;end;if not caught then raise exception 'Two property contexts accepted';end if;
  reset role;
  if not exists(select 1 from public.concierge_service_requests r where r.id=req and r.application_id=application and r.property_id is null)
    or (select count(*) from public.properties)<>property_count or (select count(*) from public.seller_applications)<>application_count
    or (select status from public.seller_applications where id=application)<>'under_verification'
    or not exists(select 1 from public.owner_service_requests s where s.concierge_request_id=req and s.owner_id=owner_id and s.property_id is null)
  then raise exception 'Service created or changed a listing/application';end if;
  perform set_config('request.jwt.claim.sub',other_id::text,true);set local role authenticated;
  if public.open_concierge_service(req,null) is not null then raise exception 'Other owner read service request';end if;
  reset role;perform set_config('request.jwt.claim.sub','',true);set local role anon;
  if public.open_concierge_service(req,null) is not null then raise exception 'Unprivileged guest read private request';end if;
  caught:=false;begin perform public.submit_concierge_services_with_terms(form||jsonb_build_object('application_id',application),gen_random_uuid(),secret,version,true,false);exception when others then caught:=true;end;if not caught then raise exception 'Guest linked an application';end if;
  reset role;perform set_config('request.jwt.claim.sub',admin_id::text,true);set local role authenticated;
  result:=public.open_concierge_service(req,null);
  if result->'admin_contact'->>'application_id' is distinct from application::text or not exists(select 1 from jsonb_array_elements(public.admin_concierge_service_queue()) e where e->>'id'=req::text and e->>'application_id'=application::text)
  then raise exception 'Admin application association missing';end if;
  reset role;
end $pending_application_service$;
