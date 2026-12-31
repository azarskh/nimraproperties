-- Run with the pre-0063 migration and synthetic account harness under BEGIN/ROLLBACK.
do $free_visits$
declare
  staff uuid := '00000000-0000-4000-8000-000000000001';
  seeker uuid := '00000000-0000-4000-8000-000000000002';
  owner_account uuid := '00000000-0000-4000-8000-000000000003';
  d date := (now() at time zone 'Asia/Kolkata')::date + 8;
  contact uuid;
  near_stop uuid;
  far_stop uuid;
  unknown_stop uuid;
  sample_stop uuid;
  booking uuid;
  single_visit uuid;
  visit_version uuid;
  old_version uuid;
  request_key uuid := gen_random_uuid();
  itinerary jsonb;
  original_slot tstzrange;
  shoot uuid;
  offer uuid;
  revised_references text;
begin
  if not exists(select 1 from public.managed_visit_payments p
    join public.managed_visit_requests r on r.appointment_id=p.appointment_id
    where not r.free_guided_visit and p.amount_paise>0)
  then raise exception 'Historical paid fixture missing after migration';end if;

  perform set_config('request.jwt.claim.sub',staff::text,true);
  update public.visit_operations_settings set seeker_terms=null,seeker_terms_version=null where id=1;
  insert into public.seller_contacts(full_name) values('Synthetic free visit owner') returning id into contact;
  insert into public.properties(seller_contact_id,seller_user_id,slug,title,property_type,locality,status)
    values(contact,owner_account,'rollback-qa-free-near','Near stop','Apartment','Dhanori','published') returning id into near_stop;
  insert into public.properties(seller_contact_id,slug,title,property_type,locality,status)
    values(contact,'rollback-qa-free-far','Far stop','Apartment','Wagholi','published') returning id into far_stop;
  insert into public.properties(seller_contact_id,slug,title,property_type,locality,status)
    values(contact,'rollback-qa-free-unknown','Unknown distance','Apartment','Lohegaon','published') returning id into unknown_stop;
  insert into public.properties(seller_contact_id,slug,title,property_type,locality,status)
    values(contact,'demo-rollback-qa-free','Demo stop','Apartment','Dhanori','published') returning id into sample_stop;
  perform public.verify_property_distance(near_stop,4);
  perform public.verify_property_distance(far_stop,42,49000,'Legacy priced distance fixture');

  set local role anon;
  if public.preview_managed_visit(array[near_stop,far_stop,unknown_stop])->>'fee_paise' is distinct from '0'
    or public.preview_managed_visit(array[sample_stop]) is not null
    or has_function_privilege('anon','public.property_visit_quote(uuid)','EXECUTE')
    or has_function_privilege('anon','public.request_free_guided_visit(uuid[],date,time,uuid,text)','EXECUTE')
  then raise exception 'Public pricing or permission checks failed';end if;
  reset role;

  set local role authenticated;
  perform set_config('request.jwt.claim.sub',owner_account::text,true);
  begin
    perform public.request_free_guided_visit(array[near_stop],d,'11:00',gen_random_uuid());
    raise exception 'Owner created Seeker booking';
  exception when raise_exception then
    if sqlerrm <> 'Seeker account required' then raise;end if;
  end;
  perform set_config('request.jwt.claim.sub',seeker::text,true);
  begin
    perform public.request_free_guided_visit(array[near_stop,far_stop,unknown_stop,sample_stop],d,'11:00',gen_random_uuid());
    raise exception 'Four-stop booking accepted';
  exception when raise_exception then
    if sqlerrm <> 'Choose one to three distinct properties and a preferred time' then raise;end if;
  end;
  begin
    perform public.request_free_guided_visit(array[sample_stop],d,'11:00',gen_random_uuid());
    raise exception 'Sample property was booked';
  exception when raise_exception then
    if sqlerrm <> 'One or more listings are unavailable' then raise;end if;
  end;
  booking:=public.request_free_guided_visit(array[near_stop,far_stop,unknown_stop],d,'11:00',request_key);
  if booking is distinct from public.request_managed_visit(array[near_stop,far_stop,unknown_stop],d,'11:00',request_key)
  then raise exception 'Retried request was duplicated';end if;
  single_visit:=public.request_managed_visit(array[far_stop],d,'12:00',gen_random_uuid());

  reset role;
  if (select count(*) from public.managed_visit_requests r
    where r.appointment_id in (booking,single_visit) and r.free_guided_visit and r.quoted_fee_paise=0)<>2
    or (select count(*) from public.managed_visit_stops st where st.appointment_id=booking and st.quoted_fee_paise=0)<>3
  then raise exception 'A near, far or unknown-distance stop had a charge';end if;

  perform set_config('request.jwt.claim.sub',staff::text,true);
  begin
    perform public.review_managed_visit_quote(booking,49000,'Stale admin override should fail');
    raise exception 'Positive Admin quote was accepted';
  exception when raise_exception then
    if sqlerrm <> 'Free guided visits do not have a quote' then raise;end if;
  end;
  begin
    update public.managed_visit_requests set quoted_fee_paise=49000 where appointment_id=booking;
    raise exception 'Positive charge was accepted by the database';
  exception when check_violation then null;end;
  perform public.approve_managed_visit_group(booking,'Practical synthetic route');
  select version into visit_version from public.appointments where id=booking;
  perform public.calendar_action(jsonb_build_object('id',booking,'version',visit_version,
    'action','propose','start',d+time '11:00','minutes',150));
  select version into old_version from public.appointments where id=booking;

  set local role authenticated;
  perform set_config('request.jwt.claim.sub',seeker::text,true);
  begin
    perform public.calendar_action(jsonb_build_object('id',booking,'version',old_version,'action','confirm'));
    raise exception 'Seeker confirmed before Owner access';
  exception when raise_exception then
    if sqlerrm <> 'Confirm Owner access at every property before the Seeker confirms' then raise;end if;
  end;
  perform set_config('request.jwt.claim.sub',owner_account::text,true);
  itinerary:=public.managed_visit_itinerary(booking);
  if jsonb_array_length(itinerary)<>1 or itinerary->0->>'free_guided_visit'<>'true'
    or itinerary->0->>'admin_access' is not null or itinerary->0->>'fee_paise' is not null
  then raise exception 'Owner itinerary returned other stops or restricted fields';end if;
  perform public.respond_to_managed_visit_stop(booking,1::smallint,(itinerary->0->>'access_version')::uuid,true);
  reset role;

  perform set_config('request.jwt.claim.sub',staff::text,true);
  perform public.respond_to_managed_visit_stop(booking,position,access_version,true)
    from public.managed_visit_stops where appointment_id=booking and position in (2,3);
  select version into visit_version from public.appointments where id=booking;
  perform set_config('request.jwt.claim.sub',seeker::text,true);
  if public.managed_visit_terms(booking) is not null or public.managed_visit_payment_status(booking) is not null
  then raise exception 'Free visit showed legacy checkout';end if;
  if not exists(select 1 from public.customer_notifications where entity_id=booking and recipient_id=seeker
      and title='Confirm the time for your free guided visit')
  then raise exception 'Free proposal did not notify Seeker without paid terms';end if;
  begin
    perform public.accept_managed_visit(booking,visit_version,'qa-v1',49000);
    raise exception 'Stale paid acceptance succeeded';
  exception when raise_exception then
    if sqlerrm = 'Stale paid acceptance succeeded' then raise;end if;
  end;
  begin
    perform public.calendar_action(jsonb_build_object('id',booking,'version',old_version,'action','confirm'));
    raise exception 'Stale calendar version accepted';
  exception when no_data_found then null;end;
  perform public.calendar_action(jsonb_build_object('id',booking,'version',visit_version,'action','confirm'));

  perform set_config('request.jwt.claim.sub',staff::text,true);
  perform public.calendar_action(jsonb_build_object('id',booking,'version',a.version,'action','schedule'))
    from public.appointments a where a.id=booking;
  select slot into original_slot from public.appointments where id=booking and status='scheduled';
  if original_slot is null then raise exception 'Free tour did not schedule';end if;
  begin
    perform public.calendar_action(jsonb_build_object('action','block','start',d+time '12:00','minutes',15,'note','Conflict'));
    raise exception 'Free tour failed to reserve its calendar slot';
  exception when exclusion_violation then null;end;
  perform set_config('request.jwt.claim.sub',seeker::text,true);
  perform public.calendar_action(jsonb_build_object('id',booking,'version',a.version,'action','reschedule',
    'keep_original','yes','note','Please arrange tomorrow instead'))
    from public.appointments a where a.id=booking;
  if (select retained_slot from public.appointments where id=booking) is distinct from original_slot
  then raise exception 'Original slot not retained';end if;
  perform set_config('request.jwt.claim.sub',staff::text,true);
  select string_agg(ref_code,' ' order by id) into revised_references
    from public.properties where id in (near_stop,unknown_stop);
  select version into visit_version from public.appointments where id=booking;
  offer:=public.offer_managed_visit_itinerary_change(booking,visit_version,revised_references,'Replace the far stop with the unverified nearby listing');
  perform set_config('request.jwt.claim.sub',seeker::text,true);
  begin
    perform public.accept_managed_visit_itinerary_change(offer,49000);
    raise exception 'Positive replacement charge accepted';
  exception when raise_exception then
    if sqlerrm <> 'Review the latest tour and charge' then raise;end if;
  end;
  perform public.accept_managed_visit_itinerary_change(offer,0);
  if (select count(*) from public.managed_visit_stops where appointment_id=booking and quoted_fee_paise=0)<>2
    or (select retained_slot from public.appointments where id=booking) is distinct from original_slot
    or not exists(select 1 from public.customer_notifications where entity_id=booking and event_key='free-itinerary:'||offer)
  then raise exception 'Free revised itinerary lost the route, reservation or notification';end if;
  perform set_config('request.jwt.claim.sub',staff::text,true);
  perform public.calendar_action(jsonb_build_object('id',booking,'version',a.version,'action','propose',
    'start',d+1+time '11:00','minutes',90))
    from public.appointments a where a.id=booking;
  perform public.respond_to_managed_visit_stop(booking,position,access_version,true)
    from public.managed_visit_stops where appointment_id=booking;
  perform set_config('request.jwt.claim.sub',seeker::text,true);
  perform public.calendar_action(jsonb_build_object('id',booking,'version',a.version,'action','confirm'))
    from public.appointments a where a.id=booking;
  perform set_config('request.jwt.claim.sub',staff::text,true);
  perform public.calendar_action(jsonb_build_object('id',booking,'version',a.version,'action','schedule'))
    from public.appointments a where a.id=booking;
  if not exists(select 1 from public.appointments where id=booking and retained_slot is null
    and lower(slot)=((d+1+time '11:00') at time zone 'Asia/Kolkata'))
  then raise exception 'Replacement did not release old reservation';end if;
  perform public.calendar_action(jsonb_build_object('id',booking,'version',a.version,'action','cancel',
    'reason','Scheduling conflict'))
    from public.appointments a where a.id=booking;
  if exists(select 1 from public.managed_visit_payments where appointment_id=booking)
    or exists(select 1 from public.managed_visit_acceptances where appointment_id=booking)
    or exists(select 1 from public.managed_visit_outcomes where appointment_id=booking)
    or exists(select 1 from public.operational_calendar_reservations where appointment_id=booking and not isempty(held_slots))
  then raise exception 'Free cancellation retained a reservation or created a financial obligation';end if;
  if (select count(*) from public.appointment_events where appointment_id=booking and action='schedule')<>2
    or not exists(select 1 from public.appointment_events where appointment_id=booking and action='cancel')
  then raise exception 'Free appointment history is incomplete';end if;

  -- Photoshoots still use their existing, separate offline UPI workflow.
  perform set_config('request.jwt.claim.sub',owner_account::text,true);
  perform public.calendar_action(jsonb_build_object('action','shoot','property',near_stop,'note','Synthetic photoshoot'));
  select id into strict shoot from public.appointments where property_id=near_stop and kind='shoot';
  perform set_config('request.jwt.claim.sub',staff::text,true);
  perform public.calendar_action(jsonb_build_object('id',shoot,'version',a.version,'action','propose',
    'start',d+2+time '15:00','minutes',30))
    from public.appointments a where a.id=shoot;
  perform public.offer_owner_photoshoot_charge(shoot,0,'Synthetic service quote');
  perform set_config('request.jwt.claim.sub',owner_account::text,true);
  perform public.accept_owner_photoshoot_charge(shoot,(public.owner_photoshoot_checkout(shoot)->>'version')::uuid);
  if public.owner_photoshoot_checkout(shoot)->>'state' is distinct from 'awaiting_payment'
  then raise exception 'Free visit guard changed the Owner photoshoot checkout';end if;
  perform public.submit_owner_photoshoot_payment(shoot,'QA0063SHOOT1234');
  perform set_config('request.jwt.claim.sub',staff::text,true);
  perform public.review_owner_photoshoot_payment(shoot,true,'QA0063SHOOT1234','Synthetic receipt verified in rollback');
  if public.owner_photoshoot_checkout(shoot)->>'state' is distinct from 'verified'
  then raise exception 'Existing photoshoot verification failed after free visit migration';end if;
end;
$free_visits$;
