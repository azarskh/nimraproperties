-- Run only in an isolated synthetic database inside a rollback transaction after 0111.
do $test$
declare buyer uuid:=gen_random_uuid(); req uuid; unrelated uuid; contact uuid; linked uuid;
 token text:=repeat('c',64); buyer_email text:='visit-account-'||buyer||'@example.invalid';
begin
 if has_function_privilege('anon','public.submit_concierge_visit_slots_with_terms(uuid,uuid,text,text,jsonb,uuid,boolean,text,boolean,boolean)','execute')
 or has_function_privilege('authenticated','public.link_guided_visit_seeker(uuid,uuid,text,text)','execute')
 or has_function_privilege('authenticated','public.request_managed_visit(uuid[],date,time,uuid,text)','execute')
 then raise exception 'Legacy or guest booking privilege remains';end if;
 insert into auth.users(id,email,raw_user_meta_data) values(buyer,buyer_email,
 jsonb_build_object('account_kind','buyer','full_name','Synthetic Visit Seeker','phone','+919999990219'));
 insert into public.concierge_contacts(full_name,phone,email,contact_via)
 values('Synthetic Guest','+919999990219',buyer_email,'website') returning id into contact;
 insert into public.concierge_requirements(contact_id,source,criteria,request_key,guest_secret_hash)
 values(contact,'website','{"purpose":"sell"}',gen_random_uuid(),public.concierge_token_hash(token)) returning id into req;
 insert into public.concierge_requirements(contact_id,source,criteria,request_key,guest_secret_hash)
 values(contact,'website','{"purpose":"sell"}',gen_random_uuid(),public.concierge_token_hash(repeat('d',64))) returning id into unrelated;
 perform set_config('request.jwt.claim.sub','',true);
 begin perform public.link_guided_visit_seeker(req,null,null,token);raise exception 'NOT_REJECTED';exception when others then if sqlerrm='NOT_REJECTED' then raise;end if;end;
 perform set_config('request.jwt.claim.sub',buyer::text,true);
 begin perform public.link_guided_visit_seeker(req,null,null,repeat('e',64));raise exception 'NOT_REJECTED';exception when others then if sqlerrm='NOT_REJECTED' then raise;end if;end;
 perform public.link_guided_visit_seeker(req,null,null,token);
 select contact_id into linked from public.concierge_requirements where id=req;
 if linked=contact or not exists(select 1 from public.concierge_contacts where id=linked and account_id=buyer)
 or not exists(select 1 from public.concierge_requirements where id=req and linked_from_contact_id=contact)
 or not exists(select 1 from public.concierge_requirements where id=unrelated and contact_id=contact and linked_from_contact_id is null)
 then raise exception 'Exact requirement linkage failed';end if;
 begin perform public.link_guided_visit_seeker(unrelated,null,null,token);raise exception 'NOT_REJECTED';exception when others then if sqlerrm='NOT_REJECTED' then raise;end if;end;
 -- General Contact remains writable. New property interests fail before any appointment is created.
 insert into public.enquiries(kind,name,phone,email,message) values('enquiry','Synthetic Contact','+919999990219',buyer_email,'General contact QA');
 begin insert into public.enquiries(kind,name,phone,email,message) values('interest','Synthetic Contact','+919999990219',buyer_email,'Retired interest');raise exception 'NOT_REJECTED';exception when others then if sqlerrm='NOT_REJECTED' then raise;end if;end;
end $test$;
