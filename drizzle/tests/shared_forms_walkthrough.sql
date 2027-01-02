-- Run after 0097, 0098 and 0100 in the enclosing rollback rehearsal.
do $shared_forms$
declare admin_id uuid:=gen_random_uuid(); owner_id uuid:=gen_random_uuid(); stranger uuid:=gen_random_uuid();
  invite jsonb; blank_id uuid; blank_token text; req uuid; ref text; private_contact uuid;
  private_invite jsonb; report jsonb; p uuid; c uuid; review_id uuid; path text; next_rev integer;
begin
  insert into auth.users(id,email,raw_user_meta_data) values
    (admin_id,admin_id||'@example.invalid','{"full_name":"QA Admin"}'),
    (owner_id,owner_id||'@example.invalid','{"full_name":"QA Owner"}'),
    (stranger,stranger||'@example.invalid','{"full_name":"QA Other Owner"}');
  insert into public.user_roles(user_id,role) values(admin_id,'admin');
  perform set_config('request.jwt.claim.sub',admin_id::text,true);
  invite:=public.admin_prepare_blank_form('blank_seeker','QA Recipient','9000098701');
  blank_id:=(invite->>'id')::uuid; blank_token:=invite->>'token';
  perform public.admin_mark_shared_form('blank_seeker',blank_id,'sent');
  report:=public.admin_shared_forms();
  if not exists(select 1 from jsonb_array_elements(report) e where e->>'id'=blank_id::text and e->>'status'='sent')
    or report::text like '%'||blank_token||'%' then raise exception 'Blank invitation status or secret leakage';end if;
  perform public.record_blank_form_open('blank_seeker',blank_id,blank_token);
  if exists(select 1 from public.shared_form_events e where e.form_id=blank_id and e.opened_at is not null)
    then raise exception 'Admin preview counted as customer open';end if;
  perform set_config('request.jwt.claim.sub','',true);
  set local role anon;
  perform public.record_blank_form_open('blank_seeker',blank_id,repeat('e',64));
  reset role;
  if exists(select 1 from public.shared_form_events e where e.form_id=blank_id and e.opened_at is not null)
    then raise exception 'Wrong blank token counted';end if;
  set local role anon;
  perform public.record_blank_form_open('blank_seeker',blank_id,blank_token);
  ref:=public.submit_concierge_requirement(
    '{"name":"QA Recipient","phone":"9000098701","contact_via":"website","consent":true,"criteria":{"purpose":"sell","localities":["Dhanori"]}}',
    gen_random_uuid(),repeat('c',64))->>'reference';
  reset role;
  perform set_config('request.jwt.claim.sub',admin_id::text,true);
  perform public.admin_bind_blank_form_response(blank_id,ref);
  if not exists(select 1 from jsonb_array_elements(public.admin_shared_forms()) e where e->>'id'=blank_id::text
    and e->>'status'='submitted' and e->>'opened_at' is not null and e->>'reference'=ref)
    then raise exception 'Real response/open not visible in Admin history';end if;

  insert into public.concierge_contacts(full_name,phone,contact_via,verified_at,verified_by)
    values('QA Private Recipient','+919000098702','whatsapp',now(),admin_id) returning id into private_contact;
  private_invite:=public.prepare_concierge_intake(private_contact,'whatsapp');
  perform public.admin_mark_shared_form('seeker_intake',(private_invite->>'id')::uuid,'sent');
  perform set_config('request.jwt.claim.sub','',true);
  set local role anon;
  perform public.record_shared_form_open('seeker_intake',(private_invite->>'id')::uuid,private_invite->>'token');
  reset role;
  perform set_config('request.jwt.claim.sub',admin_id::text,true);
  if not exists(select 1 from jsonb_array_elements(public.admin_shared_forms()) e
    where e->>'id'=private_invite->>'id' and e->>'status'='opened') then raise exception 'Private intake open was not tracked';end if;
  if has_function_privilege('anon','public.admin_shared_forms()','EXECUTE')
    or has_table_privilege('authenticated','public.blank_form_invites','SELECT')
    or has_table_privilege('anon','public.shared_form_events','SELECT')
    then raise exception 'Private tracking tables leaked';end if;

  insert into public.seller_contacts(auth_user_id,full_name) values(owner_id,'QA Owner') returning id into c;
  insert into public.properties(seller_user_id,seller_contact_id,slug,title,category,property_type,locality,price,status)
    values(owner_id,c,'rollback-qa-'||gen_random_uuid(),'QA walkthrough property','residential','Apartment','Dhanori',100000,'draft') returning id into p;
  review_id:=(public.prepare_concierge_listing_review(p,'QA verified owner authority')->>'id')::uuid;
  path:=owner_id||'/'||gen_random_uuid()||'.mp4';
  insert into storage.objects(bucket_id,name) values('property-walkthroughs',path);
  perform set_config('request.jwt.claim.sub',stranger::text,true);
  set local role authenticated;
  if public.can_attach_concierge_review_walkthrough(review_id,1) then raise exception 'Stranger could upload to Owner review';end if;
  reset role;
  perform set_config('request.jwt.claim.sub',owner_id::text,true);
  set local role authenticated;
  if not public.can_attach_concierge_review_walkthrough(review_id,1) then raise exception 'Linked Owner cannot attach video';end if;
  reset role;
  next_rev:=public.register_verified_review_walkthrough(review_id,owner_id,path,68000,10000,1);
  if next_rev<>2 or not exists(select 1 from public.property_walkthroughs w where w.property_id=p and w.object_path=path and w.status='pending')
    or (select media_hash from public.concierge_listing_reviews l where l.id=review_id)<>public.concierge_review_media_hash(p)
    then raise exception 'Video revision or moderation failed';end if;
  set local role authenticated;
  if public.can_attach_concierge_review_walkthrough(review_id,1) then raise exception 'Stale video review revision accepted';end if;
  reset role;
end
$shared_forms$;
