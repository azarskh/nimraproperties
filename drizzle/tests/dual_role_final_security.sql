-- Run only after feature-on test in an isolated rollback transaction.
do $dual_security$
#variable_conflict use_variable
declare uid uuid:=gen_random_uuid(); peer uuid:=gen_random_uuid(); admin_id uuid:=gen_random_uuid();
 owner_contact uuid; person uuid; owner_req uuid; seeker_req uuid; legacy_req uuid; own_prop uuid:=gen_random_uuid(); peer_prop uuid:=gen_random_uuid();
 owner_token text:=repeat('a',64); seeker_token text:=repeat('b',64); legacy_token text:=repeat('c',64);
 old_session uuid:=gen_random_uuid(); fresh_session uuid:=gen_random_uuid(); booking uuid; stop_version uuid; ap_version uuid; owner_slot tstzrange;
 denied boolean; r jsonb; f jsonb:='{"name":"QA Shared Identity","phone":"9000089831","source":"website","contact_via":"website","consent":true,"location":"Dhanori","items":[{"code":"cleaning","notes":"Clean unit before handover"}]}';
begin
 insert into auth.users(id,email,raw_user_meta_data) values
 (uid,uid||'@example.invalid','{"full_name":"QA Shared Owner","phone":"9000089831"}'),
 (peer,peer||'@example.invalid','{"account_kind":"buyer","full_name":"QA Other Seeker","phone":"9000089832"}'),
 (admin_id,admin_id||'@example.invalid','{"full_name":"QA Admin","phone":"9000089833"}');
 insert into public.user_roles(user_id,role) values(admin_id,'admin');
 insert into auth.sessions(id,user_id,created_at,updated_at) values(old_session,uid,clock_timestamp()-interval '1 day',clock_timestamp());
 perform set_config('request.jwt.claim.sub',uid::text,true);perform set_config('request.jwt.claims',jsonb_build_object('sub',uid,'session_id',old_session)::text,true);
 set local role authenticated;perform public.activate_customer_profile('seeker','QA Shared Seeker','9000089831');reset role;
 insert into public.seller_contacts(auth_user_id,full_name) values(uid,'QA Shared Owner') returning id into owner_contact;
 insert into public.properties(id,seller_user_id,seller_contact_id,slug,title,category,property_type,locality,status)
 values(own_prop,uid,owner_contact,'qa-role-owned-'||own_prop,'QA Owned','residential','Apartment','Dhanori','draft');
 perform set_config('request.jwt.claim.sub',uid::text,true);set local role authenticated;
 owner_req:=(public.submit_concierge_services_with_terms_for_role('owner',f||jsonb_build_object('property_id',own_prop),gen_random_uuid(),owner_token,'2027-01-03-v3',true,false)->>'id')::uuid;
 seeker_req:=(public.submit_concierge_services_with_terms_for_role('seeker',f,gen_random_uuid(),seeker_token,'2027-01-03-v3',true,false)->>'id')::uuid;
 reset role;
 select id into strict person from public.concierge_contacts c where c.account_id=uid;
 update public.concierge_contacts c set owner_contact_id=owner_contact where c.id=person;
 insert into public.concierge_service_requests(contact_id,source,location,request_key,token_hash,requester_role)
 values(person,'website','QA Ambiguous legacy guest',gen_random_uuid(),public.concierge_token_hash(legacy_token),'legacy') returning id into legacy_req;
 if (select requester_role from public.concierge_service_requests where id=owner_req)<>'owner'
 or (select requester_role from public.concierge_service_requests where id=seeker_req)<>'seeker'
 or not exists(select 1 from public.nimra_terms_acceptances a where a.record_id=owner_req and a.actor_id=uid and a.actor_role='owner')
 or not exists(select 1 from public.nimra_terms_acceptances a where a.record_id=seeker_req and a.actor_id=uid and a.actor_role='seeker') then raise exception 'Service requester role or terms actor is wrong';end if;
 -- Legacy Owner access response is explicit even though the same UID is also Seeker.
 owner_slot:=tstzrange(now()+interval '12 days',now()+interval '12 days 30 minutes');
 insert into public.appointments(kind,buyer,seller,property_id,status,slot) values('visit',peer,uid,own_prop,'proposed',owner_slot) returning id into booking;
 insert into public.managed_visit_requests(appointment_id,buyer_id,request_key,property_ids,quoted_fee_paise,quote_status,free_guided_visit)
 values(booking,peer,gen_random_uuid(),array[own_prop],0,'priced',true);
 insert into public.managed_visit_stops(appointment_id,property_id,position,listing_title,locality,quoted_fee_paise,access_slot)
 values(booking,own_prop,1,'QA Owned','Dhanori',0,owner_slot) returning access_version into stop_version;
 perform set_config('request.jwt.claim.sub',peer::text,true);perform set_config('request.jwt.claims','{}',true);set local role authenticated;
 denied:=false;begin perform public.respond_to_managed_visit_stop(booking,1::smallint,stop_version,true);exception when others then denied:=true;end;if not denied then raise exception 'Seeker could confirm Owner stop';end if;
 reset role;perform set_config('request.jwt.claim.sub',uid::text,true);perform set_config('request.jwt.claims',jsonb_build_object('sub',uid,'session_id',old_session)::text,true);set local role authenticated;
 perform public.respond_to_managed_visit_stop(booking,1::smallint,stop_version,true);
 if jsonb_array_length(public.managed_visit_itinerary_for_role('owner',booking))<>1 or jsonb_array_length(public.managed_visit_itinerary_for_role('seeker',booking))<>0 then raise exception 'Role-specific itinerary exposure';end if;
 reset role;
 if not exists(select 1 from public.appointment_events e where e.appointment_id=booking and e.actor_id=uid and e.actor_role='seller' and e.action='tour_stop_confirmed') then raise exception 'Owner response actor role was wrong';end if;
 select version into strict ap_version from public.appointments where id=booking;
 perform set_config('request.jwt.claim.sub',peer::text,true);perform set_config('request.jwt.claims','{}',true);set local role authenticated;
 perform public.calendar_action_for_role('seeker',jsonb_build_object('id',booking,'version',ap_version,'action','cancel','reason','Personal reasons'));
 reset role;
 if not exists(select 1 from public.appointment_events e where e.appointment_id=booking and e.actor_id=peer and e.actor_role='buyer' and e.action='cancel') then raise exception 'Seeker cancellation actor role wrong';end if;
 -- Owner suspension must prevent old Owner and ambiguous legacy capability access,
 -- but leave explicitly Seeker-created service and shared sign-in available.
 perform set_config('request.jwt.claim.sub',admin_id::text,true);perform set_config('request.jwt.claims','{}',true);set local role authenticated;
 perform public.admin_set_owner_active(owner_contact,false); reset role;
 perform set_config('request.jwt.claim.sub',uid::text,true);perform set_config('request.jwt.claims',jsonb_build_object('sub',uid,'session_id',old_session)::text,true);set local role authenticated;
 if public.open_concierge_service(owner_req,owner_token) is not null or public.open_concierge_service(legacy_req,legacy_token) is not null
 or public.open_concierge_service(seeker_req,seeker_token) is null then raise exception 'Owner suspension broke guest/Seeker isolation';end if;
 reset role;perform set_config('request.jwt.claim.sub','',true);perform set_config('request.jwt.claims','{}',true);set local role anon;
 if public.open_concierge_service(owner_req,owner_token) is not null or public.open_concierge_service(legacy_req,legacy_token) is not null
 or public.open_concierge_service(seeker_req,seeker_token) is null then raise exception 'Old private tokens crossed role boundary';end if;
 reset role;perform set_config('request.jwt.claim.sub',admin_id::text,true);set local role authenticated;
 perform public.admin_set_owner_active(owner_contact,true);reset role;
 perform set_config('request.jwt.claim.sub',uid::text,true);perform set_config('request.jwt.claims',jsonb_build_object('sub',uid,'session_id',old_session)::text,true);set local role authenticated;
 if (public.customer_access()->>'owner')::boolean or not (public.customer_access()->>'seeker')::boolean
 or public.open_concierge_service(owner_req,owner_token) is not null or public.open_concierge_service(legacy_req,legacy_token) is not null then raise exception 'Old session or revoked token regained Owner access';end if;
 reset role;insert into auth.sessions(id,user_id,created_at,updated_at) values(fresh_session,uid,clock_timestamp()+interval '1 second',clock_timestamp());
 perform set_config('request.jwt.claim.sub',uid::text,true);perform set_config('request.jwt.claims',jsonb_build_object('sub',uid,'session_id',fresh_session)::text,true);set local role authenticated;
 if not (public.customer_access()->>'owner')::boolean or not (public.customer_access()->>'seeker')::boolean then raise exception 'Fresh session failed to restore Owner role';end if;
 if public.open_concierge_service(owner_req,null) is null or public.open_concierge_service(seeker_req,null) is null then raise exception 'Authenticated own role service not restored';end if;
 reset role;
 update auth.users set banned_until=clock_timestamp()+interval '1 hour' where id=uid;
 perform set_config('request.jwt.claim.sub',uid::text,true);perform set_config('request.jwt.claims',jsonb_build_object('sub',uid,'session_id',fresh_session)::text,true);set local role authenticated;
 if not (public.customer_access()->>'locked')::boolean or public.nimra_account_access_allowed() then raise exception 'Global auth ban bypassed by dual account';end if;
 reset role;perform set_config('request.jwt.claims','{}',true);
end $dual_security$;
