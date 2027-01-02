-- Synthetic feature-on rehearsal. Run only inside the same isolated rollback transaction.
create or replace function public.dual_customer_profiles_enabled() returns boolean
language sql immutable security definer set search_path='' as $$select true$$;
do $dual_role$
#variable_conflict use_variable
declare uid uuid:=gen_random_uuid(); seeker2 uuid:=gen_random_uuid(); admin_id uuid:=gen_random_uuid(); contact uuid; foreign_contact uuid; prop uuid:=gen_random_uuid(); other_prop uuid:=gen_random_uuid(); request_id uuid; visit_id uuid; owner_appointment uuid; result jsonb; caught boolean;
  form jsonb:='{"name":"QA Dual","phone":"9000089811","source":"website","contact_via":"website","consent":true,"location":"Dhanori","items":[{"code":"cleaning","notes":"Clean unit before handover"}]}';
begin
 insert into auth.users(id,email,raw_user_meta_data) values
  (uid,uid||'@example.invalid','{"full_name":"QA Dual Owner","phone":"9000089811"}'),
  (seeker2,seeker2||'@example.invalid','{"account_kind":"buyer","full_name":"QA Dual Seeker","phone":"9000089812"}'),
  (admin_id,admin_id||'@example.invalid','{"full_name":"QA Admin","phone":"9000089813"}');
 insert into public.user_roles(user_id,role) values(admin_id,'admin');
 perform set_config('request.jwt.claim.sub',uid::text,true);set local role authenticated;
 result:=public.activate_customer_profile('seeker','QA Separate Seeker','9000089811');
 if result is distinct from '{"owner":true,"seeker":true,"admin":false,"locked":false,"dual_enabled":true}'::jsonb then raise exception 'Owner -> Seeker activation did not preserve role';end if;
 if public.activate_customer_profile('seeker','Overwrite','9999999999') is distinct from result then raise exception 'Activation not idempotent';end if;
 reset role;
 if (select full_name from public.buyer_profiles where user_id=uid)<>'QA Separate Seeker' or (select full_name from public.seller_profiles where user_id=uid)<>'QA Dual Owner' then raise exception 'Profile data overwritten/mixed';end if;
 perform set_config('request.jwt.claim.sub',seeker2::text,true);set local role authenticated;
 result:=public.activate_customer_profile('owner','QA Separate Owner','9000089812');
 if result is distinct from '{"owner":true,"seeker":true,"admin":false,"locked":false,"dual_enabled":true}'::jsonb then raise exception 'Seeker -> Owner activation failed';end if;
 reset role;
 insert into public.seller_contacts(auth_user_id,full_name) values(uid,'QA Dual Owner') returning id into contact;
 insert into public.seller_contacts(auth_user_id,full_name) values(seeker2,'QA Other Owner') returning id into foreign_contact;
 insert into public.properties(id,seller_user_id,seller_contact_id,slug,title,category,property_type,locality,status) values
 (prop,uid,contact,'qa-dual-own-'||prop,'QA Own','residential','Apartment','Dhanori','draft'),
 (other_prop,seeker2,foreign_contact,'qa-dual-other-'||other_prop,'QA Other','residential','Apartment','Dhanori','draft');
 insert into public.appointments(kind,seller,property_id,preferences) values('assistance',uid,prop,'QA role') returning id into owner_appointment;
 insert into public.appointments(kind,buyer,seller,property_id,preferences) values('visit',uid,seeker2,other_prop,'QA role') returning id into visit_id;
 perform set_config('request.jwt.claim.sub',uid::text,true);set local role authenticated;
 if not exists(select 1 from jsonb_array_elements(public.my_listings()) j where j->>'id'=prop::text) or exists(select 1 from jsonb_array_elements(public.my_listings()) j where j->>'id'=other_prop::text) then raise exception 'Dual-owner property scope failed';end if;
 if not exists(select 1 from public.seller_profiles p where p.user_id=uid) or not exists(select 1 from public.buyer_profiles p where p.user_id=uid) or exists(select 1 from public.seller_profiles p where p.user_id=seeker2) or exists(select 1 from public.buyer_profiles p where p.user_id=seeker2) then raise exception 'Dual profile RLS scope failed';end if;
 if not exists(select 1 from jsonb_array_elements(public.calendar_items_for_role('owner')) j where j->>'id'=owner_appointment::text)
 or exists(select 1 from jsonb_array_elements(public.calendar_items_for_role('owner')) j where j->>'id'=visit_id::text)
 or not exists(select 1 from jsonb_array_elements(public.calendar_items_for_role('seeker')) j where j->>'id'=visit_id::text)
 or exists(select 1 from jsonb_array_elements(public.calendar_items_for_role('seeker')) j where j->>'id'=owner_appointment::text) then raise exception 'Role-specific calendar scope failed';end if;
 result:=public.submit_concierge_services_with_terms_for_role('owner',form||jsonb_build_object('property_id',prop),gen_random_uuid(),repeat('c',64),'2027-01-03-v3',true,false);
 request_id:=(result->>'id')::uuid;
 if public.open_concierge_service(request_id,null) is null then raise exception 'Owner service request inaccessible';end if;
 reset role;
 if not exists(select 1 from public.owner_service_requests s where s.concierge_request_id=request_id and s.owner_id=uid and s.property_id=prop) then raise exception 'Owner service request role lost';end if;
 caught:=false;begin insert into public.appointments(kind,seller,buyer,property_id) values('visit',uid,uid,prop);exception when check_violation then caught:=true;end;
 if not caught then raise exception 'Self-property visit not blocked';end if;
 perform set_config('request.jwt.claim.sub',admin_id::text,true);set local role authenticated;
 perform public.admin_set_owner_active(contact,false);
 reset role;
 if exists(select 1 from auth.users u where u.id=uid and u.banned_until>now()) then raise exception 'Owner deactivation banned shared identity';end if;
 perform set_config('request.jwt.claim.sub',uid::text,true);set local role authenticated;
 result:=public.customer_access();
 if result is distinct from '{"owner":false,"seeker":true,"admin":false,"locked":false,"dual_enabled":true}'::jsonb then raise exception 'Owner suspension affected seeker';end if;
 if jsonb_array_length(public.my_listings())<>0 or exists(select 1 from public.seller_profiles p where p.user_id=uid) or not exists(select 1 from public.buyer_profiles p where p.user_id=uid) or public.open_concierge_service(request_id,null) is not null then raise exception 'Suspended Owner data access retained or Seeker disappeared';end if;
 caught:=false;begin perform public.calendar_items_for_role('owner');exception when insufficient_privilege then caught:=true;end;if not caught then raise exception 'Suspended Owner calendar accepted';end if;
 if not exists(select 1 from jsonb_array_elements(public.calendar_items_for_role('seeker')) j where j->>'id'=visit_id::text) then raise exception 'Seeker calendar lost';end if;
 reset role;perform set_config('request.jwt.claim.sub',admin_id::text,true);set local role authenticated;
 caught:=false;begin perform public.admin_delete_owner_record(contact,'DELETE');exception when others then caught:=true;end;if not caught then raise exception 'Shared identity deletion allowed';end if;
 perform public.admin_set_owner_active(contact,true);
 reset role;perform set_config('request.jwt.claim.sub',uid::text,true);set local role authenticated;
 if (public.customer_access()->>'owner')::boolean then raise exception 'Stale session regained Owner role';end if;
 if not (public.customer_access()->>'seeker')::boolean then raise exception 'Seeker inaccessible after Owner reactivation';end if;
 reset role;
end $dual_role$;
-- The feature toggle above is deliberately sandbox-only and rolled back.
