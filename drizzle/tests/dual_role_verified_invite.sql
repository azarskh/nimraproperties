do $dual_invite$
#variable_conflict use_variable
declare uid uuid:=gen_random_uuid(); admin_id uuid:=gen_random_uuid(); contact uuid; other_contact uuid; invited jsonb; wrong boolean; owner_email text; owner_notice uuid; seeker_notice uuid;
begin
 owner_email:=uid||'@example.invalid';
 insert into auth.users(id,email,raw_user_meta_data) values
 (uid,owner_email,'{"account_kind":"buyer","full_name":"QA Existing Seeker","phone":"9000089821"}'),
 (admin_id,admin_id||'@example.invalid','{"full_name":"QA Staff","phone":"9000089822"}');
 insert into public.user_roles(user_id,role) values(admin_id,'admin');
 insert into public.seller_contacts(full_name,email,phone) values('QA Verified Owner',owner_email,'9000089821') returning id into contact;
 perform set_config('request.jwt.claim.sub',uid::text,true);set local role authenticated;
 wrong:=false;begin perform public.activate_customer_profile('owner','QA Owner','9000089821');exception when insufficient_privilege then wrong:=true;end;if not wrong then raise exception 'Existing owner contact activation bypassed verified invite';end if;
 reset role;perform set_config('request.jwt.claim.sub',admin_id::text,true);set local role authenticated;
 invited:=public.admin_prepare_owner_account_invite(contact,true);
 reset role;perform set_config('request.jwt.claim.sub',uid::text,true);set local role authenticated;
 wrong:=false;begin perform public.claim_owner_account_invite((invited->>'id')::uuid,repeat('9',64));exception when others then wrong:=true;end;if not wrong then raise exception 'Wrong invite token accepted';end if;
 perform public.claim_owner_account_invite((invited->>'id')::uuid,invited->>'token');
 if not (public.customer_access()->>'owner')::boolean or not (public.customer_access()->>'seeker')::boolean then raise exception 'Verified invite did not activate both roles';end if;
 reset role;
 if not exists(select 1 from public.seller_contacts c where c.id=contact and c.auth_user_id=uid) or (select full_name from public.buyer_profiles where user_id=uid)<>'QA Existing Seeker' then raise exception 'Verified owner claim detached existing Seeker';end if;
 insert into public.customer_notifications(recipient_id,event_key,entity_type,entity_id,title) values(uid,'qa-owner-'||uid,'listing',gen_random_uuid(),'QA Owner notice') returning id into owner_notice;
 insert into public.customer_notifications(recipient_id,event_key,entity_type,entity_id,title) values(uid,'qa-seeker-'||uid,'seeker_visit',gen_random_uuid(),'QA Seeker notice') returning id into seeker_notice;
 perform set_config('request.jwt.claim.sub',uid::text,true);set local role authenticated;
 if not exists(select from public.customer_notifications_for_role('owner') x where x.id=owner_notice)
 or exists(select from public.customer_notifications_for_role('owner') x where x.id=seeker_notice)
 or not exists(select from public.customer_notifications_for_role('seeker') x where x.id=seeker_notice)
 or exists(select from public.customer_notifications_for_role('seeker') x where x.id=owner_notice) then raise exception 'Notification roles mixed';end if;
 perform public.mark_customer_notifications_for_role('owner',null,true);
 if (select read_at from public.customer_notifications where id=owner_notice) is null
 or (select read_at from public.customer_notifications where id=seeker_notice) is not null then raise exception 'Read-all crossed role boundaries';end if;
 reset role;perform set_config('request.jwt.claim.sub',admin_id::text,true);set local role authenticated;
 perform public.admin_set_owner_active(contact,false);
 reset role;perform set_config('request.jwt.claim.sub',uid::text,true);set local role authenticated;
 if exists(select from public.customer_notifications where id=owner_notice) or not exists(select from public.customer_notifications where id=seeker_notice) then raise exception 'Suspended role notification RLS leaked or blocked seeker notices';end if;
 reset role;
end $dual_invite$;
