-- Run in isolated DB with synthetic acceptance after 0107; no live records.
do $email_ack$
declare admin uuid; acceptance uuid; reply uuid; failed boolean;
begin
 select user_id into strict admin from public.user_roles where role='admin' limit 1;
 perform set_config('request.jwt.claim.sub',admin::text,true);
 insert into public.nimra_terms_acceptances(record_kind,record_id,action,version,accepted_at,actor_id,actor_role,source,assisted)
 values ('visit',gen_random_uuid(),'guided_visit_request','2027-01-02-v2',clock_timestamp()-interval '1 day',admin,'admin_attestation','phone',true) returning id into acceptance;
 failed:=false; begin perform public.admin_record_nimra_email_acknowledgement(acceptance,clock_timestamp(),'Visit confirmed','QA email',false); exception when others then failed:=true;end;if not failed then raise exception 'Unchecked email reply recorded';end if;
 reply:=public.admin_record_nimra_email_acknowledgement(acceptance,clock_timestamp(),'Visit confirmed','QA email',true);
 if not exists(select 1 from jsonb_array_elements(public.admin_nimra_email_acknowledgements(array[acceptance])) e where e->>'id'=reply::text and e->>'recorded_by'=admin::text) then raise exception 'Reply audit missing';end if;
 failed:=false; begin perform public.admin_record_nimra_email_acknowledgement(acceptance,clock_timestamp(),'Visit confirmed','QA email',true); exception when others then failed:=true;end;if not failed then raise exception 'Duplicate email reply recorded';end if;
 perform set_config('request.jwt.claim.sub','',true);
 if public.admin_nimra_email_acknowledgements(array[acceptance])<>'[]'::jsonb then raise exception 'Private email audit leaked';end if;
 failed:=false; begin perform public.admin_record_nimra_email_acknowledgement(acceptance,clock_timestamp(),'Visit confirmed','QA second',true);exception when others then failed:=true;end;if not failed then raise exception 'Unauthorized receipt recording';end if;
end $email_ack$;
