-- Run only in isolated transaction rollback after 0113.
do $customer_membership$
declare own uuid:=gen_random_uuid(); seek uuid:=gen_random_uuid(); staff uuid:=gen_random_uuid();
  access jsonb; caught boolean; before_name text;
begin
  insert into auth.users(id,email,raw_user_meta_data) values
    (own,own||'@example.invalid','{"full_name":"QA Owner","phone":"9000089818"}'),
    (seek,seek||'@example.invalid','{"account_kind":"buyer","full_name":"QA Seeker","phone":"9000089819"}'),
    (staff,staff||'@example.invalid','{"full_name":"QA Staff","phone":"9000089820"}');
  insert into public.user_roles(user_id,role) values(staff,'staff');
  select full_name into strict before_name from public.seller_profiles where user_id=own;
  perform set_config('request.jwt.claim.sub',own::text,true); set local role authenticated;
  access:=public.customer_access();
  if access is distinct from '{"owner":true,"seeker":false,"admin":false,"locked":false,"dual_enabled":false}'::jsonb
    or public.customer_kind()<>'seller' then raise exception 'Legacy owner membership changed';end if;
  if public.activate_customer_profile('owner','Do not overwrite','9999999999') is distinct from access then
    raise exception 'Existing member should be idempotent';end if;
  caught:=false;begin perform public.activate_customer_profile('seeker','QA Owner','9000089818');exception when feature_not_supported then caught:=true;end;
  if not caught then raise exception 'Incomplete dual-role system was enabled';end if;
  reset role;
  if exists(select from public.buyer_profiles where user_id=own)
    or (select full_name from public.seller_profiles where user_id=own) is distinct from before_name then
    raise exception 'Owner profile mutated by activation attempt';end if;
  perform set_config('request.jwt.claim.sub',seek::text,true);set local role authenticated;
  access:=public.customer_access();
  if access is distinct from '{"owner":false,"seeker":true,"admin":false,"locked":false,"dual_enabled":false}'::jsonb
    or public.customer_kind()<>'buyer' then raise exception 'Legacy seeker membership changed';end if;
  caught:=false;begin perform public.activate_customer_profile('owner','QA Seeker','9000089819');exception when feature_not_supported then caught:=true;end;
  if not caught then raise exception 'Incomplete dual-role system was enabled for seeker';end if;
  caught:=false;begin perform public.activate_customer_profile('admin','QA Seeker','9000089819');exception when invalid_parameter_value then caught:=true;end;
  if not caught then raise exception 'Invalid role accepted';end if;
  reset role;
  if exists(select from public.seller_profiles where user_id=seek) then raise exception 'Seeker acquired owner profile';end if;
  update public.buyer_profiles set must_change_password=true where user_id=seek;
  perform set_config('request.jwt.claim.sub',seek::text,true);set local role authenticated;
  if public.customer_access() is distinct from '{"owner":false,"seeker":false,"admin":false,"locked":true,"dual_enabled":false}'::jsonb then raise exception 'Locked profile gained access';end if;
  caught:=false;begin perform public.activate_customer_profile('seeker','QA Seeker','9000089819');exception when insufficient_privilege then caught:=true;end;
  if not caught then raise exception 'Locked profile activation accepted';end if;
  reset role;
  perform set_config('request.jwt.claim.sub',staff::text,true);set local role authenticated;
  if public.customer_access() is distinct from '{"owner":false,"seeker":false,"admin":true,"locked":false,"dual_enabled":false}'::jsonb then raise exception 'Staff identity is not isolated';end if;
  caught:=false;begin perform public.activate_customer_profile('owner','QA Staff','9000089820');exception when insufficient_privilege then caught:=true;end;
  if not caught then raise exception 'Staff activation accepted';end if;
  reset role;
  perform set_config('request.jwt.claim.sub','',true);set local role anon;
  caught:=false;begin perform public.activate_customer_profile('owner','Guest','9000089821');exception when insufficient_privilege then caught:=true;end;
  if not caught then raise exception 'Anonymous activation accepted';end if;
  reset role;
  if has_function_privilege('authenticated','public.has_active_customer_role(text)','execute')
    or has_function_privilege('anon','public.customer_access()','execute')
    or has_function_privilege('anon','public.activate_customer_profile(text,text,text)','execute') then
    raise exception 'Membership helper or activation granted too broadly';end if;
end $customer_membership$;
