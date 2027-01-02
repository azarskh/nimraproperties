-- Run after 0101 within an explicit rollback-only test transaction.
do $automatic_receipts$
declare admin_id uuid:=gen_random_uuid(); owner_id uuid:=gen_random_uuid(); stranger uuid:=gen_random_uuid();
 seeker_invite jsonb; service_invite jsonb; owner_invite jsonb; second_invite jsonb; wrong_phone jsonb;
 seeker uuid; service uuid; application uuid; seeker_secret text:=repeat('a',64); service_secret text:=repeat('b',64);
begin
  insert into auth.users(id,email,raw_user_meta_data) values
    (admin_id,admin_id||'@example.invalid','{"full_name":"QA Admin"}'),
    (owner_id,owner_id||'@example.invalid','{"full_name":"QA Owner"}'),
    (stranger,stranger||'@example.invalid','{"full_name":"QA Stranger"}');
  insert into public.user_roles(user_id,role) values(admin_id,'admin');
  perform set_config('request.jwt.claim.sub',admin_id::text,true);
  seeker_invite:=public.admin_prepare_blank_form('blank_seeker','QA Seeker','9000098811');
  second_invite:=public.admin_prepare_blank_form('blank_seeker','QA Duplicate','9000098811');
  wrong_phone:=public.admin_prepare_blank_form('blank_seeker','QA Wrong Phone','9000098812');
  service_invite:=public.admin_prepare_blank_form('blank_service','QA Service','9000098811');
  owner_invite:=public.admin_prepare_blank_form('blank_owner','QA Owner','9000098811');
  perform set_config('request.jwt.claim.sub','',true);
  set local role anon;
  seeker:=(public.submit_concierge_requirement('{"name":"QA Seeker","phone":"9000098811","contact_via":"website","consent":true,"criteria":{"purpose":"rent","localities":["Dhanori"]}}',gen_random_uuid(),seeker_secret)->>'id')::uuid;
  if public.bind_blank_form_submission((seeker_invite->>'id')::uuid,repeat('e',64),seeker,seeker_secret)
    or public.bind_blank_form_submission((seeker_invite->>'id')::uuid,seeker_invite->>'token',seeker,repeat('e',64))
    or public.bind_blank_form_submission((wrong_phone->>'id')::uuid,wrong_phone->>'token',seeker,seeker_secret)
  then raise exception 'Wrong invitation, receipt proof or phone was accepted';end if;
  if not public.bind_blank_form_submission((seeker_invite->>'id')::uuid,seeker_invite->>'token',seeker,seeker_secret)
    or not public.bind_blank_form_submission((seeker_invite->>'id')::uuid,seeker_invite->>'token',seeker,seeker_secret)
    or public.bind_blank_form_submission((second_invite->>'id')::uuid,second_invite->>'token',seeker,seeker_secret)
  then raise exception 'Valid seeker receipt or one-link idempotency failed';end if;
  service:=(public.submit_concierge_services('{"name":"QA Service","phone":"9000098811","contact_via":"website","source":"website","consent":true,"location":"Dhanori","items":[{"code":"photography","notes":"Photograph main rooms"}]}',gen_random_uuid(),service_secret)->>'id')::uuid;
  if public.bind_blank_form_submission((service_invite->>'id')::uuid,service_invite->>'token',seeker,seeker_secret)
    or not public.bind_blank_form_submission((service_invite->>'id')::uuid,service_invite->>'token',service,service_secret)
  then raise exception 'Service receipt validation failed';end if;
  reset role;
  perform set_config('request.jwt.claim.sub',owner_id::text,true);
  set local role authenticated;
  perform public.accept_owner_listing_terms(a->>'version') from public.owner_listing_terms() a where a is not null;
  application:=public.submit_seller_application('{"title":"QA automatic application","owner_name":"QA Owner","owner_phone":"9000098811","category":"residential","purpose":"sell","property_type":"Apartment","locality":"Dhanori","photo_paths":[],"details":{"media_plan":"nimra_photoshoot"}}');
  reset role;
  perform set_config('request.jwt.claim.sub',stranger::text,true);
  set local role authenticated;
  if public.bind_blank_form_submission((owner_invite->>'id')::uuid,owner_invite->>'token',application)
    then raise exception 'Another Owner bound application';end if;
  reset role;
  perform set_config('request.jwt.claim.sub',owner_id::text,true);
  set local role authenticated;
  if not public.bind_blank_form_submission((owner_invite->>'id')::uuid,owner_invite->>'token',application)
    then raise exception 'Valid Owner application was not linked';end if;
  reset role;
  perform set_config('request.jwt.claim.sub',admin_id::text,true);
  if (select count(*) from jsonb_array_elements(public.admin_shared_forms()) r
      where r->>'record_id' in (seeker::text,service::text,application::text) and r->>'status'='submitted')<>3
    then raise exception 'Three actual submissions not visible in Admin shared form history';end if;
  if has_function_privilege('anon','public.bind_blank_form_receipt_internal(uuid,text,uuid,text,text,boolean)','execute')
    then raise exception 'Internal binding routine accessible';end if;
end
$automatic_receipts$;
