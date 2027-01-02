-- Synthetic rollback verification after 0102: consent is action-specific, current, explicit and immutable.
do $terms_test$
declare admin uuid; owner uuid:=gen_random_uuid(); contact uuid:=gen_random_uuid(); pid uuid:=gen_random_uuid(); req uuid; receipt jsonb; app uuid; visit uuid; day date:=((now() at time zone 'Asia/Kolkata')::date+4); data jsonb;
begin
 select user_id into strict admin from public.user_roles where role='admin' limit 1;
 perform set_config('request.jwt.claim.sub',admin::text,true);
 if public.admin_nimra_terms('visit',gen_random_uuid())<>'[]'::jsonb then raise exception 'Historic missing consent invented';end if;
 begin perform public.require_nimra_terms('2027-01-02-v2',false,true);raise exception 'NOT_REJECTED';exception when others then if sqlerrm='NOT_REJECTED' then raise;end if;end;
 begin perform public.require_nimra_terms('old',true,true);raise exception 'NOT_REJECTED';exception when others then if sqlerrm='NOT_REJECTED' then raise;end if;end;
 begin perform public.require_nimra_terms('2027-01-02-v2',true,false);raise exception 'NOT_REJECTED';exception when others then if sqlerrm='NOT_REJECTED' then raise;end if;end;
 insert into public.seller_contacts(id,full_name,email) values(contact,'Terms QA Owner','terms-'||contact||'@example.invalid');
 insert into public.properties(id,slug,title,category,purpose,property_type,city,locality,price,seller_contact_id,status,photos) values(pid,'terms-qa-'||pid,'Terms QA Property','residential','sell','Apartment','Pune','Test',10000,contact,'draft','{}');
 update public.properties set status='published' where id=pid;
 update public.visit_operations_settings set minimum_notice_minutes=0, opens_at='10:00',closes_at='19:00',working_days='{1,2,3,4,5,6,7}',advance_days=14 where id=1;
 insert into public.concierge_contacts(full_name,phone,contact_via) values('Terms QA Seeker','+19999999101','phone') returning id into contact;
 insert into public.concierge_requirements(contact_id,source,criteria,request_key,guest_secret_hash) values(contact,'phone','{"purpose":"sell"}',gen_random_uuid(),public.concierge_token_hash(repeat('a',64))) returning id into req;
 data:=jsonb_build_array(jsonb_build_object('property_id',pid,'date',day,'time','11:00'));
 begin perform public.submit_concierge_visit_slots_with_terms(req,null,null,null,data,gen_random_uuid(),true,'2027-01-02-v2',false,true);raise exception 'NOT_REJECTED';exception when others then if sqlerrm='NOT_REJECTED' then raise;end if;end;
 receipt:=public.submit_concierge_visit_slots_with_terms(req,null,null,null,data,gen_random_uuid(),true,'2027-01-02-v2',true,true);
 visit:=(receipt->0->>'id')::uuid;
 if not exists(select 1 from jsonb_array_elements(public.admin_nimra_terms('visit',visit)) e where e->>'actor_id'=admin::text and e->>'actor_role'='admin_attestation' and e->>'source'='phone' and e->>'version'='2027-01-02-v2' and e->>'document_sha256' is not null) then raise exception 'Assisted audit wrong';end if;
 perform set_config('request.jwt.claim.sub','',true);
 if public.admin_nimra_terms('visit',visit)<>'[]'::jsonb then raise exception 'Acceptance data leaked';end if;
 if has_table_privilege('anon','public.nimra_terms_acceptances','INSERT') or has_table_privilege('authenticated','public.nimra_terms_acceptances','UPDATE') or has_table_privilege('authenticated','public.nimra_terms_acceptances','SELECT') or has_function_privilege('anon','public.record_nimra_terms(text,uuid,text,text,boolean,boolean,text)','EXECUTE') or has_function_privilege('authenticated','public.request_guided_visit_slots(jsonb,uuid,text)','EXECUTE') then raise exception 'Consent bypass granted';end if;
 begin perform public.require_nimra_terms('2027-01-02-v2',true,true);raise exception 'NOT_REJECTED';exception when others then if sqlerrm='NOT_REJECTED' then raise;end if;end;
end $terms_test$;
