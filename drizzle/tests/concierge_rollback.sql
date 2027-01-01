-- Uses the synthetic principals created by the local migration harness.
do $concierge$
declare
  staff uuid:='00000000-0000-4000-8000-000000000001';
  seeker uuid:='00000000-0000-4000-8000-000000000002';
  other_secret text:=repeat('e',64);
  guest_secret text:=repeat('c',64);
  request_key uuid:=gen_random_uuid();
  visit_key uuid:=gen_random_uuid();
  requirement uuid;
  another uuid;
  props uuid[];
  contact uuid;
  draft jsonb;
  share jsonb;
  collection uuid;
  token text;
  booking uuid;
  added_property uuid;
  feedback_token text;
  v uuid;
  report jsonb;
  d date:=(now() at time zone 'Asia/Kolkata')::date+11;
begin
  draft:='{"name":"Synthetic Seeker","phone":"9000098701","contact_via":"website","consent":true,"criteria":{"purpose":"sell","localities":["Dhanori"],"max_price":8000000}}';
  perform set_config('request.jwt.claim.sub','',true);
  set local role anon;
  requirement:=(public.submit_concierge_requirement(draft,request_key,guest_secret)->>'id')::uuid;
  if (public.submit_concierge_requirement(draft,request_key,guest_secret)->>'id')::uuid is distinct from requirement
    or public.concierge_requirement_status(requirement,other_secret) is not null
    or public.concierge_requirement_status(requirement,guest_secret) is null
    or has_table_privilege('anon','public.concierge_contacts','SELECT')
  then raise exception 'Guest retry or isolation failed';end if;
  begin
    perform public.submit_concierge_requirement(draft||'{"source":"phone"}',gen_random_uuid(),other_secret);
    raise exception 'Untrusted caller recorded a phone request';
  exception when raise_exception then
    if sqlerrm<>'Check your contact information and permission to follow up' then raise;end if;
  end;
  reset role;

  perform set_config('request.jwt.claim.sub',staff::text,true);
  another:=(public.submit_concierge_requirement(draft||'{"source":"phone"}',gen_random_uuid(),other_secret)->>'id')::uuid;
  if (select count(distinct contact_id) from public.concierge_requirements where id in (another,requirement))<>2
  then raise exception 'People sharing a phone were silently merged';end if;
  select r.contact_id into contact from public.concierge_requirements r where r.id=requirement;
  select array_agg(p.id order by p.slug) into props from public.properties p where p.slug in ('rollback-qa-free-near','rollback-qa-free-far','rollback-qa-free-unknown');
  if cardinality(props)<>3 or jsonb_array_length(public.admin_concierge_matches(requirement))<3
  then raise exception 'Eligible matches were not returned';end if;
  share:=public.admin_publish_concierge_collection(requirement,props);
  collection:=(share->>'id')::uuid; token:=share->>'token';
  perform public.admin_manage_concierge_collection(collection,'revoke');
  if public.open_concierge_collection(collection,token) is not null then raise exception 'Revoked link opened';end if;
  share:=public.admin_publish_concierge_collection(requirement,props);
  collection:=(share->>'id')::uuid; token:=share->>'token';
  update public.concierge_collections set expires_at=now()-interval '1 second' where id=collection;
  if public.open_concierge_collection(collection,token) is not null then raise exception 'Expired link opened';end if;
  share:=public.admin_publish_concierge_collection(requirement,props);
  collection:=(share->>'id')::uuid; token:=share->>'token';

  perform set_config('request.jwt.claim.sub','',true);
  set local role anon;
  report:=public.open_concierge_collection(collection,token);
  if jsonb_array_length(report->'properties')<>3 or report ? 'phone' or report ? 'email'
    or public.open_concierge_collection(collection,other_secret) is not null
  then raise exception 'Collection capability leaked data or returned wrong listings';end if;
  begin
    perform public.submit_concierge_visit(another,collection,token,guest_secret,props,d,'11:00',visit_key,true);
    raise exception 'A collection selected a different requirement';
  exception when raise_exception then
    if sqlerrm<>'Open your current requirement or collection before requesting a visit' then raise;end if;
  end;
  booking:=public.submit_concierge_visit(requirement,collection,token,null,props,d,'11:00',visit_key,true);
  if booking is null or public.submit_concierge_visit(requirement,collection,token,null,props,d,'11:00',visit_key,true) is distinct from booking
  then raise exception 'Guest booking was missing or duplicated';end if;
  reset role;

  if not exists(select 1 from public.managed_visit_requests r where r.appointment_id=booking and r.free_guided_visit
    and r.quoted_fee_paise=0 and r.buyer_id is null and r.concierge_requirement_id=requirement)
  then raise exception 'Guest selection did not create the existing free tour';end if;
  perform set_config('request.jwt.claim.sub',staff::text,true);
  perform public.approve_managed_visit_group(booking,'Synthetic concierge route');
  select version into v from public.appointments a where a.id=booking;
  perform public.calendar_action(jsonb_build_object('action','propose','id',booking,'version',v,'start',d+time '11:00','minutes',150));
  perform public.respond_to_managed_visit_stop(booking,position,access_version,true)
    from public.managed_visit_stops where appointment_id=booking;
  select version into v from public.appointments a where a.id=booking;
  begin
    perform public.calendar_action(jsonb_build_object('action','buyer','id',booking,'version',v));
    raise exception 'Unverified contact confirmed';
  exception when raise_exception then
    if sqlerrm<>'Verify the guest contact on the requirement before confirming the time' then raise;end if;
  end;
  perform public.admin_verify_concierge_contact(contact,'Confirmed synthetic contact by phone');
  perform set_config('request.jwt.claim.sub','',true);
  set local role anon;
  if public.concierge_appointment_view(booking,other_secret) is not null
    or public.concierge_appointment_view(booking,token)->>'ready'<>'true'
  then raise exception 'Guest proposal capability was not enforced';end if;
  perform public.respond_concierge_appointment(booking,v,'confirm',token,null);
  reset role;
  perform set_config('request.jwt.claim.sub',staff::text,true);
  perform public.calendar_action(jsonb_build_object('action','schedule','id',booking,'version',a.version))
    from public.appointments a where a.id=booking;

  if (now() at time zone 'Asia/Kolkata')::time < time '22:30' then
    select id into strict added_property from public.properties where slug='rollback-qa-tour-1';
    update public.visit_operations_settings set closes_at='23:59:59' where id=1;
    update public.appointments set slot=tstzrange(now()-interval '5 minutes',now()+interval '1 minute') where id=booking;
    select version into v from public.appointments where id=booking;
    perform public.add_concierge_stop(booking,v,added_property,(now() at time zone 'Asia/Kolkata')+interval '32 minutes',
      'Synthetic additional stop','Seeker explicitly agreed','Owner confirmed by phone');
    if (select count(*) from public.managed_visit_stops where appointment_id=booking)<>4 then
      raise exception 'Authorized extra stop did not extend the same appointment';
    end if;
  end if;
  begin
    perform public.calendar_action(jsonb_build_object('action','completed','id',booking,'version',a.version))
      from public.appointments a where a.id=booking;
    raise exception 'Appointment completed without explicit stop outcomes';
  exception when raise_exception then
    if sqlerrm<>'Record the outcome of every stop before completing the visit' then raise;end if;
  end;
  -- Synthetic clock positioning for on-site tests. The reservation guards stay installed.
  update public.managed_visit_stops set access_slot=tstzrange(now()-interval '4 hours',now()-interval '3 hours')
    where appointment_id=booking;
  update public.appointments set slot=tstzrange(now()-interval '4 hours',now()-interval '1 hour') where id=booking;
  perform public.admin_record_concierge_stop(booking,props[1],'visited','Synthetic notes');
  perform public.admin_record_concierge_stop(booking,props[2],'owner_unavailable');
  perform public.admin_record_concierge_stop(booking,props[3],'skipped');
  if added_property is not null then perform public.admin_record_concierge_stop(booking,added_property,'skipped');end if;
  perform public.calendar_action(jsonb_build_object('action','completed','id',booking,'version',a.version))
    from public.appointments a where a.id=booking;
  feedback_token:=public.issue_concierge_feedback_link(booking);
  perform set_config('request.jwt.claim.sub','',true);
  set local role anon;
  report:=public.concierge_feedback_stops(booking,feedback_token);
  if jsonb_array_length(report)<>1 or report->0->>'property_id'<>props[1]::text
    or public.concierge_feedback_stops(booking,other_secret)<>'[]'::jsonb
  then raise exception 'Feedback was not scoped to completed visited stops';end if;
  perform public.save_concierge_feedback((report->0->>'id')::uuid,'interested','Synthetic feedback',token);
  perform public.save_concierge_feedback((report->0->>'id')::uuid,'interested','Synthetic feedback',token);
  reset role;
  if (select count(*) from public.concierge_visit_feedback f where f.requirement_id=requirement)<>1
  then raise exception 'Feedback did not upsert';end if;

  perform set_config('request.jwt.claim.sub',seeker::text,true);
  set local role authenticated;
  if jsonb_array_length(public.my_concierge_requirements())<>0 or public.concierge_requirement_status(requirement) is not null
  then raise exception 'Unlinked Seeker saw another contact’s requests';end if;
  reset role;
end
$concierge$;

do $additional$
declare
  staff uuid:='00000000-0000-4000-8000-000000000001';
  seeker uuid:='00000000-0000-4000-8000-000000000002';
  known_phone constant text:='9000098912';
  guest_secret text:=repeat('a',64);
  service_secret text:=repeat('b',64);
  form jsonb;
  rental_requirement uuid;
  rental_property uuid;
  listing_draft uuid;
  contact uuid;
  deal uuid;
  settlement uuid;
  listing_review jsonb;
  service uuid;
  line uuid;
  quote uuid;
  receipt uuid;
  proof text;
  expires timestamptz:= now()-interval '2 minutes';
begin
  perform set_config('request.jwt.claim.sub',staff::text,true);
  select seller_contact_id into contact from public.properties where slug='rollback-qa-free-near';
  insert into public.properties(seller_contact_id,slug,title,property_type,locality,purpose,status,price)
    values(contact,'rollback-qa-concierge-rent','Synthetic rental','Apartment','Dhanori','rent','published',15000) returning id into rental_property;
  form:=jsonb_build_object('name','Synthetic renter','phone',known_phone,'contact_via','website','source','phone','consent',true,'criteria','{"purpose":"rent"}'::jsonb);
  rental_requirement:=(public.submit_concierge_requirement(form,gen_random_uuid(),guest_secret)->>'id')::uuid;
  perform public.admin_verify_concierge_contact((select r.contact_id from public.concierge_requirements r
    where id=rental_requirement),'Synthetic identity check by staff');
  deal:=public.prepare_concierge_deal(rental_requirement,rental_property,1500000,'qa-agreement-v1','Synthetic agreement covers a successful rental.');
  begin
    perform public.resolve_concierge_deal(deal,'closed',now(),'Synthetic successful rental');
    raise exception 'Deal closed without agreement';
  exception when raise_exception then
    if sqlerrm<>'Record both acceptances before closing a successful deal' then raise;end if;
  end;
  perform public.record_concierge_deal_agreement(deal,'seeker','QA seeker acknowledgement',expires);
  perform public.record_concierge_deal_agreement(deal,'owner','QA owner acknowledgement',expires);
  settlement:=public.resolve_concierge_deal(deal,'closed',now(),'Synthetic successful rental');
  if settlement is distinct from public.resolve_concierge_deal(deal,'closed',now(),'Retry the same settlement')
    or not exists(select 1 from public.brokerage_settlements s where s.id=settlement
      and s.seeker_fee_paise=1500000 and s.owner_fee_paise=0 and s.adjustment_paise=0 and s.seeker_id is null)
    or exists(select 1 from public.concierge_visit_selections x where x.requirement_id=rental_requirement)
  then raise exception 'Independent rental settlement or fee policy failed';end if;

  insert into public.properties(seller_contact_id,slug,title,property_type,locality,status,price)
    values(contact,'rollback-qa-concierge-draft','Synthetic listing draft','Apartment','Dhanori','draft',5000000)
    returning id into listing_draft;
  listing_review:=public.prepare_concierge_listing_review(listing_draft,'Synthetic Owner authority verified');
  begin
    update public.properties set status='published' where id=listing_draft;
    raise exception 'Draft published before Owner approval';
  exception when raise_exception then
    if sqlerrm<>'Obtain approval for the current draft and set an asking price before publishing' then raise;end if;
  end;
  perform set_config('request.jwt.claim.sub','',true);
  set local role anon;
  if public.open_concierge_listing_review((listing_review->>'id')::uuid,guest_secret) is not null
    or public.open_concierge_listing_review((listing_review->>'id')::uuid,listing_review->>'token') is null
  then raise exception 'Owner review capability was not isolated';end if;
  if has_function_privilege('anon','public.attach_concierge_review_photo(uuid,text,text)','EXECUTE')
  then raise exception 'Guest can execute the media commit directly';end if;
  reset role;
  update storage.buckets set public=true where id='property-photos';
  if public.can_attach_concierge_review_photo((listing_review->>'id')::uuid,listing_review->>'token')
  then raise exception 'Draft upload allowed while its bucket was public';end if;
  update storage.buckets set public=false where id='property-photos';
  proof:='concierge-review/'||(listing_review->>'id')||'/'||gen_random_uuid()||'.png';
  insert into storage.objects(bucket_id,name) values('property-photos',proof);
  set local role service_role;
  if public.can_attach_concierge_review_photo((listing_review->>'id')::uuid,guest_secret)
    or not public.can_attach_concierge_review_photo((listing_review->>'id')::uuid,listing_review->>'token')
  then raise exception 'Owner media did not require the correct active capability';end if;
  if public.attach_concierge_review_photo((listing_review->>'id')::uuid,listing_review->>'token',proof)<>1
  then raise exception 'Owner media did not attach';end if;
  reset role;
  if public.listing_photo_live(proof) then raise exception 'Draft media became public';end if;
  set local role anon;
  perform public.respond_concierge_listing_review((listing_review->>'id')::uuid,listing_review->>'token','approved');
  reset role;
  if public.can_attach_concierge_review_photo((listing_review->>'id')::uuid,listing_review->>'token')
  then raise exception 'Owner can modify a consented draft';end if;
  set local role anon;
  reset role;
  perform set_config('request.jwt.claim.sub',staff::text,true);
  update public.properties set status='published' where id=listing_draft;

  form:=jsonb_build_object('name','Synthetic Owner','phone',known_phone,'contact_via','website','source','website','consent',true,
    'location','Synthetic apartment in Pune','items',
    '[{"code":"photography","notes":"Photograph main rooms"},{"code":"painting","notes":"Repaint two walls"}]'::jsonb);
  perform set_config('request.jwt.claim.sub','',true);
  set local role anon;
  service:=(public.submit_concierge_services(form,gen_random_uuid(),service_secret)->>'id')::uuid;
  if jsonb_array_length(public.open_concierge_service(service,service_secret)->'lines')<>2
    or public.open_concierge_service(service,guest_secret) is not null
  then raise exception 'Multi-service request or private scope failed';end if;
  reset role;
  perform set_config('request.jwt.claim.sub',staff::text,true);
  select id into strict line from public.owner_service_requests where concierge_request_id=service and service_code='photography';
  perform public.admin_offer_concierge_service(line,'Synthetic photography service scope',10000);
  select id into strict quote from public.concierge_service_quotes where line_id=line;
  perform public.admin_verify_concierge_contact((select r.contact_id from public.concierge_service_requests r where id=service),
    'Confirmed synthetic Owner contact');
  perform set_config('request.jwt.claim.sub','',true);
  set local role anon;
  perform public.respond_concierge_service(quote,service_secret,'accepted');
  reset role;
  perform set_config('request.jwt.claim.sub',staff::text,true);
  begin
    perform public.admin_offer_concierge_service(line,'Unauthorized change to the accepted scope',30000);
    raise exception 'Accepted service charge was changed';
  exception when raise_exception then
    if sqlerrm<>'An accepted service quote cannot be changed' then raise;end if;
  end;

  if public.concierge_service_payment(quote)->>'state' is distinct from 'disabled'
  then raise exception 'Real payment checkout was enabled by default';end if;
  update public.visit_operations_settings set concierge_service_checkout_enabled=true where id=1;
  proof:='service/'||quote||'/'||gen_random_uuid()||'.png';
  insert into storage.objects(bucket_id,name) values('visit-payment-evidence',proof);
  perform set_config('request.jwt.claim.sub',seeker::text,true);
  set local role authenticated;
  if public.can_access_concierge_proof(proof,'upload') or public.concierge_service_payment(quote) is not null
  then raise exception 'Unrelated account obtained service payment data';end if;
  reset role;
  perform set_config('request.jwt.claim.sub',staff::text,true);
  receipt:=public.submit_concierge_service_proof(quote,'QA0073REFERENCE01',proof);
  if receipt is distinct from public.submit_concierge_service_proof(quote,'QA0073REFERENCE01',proof)
    or public.concierge_service_payment(quote)->>'state' is distinct from 'pending'
  then raise exception 'Proof submission not idempotent or marked verified too early';end if;
  begin
    perform public.review_concierge_service_receipt(receipt,true,9900,'QA0073REFERENCE01','Synthetic wrong amount');
    raise exception 'Review accepted wrong amount';
  exception when raise_exception then
    if sqlerrm<>'Match the expected amount, reference and uploaded proof' then raise;end if;
  end;
  perform public.review_concierge_service_receipt(receipt,true,10000,'QA0073REFERENCE01','Verified synthetic receipt');
  if public.concierge_service_payment(quote)->>'state' is distinct from 'verified'
    or not exists(select 1 from public.payments where reference_no='QA0073REFERENCE01' and status='verified')
  then raise exception 'Verified proof did not create an existing ledger receipt';end if;
  perform public.calendar_action(jsonb_build_object('action','propose','id',line,'version',a.version,
    'start',(now() at time zone 'Asia/Kolkata')::date+13+time '11:00','minutes',30))
    from public.appointments a where a.id=line;
  update public.visit_operations_settings set concierge_service_checkout_enabled=false where id=1;

  perform set_config('request.jwt.claim.sub',seeker::text,true);
  set local role authenticated;
  perform public.property_activity(rental_property,'view','00000000-0000-4000-8000-000000006900');
  perform public.property_activity(rental_property,'view','00000000-0000-4000-8000-000000006900');
  if public.property_activity(rental_property)?'signed_in_viewers' then raise exception 'Customer saw private insight';end if;
  reset role;
  perform set_config('request.jwt.claim.sub',staff::text,true);
  if public.property_activity(rental_property)->>'views'<>'1'
    or public.property_activity(rental_property)->>'signed_in_viewers'<>'1'
    or public.property_activity(rental_property)->>'successful_deals'<>'1'
  then raise exception 'Property insight did not deduplicate and isolate activity';end if;
end
$additional$;

do $intake$
declare
  staff uuid:='00000000-0000-4000-8000-000000000001';
  form jsonb:='{"name":"Synthetic WhatsApp Contact","phone":"9000098720","contact_via":"whatsapp","source":"phone","consent":true,"criteria":{"purpose":"sell"}}';
  contact uuid;
  new_requirement uuid;
  share jsonb;
  link uuid;
  token text;
  key uuid:=gen_random_uuid();
  secret text:=repeat('4',64);
begin
  perform set_config('request.jwt.claim.sub',staff::text,true);
  new_requirement:=(public.submit_concierge_requirement(form,gen_random_uuid(),repeat('5',64))->>'id')::uuid;
  select r.contact_id into strict contact from public.concierge_requirements r where r.id=new_requirement;
  perform public.admin_verify_concierge_contact(contact,'Verified synthetic contact and WhatsApp number');
  share:=public.prepare_concierge_intake(contact,'whatsapp');
  link:=(share->>'id')::uuid;token:=share->>'token';
  perform set_config('request.jwt.claim.sub','',true);
  set local role anon;
  if not public.concierge_intake_link_available(link,token)
    or public.concierge_intake_link_available(link,repeat('6',64))
  then raise exception 'Intake invitation capability validation failed';end if;
  new_requirement:=(public.submit_concierge_linked_intake(link,token,'{"purpose":"rent"}',key,secret,true)->>'id')::uuid;
  if new_requirement is distinct from
    (public.submit_concierge_linked_intake(link,token,'{"purpose":"rent"}',key,secret,true)->>'id')::uuid
    or public.concierge_intake_link_available(link,token) or public.concierge_requirement_status(new_requirement,secret) is null
  then raise exception 'Invitation was duplicated or lost access';end if;
  reset role;
  if not exists(select 1 from public.concierge_requirements r where r.id=new_requirement and r.source='whatsapp' and r.contact_id=contact)
  then raise exception 'WhatsApp source was not attributed to the verified contact';end if;
end
$intake$;

do $deal_ack$
declare
  staff uuid:='00000000-0000-4000-8000-000000000001';
  seeker uuid:='00000000-0000-4000-8000-000000000002';
  owner_account uuid:='00000000-0000-4000-8000-000000000003';
  owner_contact uuid;
  property uuid;
  requirement uuid;
  deal uuid;
  terms jsonb;
begin
  perform set_config('request.jwt.claim.sub',staff::text,true);
  select id into owner_contact from public.seller_contacts where auth_user_id=owner_account;
  if owner_contact is null then
    insert into public.seller_contacts(auth_user_id,full_name) values(owner_account,'Synthetic Owner') returning id into owner_contact;
  end if;
  insert into public.properties(seller_contact_id,seller_user_id,slug,title,property_type,locality,purpose,status,price)
    values(owner_contact,owner_account,'rollback-qa-ack-0075','Synthetic resale','Apartment','Dhanori','sell','published',6000000) returning id into property;
  perform set_config('request.jwt.claim.sub',seeker::text,true);
  set local role authenticated;
  requirement:=(public.submit_concierge_requirement(
    '{"name":"Signed-in Seeker","phone":"9000099803","contact_via":"website","consent":true,"criteria":{"purpose":"sell"}}',
    gen_random_uuid(),repeat('3',64))->>'id')::uuid;
  reset role;
  perform set_config('request.jwt.claim.sub',staff::text,true);
  deal:=public.prepare_concierge_deal(requirement,property,600000000,'qa-resale-v2','Synthetic versioned resale terms, payable only on a successful transaction.');
  if (select count(*) from public.customer_notifications where entity_id=deal and entity_type='concierge_deal')<>2
  then raise exception 'Both verified account notifications were not created';end if;
  perform set_config('request.jwt.claim.sub',seeker::text,true);
  set local role authenticated;
  terms:=public.concierge_deal_terms(deal);
  if terms->>'role'<>'seeker' or terms->>'fee'<>'6000000' then raise exception 'Incorrect Seeker resale terms';end if;
  begin
    perform public.accept_concierge_deal_terms(deal,'old-version',true);
    raise exception 'Stale deal agreement accepted';
  exception when raise_exception then
    if sqlerrm<>'Open the current agreement from your own account' then raise;end if;
  end;
  perform public.accept_concierge_deal_terms(deal,'qa-resale-v2',true);
  perform public.accept_concierge_deal_terms(deal,'qa-resale-v2',true);
  perform set_config('request.jwt.claim.sub',owner_account::text,true);
  terms:=public.concierge_deal_terms(deal);
  if terms->>'role'<>'owner' or terms->>'fee'<>'6000000' then raise exception 'Incorrect Owner resale terms';end if;
  perform public.accept_concierge_deal_terms(deal,'qa-resale-v2',true);
  reset role;
  if (select status from public.concierge_deals where id=deal)<>'agreement_recorded'
    or (select count(*) from public.concierge_deal_agreements a where a.deal_id=deal)<>2
  then raise exception 'Signed-in agreement acceptance failed';end if;
end
$deal_ack$;

do $matching_follow_up$
declare
  staff uuid:='00000000-0000-4000-8000-000000000001';
  seeker uuid:='00000000-0000-4000-8000-000000000002';
  owner_account uuid:='00000000-0000-4000-8000-000000000003';
  request_id uuid;
  request_form jsonb;
  requirement uuid;
  draft uuid;
  contact uuid;
begin
  perform set_config('request.jwt.claim.sub',seeker::text,true);
  set local role authenticated;
  requirement:=(public.submit_concierge_requirement(
    '{"name":"Synthetic follow-up","phone":"9000098701","contact_via":"website","consent":true,"criteria":{"purpose":"sell"}}',
    gen_random_uuid(),repeat('9',64))->>'id')::uuid;
  begin
    perform public.admin_mark_concierge_follow_up(requirement);
    raise exception 'Non-admin marked a requirement for follow-up';
  exception when insufficient_privilege then null;
  end;
  perform set_config('request.jwt.claim.sub',staff::text,true);
  perform public.admin_mark_concierge_follow_up(requirement);
  perform public.admin_mark_concierge_follow_up(requirement);
  reset role;
  if (select r.status from public.concierge_requirements r where r.id=requirement)<>'follow_up'
    or (select count(*) from public.customer_notifications n where n.entity_id=requirement
      and n.title='Nimra is still looking for matching properties')<>1 then
    raise exception 'Follow-up state or deduped notification is missing';
  end if;
  select id into strict contact from public.seller_contacts where auth_user_id=owner_account;
  insert into public.properties(seller_contact_id,seller_user_id,slug,title,property_type,locality,purpose,status,price)
    values(contact,owner_account,'rollback-qa-unpriced-0076','Synthetic draft','Apartment','Dhanori','sell','draft',0)
    returning id into draft;
  begin
    update public.properties set status='published' where id=draft;
    raise exception 'An unpriced draft was published';
  exception when invalid_parameter_value then null;
  end;
  update public.properties set price=6000000,status='published' where id=draft;
  if (select p.status from public.properties p where p.id=draft)<>'published' then
    raise exception 'A priced draft could not be published';
  end if;
  request_form:=jsonb_build_object('name','Synthetic Owner','phone','9000098701','contact_via','website',
    'source','website','consent',true,'location','Synthetic draft','property_id',draft,'items',
    '[{"code":"photography","notes":"Photograph the listed rooms"}]'::jsonb);
  perform set_config('request.jwt.claim.sub',seeker::text,true);
  set local role authenticated;
  begin
    perform public.submit_concierge_services(request_form,gen_random_uuid(),repeat('7',64));
    raise exception 'Seeker submitted a service for someone else’s property';
  exception when raise_exception then
    if sqlerrm<>'Choose one of your own listings' then raise;end if;
  end;
  perform set_config('request.jwt.claim.sub',owner_account::text,true);
  request_id:=(public.submit_concierge_services(request_form,gen_random_uuid(),repeat('7',64))->>'id')::uuid;
  reset role;
  if not exists(select 1 from public.owner_service_requests where concierge_request_id=request_id
    and owner_id=owner_account and property_id=draft) then
    raise exception 'Owner service did not link to the selected listing';
  end if;
end
$matching_follow_up$;
