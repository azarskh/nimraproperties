-- Run only with 0119 and 0120 in a synthetic rollback.
do $dual_listing$
#variable_conflict use_variable
declare uid uuid:=gen_random_uuid(); other_owner uuid:=gen_random_uuid(); admin_id uuid:=gen_random_uuid(); app uuid; owner_contact uuid; other_contact uuid;
 owned uuid:=gen_random_uuid(); other_property uuid:=gen_random_uuid(); assisted uuid:=gen_random_uuid(); result jsonb; visit uuid; visit_date date; visit_time text;
begin
 insert into auth.users(id,email,raw_user_meta_data) values
 (uid,uid||'@example.invalid','{"full_name":"QA Dual Listing Owner","phone":"9000089846"}'),
 (other_owner,other_owner||'@example.invalid','{"full_name":"QA Other Owner","phone":"9000089847"}'),
 (admin_id,admin_id||'@example.invalid','{"full_name":"QA Listing Admin","phone":"9000089848"}');
 insert into public.user_roles(user_id,role) values(admin_id,'admin');
 perform set_config('request.jwt.claim.sub',uid::text,true);perform set_config('request.jwt.claims','{}',true);set local role authenticated;
 perform public.activate_customer_profile('seeker','QA Dual Listing Seeker','9000089846');
 app:=public.submit_seller_application_with_terms('{"title":"Synthetic dual owner application","owner_name":"QA Dual Listing Owner","owner_phone":"9000089846","category":"residential","purpose":"sell","property_type":"Apartment","locality":"Dhanori","city":"Pune","expected_price":10000,"details":{},"photo_paths":[]}'::jsonb||jsonb_build_object('photo_paths',jsonb_build_array(uid::text||'/qa.jpg')),'2027-01-03-v3',true);
 reset role;
 select a.seller_contact_id into strict owner_contact from public.seller_applications a where a.id=app and a.owner_user_id=uid;
 if not exists(select 1 from public.nimra_terms_acceptances a where a.record_id=app and a.actor_id=uid and a.actor_role='owner' and a.subject_owner_user_id=uid) then raise exception 'Dual Owner self-listing consent not attributed to Owner';end if;
 perform set_config('request.jwt.claim.sub',admin_id::text,true);
 if public.admin_listing_application_origins(array[app])->>app::text<>'owner_submitted' then raise exception 'Dual Owner provenance not detected';end if;
 update public.seller_applications set status='ready_to_publish' where id=app;
 insert into public.properties(id,slug,title,category,purpose,property_type,city,locality,price,seller_contact_id,seller_user_id,application_id,status,photos)
 values(owned,'qa-dual-publish-'||owned,'Synthetic dual owner application','residential','sell','Apartment','Pune','Dhanori',10000,owner_contact,uid,app,'draft','{}');
 update public.properties set status='published' where id=owned;
 if exists(select from public.concierge_listing_reviews where property_id=owned) then raise exception 'Dual self submission incorrectly required private review';end if;
 insert into public.properties(id,slug,title,category,purpose,property_type,city,locality,price,seller_contact_id,seller_user_id,status,photos)
 values(assisted,'qa-dual-assisted-'||assisted,'Synthetic dual owner assisted','residential','sell','Apartment','Pune','Dhanori',10000,owner_contact,uid,'draft','{}');
 perform public.admin_attest_property_terms(assisted,'2027-01-03-v3',true,'phone');
 update public.properties set status='published' where id=assisted;
 if not exists(select 1 from public.nimra_terms_acceptances a where a.record_id=assisted and a.actor_id=admin_id and a.actor_role='admin_attestation' and a.subject_owner_user_id=uid) then raise exception 'Dual Owner assisted consent not attributed correctly';end if;
 insert into public.seller_contacts(auth_user_id,full_name) values(other_owner,'QA Other Owner') returning id into other_contact;
 insert into public.properties(id,slug,title,category,purpose,property_type,city,locality,price,seller_contact_id,seller_user_id,status,photos)
 values(other_property,'qa-dual-other-'||other_property,'Synthetic other owner listing','residential','sell','Apartment','Pune','Dhanori',10000,other_contact,other_owner,'draft','{}');
 perform public.admin_attest_property_terms(other_property,'2027-01-03-v3',true,'phone');update public.properties set status='published' where id=other_property;
 select d::date,s->>'time' into strict visit_date,visit_time from generate_series((now() at time zone 'Asia/Kolkata')::date+2,(now() at time zone 'Asia/Kolkata')::date+14,interval '1 day') d cross join lateral jsonb_array_elements(public.guided_visit_slots(other_property,d::date,null)) s limit 1;
 perform set_config('request.jwt.claim.sub',uid::text,true);set local role authenticated;
 result:=public.request_guided_visit_slots_with_terms(jsonb_build_array(jsonb_build_object('property_id',other_property,'date',visit_date,'time',visit_time)),gen_random_uuid(),'Synthetic dual role visit','2027-01-03-v3',true);
 visit:=(result->0->>'id')::uuid;reset role;
 if not exists(select 1 from public.nimra_terms_acceptances a where a.record_id=visit and a.actor_id=uid and a.actor_role='seeker')
 or not exists(select from public.appointments a where a.id=visit and a.buyer=uid and a.seller=other_owner) then raise exception 'Dual Seeker real guided booking consent misattributed';end if;
end $dual_listing$;
