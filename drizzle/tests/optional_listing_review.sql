-- Run after 0120 within a rollback-only transaction.
do $optional_review$
declare admin uuid; owner_id uuid:=gen_random_uuid(); contact uuid:=gen_random_uuid(); app uuid:=gen_random_uuid(); first_property uuid:=gen_random_uuid(); assisted_property uuid:=gen_random_uuid(); corrected_property uuid:=gen_random_uuid(); review uuid; failed boolean;
begin
 select user_id into strict admin from public.user_roles where role='admin' limit 1;
 perform set_config('request.jwt.claim.sub',admin::text,true);
 insert into auth.users(id,email,raw_user_meta_data) values(owner_id,owner_id||'@example.invalid','{"full_name":"Synthetic Optional Review Owner"}');
 insert into public.seller_profiles(user_id,email,full_name,phone) values(owner_id,owner_id||'@example.invalid','Synthetic Owner','+12025550123') on conflict(user_id) do nothing;
 insert into public.seller_contacts(id,full_name,phone,auth_user_id) values(contact,'Synthetic Optional Review Owner','+12025550123',owner_id);
 insert into public.seller_applications(id,title,category,purpose,property_type,city,locality,owner_name,owner_phone,owner_user_id,seller_contact_id,expected_price,status)
 values(app,'Synthetic Owner submission','residential','sell','Apartment','Pune','QA','Synthetic Owner','+12025550123',owner_id,contact,10000,'ready_to_publish');
 perform set_config('request.jwt.claim.sub',owner_id::text,true);
 perform public.record_nimra_terms('property_application',app,'property_listing_submit','2027-01-03-v3',true,false,'website');
 perform set_config('request.jwt.claim.sub',admin::text,true);
 if public.admin_listing_application_origins(array[app])->>app::text<>'owner_submitted' then raise exception 'Self submission provenance not detected';end if;
 insert into public.properties(id,slug,title,category,purpose,property_type,city,locality,price,seller_contact_id,seller_user_id,application_id,status,photos)
 values(first_property,'optional-review-'||first_property,'Synthetic Owner submission','residential','sell','Apartment','Pune','QA',10000,contact,owner_id,app,'draft','{}');
 if public.admin_listing_publication_workflow(first_property)->>'terms_ready'<>'true' then raise exception 'Submitted Owner consent not recognized';end if;
 update public.properties set status='published' where id=first_property;
 if exists(select 1 from public.concierge_listing_reviews where property_id=first_property) then raise exception 'Unnecessary review created';end if;
 insert into public.properties(id,slug,title,category,purpose,property_type,city,locality,price,seller_contact_id,seller_user_id,status,photos)
 values(assisted_property,'optional-review-'||assisted_property,'Synthetic assisted draft','residential','sell','Apartment','Pune','QA',10000,contact,owner_id,'draft','{}'),
 (corrected_property,'optional-review-'||corrected_property,'Synthetic corrections draft','residential','sell','Apartment','Pune','QA',10000,contact,owner_id,'draft','{}');
 perform public.prepare_concierge_listing_review(assisted_property,'Synthetic confirmed owner authority');
 failed:=false;begin update public.properties set status='published' where id=assisted_property;exception when others then failed:=sqlerrm like 'Obtain approval of the current Nimra Terms%';end;
 if not failed then raise exception 'Missing terms consent published';end if;
 perform public.admin_attest_property_terms(assisted_property,'2027-01-03-v3',true,'phone');
 update public.properties set status='published' where id=assisted_property;
 if not exists(select 1 from public.concierge_listing_reviews where property_id=assisted_property and status='awaiting_owner') then raise exception 'Waiting review falsified';end if;
 review:=(public.prepare_concierge_listing_review(corrected_property,'Synthetic confirmed owner authority')->>'id')::uuid;
 perform public.admin_attest_property_terms(corrected_property,'2027-01-03-v3',true,'phone');
 update public.concierge_listing_reviews set status='changes_requested',corrections='Correct the synthetic asking price',responded_at=clock_timestamp() where id=review;
 failed:=false;begin update public.properties set status='published' where id=corrected_property;exception when others then failed:=sqlerrm like 'Review the Owner correction%';end;
 if not failed then raise exception 'Unresolved corrections published';end if;
 update public.properties set price=11000 where id=corrected_property;
 perform public.admin_refresh_concierge_listing_review(corrected_property);
 update public.properties set status='published' where id=corrected_property;
 if not exists(select 1 from public.concierge_listing_reviews where id=review and status='awaiting_owner') then raise exception 'Resolved correction falsely recorded as accepted';end if;
 perform set_config('request.jwt.claim.sub',owner_id::text,true);
 if public.admin_listing_publication_workflow(first_property) is not null or public.admin_listing_application_origins(array[app])<>'{}'::jsonb then raise exception 'Admin provenance leaked';end if;
end $optional_review$;
