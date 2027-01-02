create temporary table qa_service_backfill(id uuid primary key,expected text not null) on commit drop;
do $backfill_before$
#variable_conflict use_variable
declare owner_id uuid:=gen_random_uuid(); seeker_id uuid:=gen_random_uuid(); owner_contact uuid; property uuid:=gen_random_uuid(); c_owner uuid; c_seeker uuid; c_guest uuid; record_id uuid;
begin
 insert into auth.users(id,email,raw_user_meta_data) values(owner_id,owner_id||'@example.invalid','{"full_name":"QA Old Owner","phone":"9000089841"}'),(seeker_id,seeker_id||'@example.invalid','{"account_kind":"buyer","full_name":"QA Old Seeker","phone":"9000089842"}');
 insert into public.seller_contacts(auth_user_id,full_name) values(owner_id,'QA Old Owner') returning id into owner_contact;
 insert into public.properties(id,seller_user_id,seller_contact_id,slug,title,category,property_type,locality,status)
 values(property,owner_id,owner_contact,'qa-backfill-'||property,'QA Old Property','residential','Apartment','Dhanori','draft');
 insert into public.concierge_contacts(account_id,owner_contact_id,full_name,phone,contact_via)
 values(owner_id,owner_contact,'QA Old Owner','+919000089841','website') returning id into c_owner;
 insert into public.concierge_contacts(account_id,full_name,phone,contact_via)
 values(seeker_id,'QA Old Seeker','+919000089842','website') returning id into c_seeker;
 insert into public.concierge_contacts(full_name,phone,contact_via)
 values('QA Old Guest','+919000089843','website') returning id into c_guest;
 insert into public.concierge_service_requests(contact_id,source,location,property_id,request_key,token_hash)
 values(c_owner,'website','Dhanori',property,gen_random_uuid(),public.concierge_token_hash(repeat('a',64))) returning id into record_id;
 insert into qa_service_backfill values(record_id,'owner');
 insert into public.concierge_service_requests(contact_id,source,location,request_key,token_hash)
 values(c_owner,'website','Dhanori',gen_random_uuid(),public.concierge_token_hash(repeat('b',64))) returning id into record_id;
 insert into qa_service_backfill values(record_id,'legacy');
 insert into public.concierge_service_requests(contact_id,source,location,request_key,token_hash)
 values(c_seeker,'website','Dhanori',gen_random_uuid(),public.concierge_token_hash(repeat('c',64))) returning id into record_id;
 insert into qa_service_backfill values(record_id,'seeker');
 insert into public.concierge_service_requests(contact_id,source,location,request_key,token_hash)
 values(c_guest,'website','Dhanori',gen_random_uuid(),public.concierge_token_hash(repeat('d',64))) returning id into record_id;
 insert into qa_service_backfill values(record_id,'guest');
end $backfill_before$;
