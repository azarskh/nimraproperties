-- Run after 0102, 0103 and 0106 inside an enclosing rollback-only transaction.
do $service_cancel$
declare admin_id uuid:=gen_random_uuid(); guest_secret text:=repeat('7',64); req uuid; line uuid; quote uuid; contact uuid; receipt uuid; proof text;
  form jsonb:='{"name":"Synthetic service customer","phone":"9000098872","location":"Dhanori","contact_via":"whatsapp","source":"website","consent":true,"items":[{"code":"photography","notes":"Photograph the main rooms"}]}';
  record jsonb; version text:='2027-01-02-v2'; caught boolean:=false;
begin
  insert into auth.users(id,email,raw_user_meta_data) values(admin_id,admin_id||'@example.invalid','{"full_name":"QA Administrator"}');
  insert into public.user_roles(user_id,role) values(admin_id,'admin');
  perform set_config('request.jwt.claim.sub','',true);
  set local role anon;
  begin
    perform public.submit_concierge_services_with_terms(form,gen_random_uuid(),guest_secret,version,false,false);
  exception when others then caught:=true;end;
  if not caught then raise exception 'Unchecked intake terms were accepted';end if;
  req:=(public.submit_concierge_services_with_terms(form,gen_random_uuid(),guest_secret,version,true,false)->>'id')::uuid;
  record:=public.open_concierge_service(req,guest_secret);
  if record->'requester'<>'null'::jsonb or public.open_concierge_service(req,repeat('e',64)) is not null
    then raise exception 'Unverified requester/contact isolation failed';end if;
  reset role;
  select r.contact_id into contact from public.concierge_service_requests r where r.id=req;
  select s.id into line from public.owner_service_requests s where s.concierge_request_id=req;
  perform set_config('request.jwt.claim.sub',admin_id::text,true);
  perform public.admin_set_service_inspection(line,'required','Physical inspection of rooms before quote');
  caught:=false;
  begin perform public.admin_offer_concierge_service(line,'Photograph main rooms and deliver photos',10000);exception when others then caught:=true;end;
  if not caught then raise exception 'Quotation issued before required inspection';end if;
  perform public.admin_set_service_inspection(line,'completed','Inspection attended and scope confirmed');
  perform public.admin_offer_concierge_service(line,'Photograph main rooms and deliver photos',10000);
  select q.id into quote from public.concierge_service_quotes q where q.line_id=line;
  perform public.admin_verify_concierge_contact(contact,'Synthetic contact and authority verified');
  if jsonb_array_length(public.admin_nimra_terms('service_request',req))<>1 then raise exception 'Initial service consent record missing';end if;
  perform set_config('request.jwt.claim.sub','',true);
  set local role anon;
  caught:=false;
  begin perform public.respond_concierge_service(quote,guest_secret,'accepted');exception when others then caught:=true;end;
  if not caught then raise exception 'Old quote acceptance bypassed terms';end if;
  caught:=false;
  begin perform public.respond_concierge_service_terms(quote,guest_secret,'accepted','',version,false);exception when others then caught:=true;end;
  if not caught then raise exception 'Unchecked quote terms accepted';end if;
  perform public.respond_concierge_service_terms(quote,guest_secret,'accepted','',version,true);
  record:=public.open_concierge_service(req,guest_secret);
  if record->'requester'->>'name'<>'Synthetic service customer'
    or record->'lines'->0->'quote'->>'status'<>'accepted'
    or record->'lines'->0->'quote'->'receipt'<>'null'::jsonb
    or record->'lines'->0->'quote'->>'created_at' is null
  then raise exception 'Private quotation details, pending receipt or verification failed';end if;
  reset role;
  perform set_config('request.jwt.claim.sub',admin_id::text,true);
  if jsonb_array_length(public.admin_nimra_terms('service_quote',quote))<>1 then raise exception 'Versioned quote consent missing';end if;
  update public.visit_operations_settings set concierge_service_checkout_enabled=true,upi_id='qa@example' where id=1;
  proof:='service/'||quote||'/'||gen_random_uuid()||'.png';
  insert into storage.objects(bucket_id,name) values('visit-payment-evidence',proof);
  receipt:=public.submit_concierge_service_proof(quote,'QA0106'||substr(replace(gen_random_uuid()::text,'-',''),1,16),proof);
  record:=public.open_concierge_service(req,null);
  if record->'lines'->0->'quote'->'receipt'<>'null'::jsonb
    then raise exception 'Unverified payment produced a receipt';end if;
  perform public.review_concierge_service_receipt(receipt,true,10000,
    (select r.reference from public.concierge_service_receipts r where r.id=receipt),'Synthetic actual receipt verified');
  perform set_config('request.jwt.claim.sub','',true);
  set local role anon;
  record:=public.open_concierge_service(req,guest_secret);
  if record->'lines'->0->'quote'->'receipt'->>'id'<>receipt::text
    or record->'lines'->0->'quote'->'receipt'->>'amount'<>'10000' or record::text like '%'||proof||'%'
    then raise exception 'Verified receipt projection missing or exposed private proof path';end if;
  if public.service_cancellation_status(line,repeat('e',64)) is not null then raise exception 'Cancellation leaked to invalid token';end if;
  perform public.request_service_cancellation(line,guest_secret,'Customer requests cancellation before scheduling');
  if public.service_cancellation_status(line,guest_secret)->'review'->>'state'<>'pending' then raise exception 'Cancellation request missing';end if;
  reset role;
  perform set_config('request.jwt.claim.sub',admin_id::text,true);
  caught:=false;
  begin update public.appointments set status='cancelled' where id=line; exception when others then caught:=true;end;
  if not caught then raise exception 'Generic appointment cancellation bypassed review';end if;
  caught:=false;
  begin perform public.admin_review_service_cancellation(line,false,false,'Attempt to wrongly deny eligible refund');exception when others then caught:=true;end;
  if not caught then raise exception 'Eligible refund denied';end if;
  caught:=false;
  begin perform public.admin_record_service_refund(line,10000,'QA0106-REFUND',current_date,true,'Actual transfer checked');exception when others then caught:=true;end;
  if not caught then raise exception 'Refund recorded without approved review';end if;
  perform public.admin_review_service_cancellation(line,true,true,'Approved full refund, pending manual transfer');
  record:=public.service_cancellation_status(line,null);
  if record->'review'->>'refund_due_paise'<>'10000' or record->'review'->>'state'<>'approved'
  then raise exception 'Full verified advance refund decision not recorded';end if;
  if not exists(select 1 from public.concierge_service_receipts r join public.payments p on p.id=r.payment_id where r.id=receipt and p.status='verified') then raise exception 'Refund review incorrectly mutated verified payments';end if;
  caught:=false;
  begin perform public.admin_record_service_refund(line,9999,'QA0106-REFUND',current_date,true,'Actual transfer checked');exception when others then caught:=true;end;
  if not caught then raise exception 'Incorrect refund amount accepted';end if;
  caught:=false;
  begin perform public.admin_record_service_refund(line,10000,'QA0106-REFUND',current_date,false,'Actual transfer checked');exception when others then caught:=true;end;
  if not caught then raise exception 'Unverified transfer marked refunded';end if;
  perform public.admin_record_service_refund(line,10000,'QA0106-REFUND',(now() at time zone 'Asia/Kolkata')::date,true,'Actual transfer checked');
  caught:=false;
  begin perform public.admin_record_service_refund(line,10000,'QA0106-REFUND',(now() at time zone 'Asia/Kolkata')::date,true,'Actual transfer checked');exception when others then caught:=true;end;
  if not caught then raise exception 'Duplicate refund recorded';end if;
  perform set_config('request.jwt.claim.sub','',true);
  set local role anon;
  record:=public.service_cancellation_status(line,guest_secret);
  if record->'review'->'refund'->>'amount_paise'<>'10000' or record->'review'->'refund'->>'reference'<>'QA0106-REFUND'
    then raise exception 'Verified refund unavailable in private customer receipt';end if;
  reset role;
  if has_function_privilege('anon','public.respond_concierge_service_core(uuid,text,text,text)','execute')
    or has_function_privilege('anon','public.submit_concierge_services_core(jsonb,uuid,text)','execute')
    then raise exception 'Legacy direct service consent bypass remains';end if;
end
$service_cancel$;
