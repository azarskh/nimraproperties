begin;

-- Existing paid or zero-price quotes keep their original agreement and payment rules.
alter table public.managed_visit_requests
  add column free_guided_visit boolean not null default false,
  add constraint free_guided_visit_has_zero_charge check
    (not free_guided_visit or (quote_status='priced' and quoted_fee_paise is not distinct from 0));

-- These records belong exclusively to the legacy quote and payment process.
create function public.reject_free_visit_financial_record() returns trigger
language plpgsql security definer set search_path='' as $$
declare free_visit boolean;
begin
  select free_guided_visit into free_visit from public.managed_visit_requests
    where appointment_id=new.appointment_id;
  if free_visit then
    if tg_table_name='managed_visit_stops' then
      if new.quoted_fee_paise is distinct from 0 then
        raise exception 'Free guided visit stops cannot have a charge';
      end if;
    elsif tg_table_name='managed_visit_itinerary_changes' then
      if new.revised_fee_paise is distinct from 0 or new.previous_fee_paise is distinct from 0 then
        raise exception 'A replacement itinerary cannot charge for a free guided visit';
      end if;
    else
      raise exception 'Free guided visits do not use visit quotes or payments';
    end if;
  end if;
  return new;
end;
$$;
revoke execute on function public.reject_free_visit_financial_record() from public,anon,authenticated;

create trigger guard_free_visit_stop_charge before insert or update on public.managed_visit_stops
  for each row execute function public.reject_free_visit_financial_record();
create trigger guard_free_visit_acceptance before insert or update on public.managed_visit_acceptances
  for each row execute function public.reject_free_visit_financial_record();
create trigger guard_free_visit_payment before insert or update on public.managed_visit_payments
  for each row execute function public.reject_free_visit_financial_record();
create trigger guard_free_visit_itinerary_quote before insert or update on public.managed_visit_itinerary_changes
  for each row execute function public.reject_free_visit_financial_record();
create trigger guard_free_visit_paid_rebooking before insert or update on public.managed_visit_rebookings
  for each row execute function public.reject_free_visit_financial_record();

create function public.request_free_guided_visit(
  itinerary uuid[], preferred_date date, preferred_time time, request_key uuid, remarks text default ''
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  customer public.buyer_profiles;
  settings public.visit_operations_settings;
  appointment uuid;
  visit uuid;
  count_stops integer;
  prior public.managed_visit_requests;
  preferred_instant timestamptz;
begin
  if public.customer_kind() is distinct from 'buyer' then raise exception 'Seeker account required'; end if;
  if itinerary is null or cardinality(itinerary) not between 1 and 3
    or array_ndims(itinerary) is distinct from 1 or array_lower(itinerary,1) is distinct from 1
    or array_position(itinerary,null) is not null
    or cardinality(itinerary) <> (select count(distinct id) from unnest(itinerary) as p(id))
    or preferred_date is null or preferred_time is null or request_key is null
  then raise exception 'Choose one to three distinct properties and a preferred time'; end if;

  -- Serialize retries for this seeker and request key without locking unrelated customers.
  perform pg_advisory_xact_lock(hashtext(auth.uid()::text), hashtext(request_key::text));
  select r.* into prior from public.managed_visit_requests r
    where r.buyer_id=auth.uid() and r.request_key=request_free_guided_visit.request_key;
  if found then
    if prior.property_ids <> itinerary then raise exception 'Request key already used for another itinerary'; end if;
    return prior.appointment_id;
  end if;

  select * into strict customer from public.buyer_profiles where user_id=auth.uid();
  select * into strict settings from public.visit_operations_settings where id=1 for share;
  preferred_instant := (preferred_date+preferred_time) at time zone 'Asia/Kolkata';
  if preferred_instant < now()+make_interval(mins=>settings.minimum_notice_minutes)
    or preferred_date > (now() at time zone 'Asia/Kolkata')::date+settings.advance_days
    or extract(isodow from preferred_date)::smallint <> all(settings.working_days)
    or preferred_time < settings.opens_at or preferred_time >= settings.closes_at
  then raise exception 'Requested time falls outside the visit booking window'; end if;

  -- Lock the properties in a consistent order and reject unavailable or demonstration listings.
  perform id from public.properties where id=any(itinerary)
    and status='published' and deleted_at is null and slug not like 'demo-%' order by id for share;
  get diagnostics count_stops=row_count;
  if count_stops <> cardinality(itinerary) then raise exception 'One or more listings are unavailable'; end if;

  insert into public.site_visits(property_id,name,phone,email,requested_date,requested_time,message)
  values(itinerary[1],customer.full_name,customer.phone,customer.email,
    preferred_date,preferred_time::text,left(coalesce(remarks,''),1000))
  returning id into visit;
  select id into strict appointment from public.appointments where visit_id=visit and buyer=auth.uid();
  insert into public.managed_visit_requests(appointment_id,buyer_id,request_key,property_ids,quoted_fee_paise,quote_status,free_guided_visit)
  values(appointment,auth.uid(),request_key,itinerary,0,'priced',true);

  insert into public.managed_visit_stops(appointment_id,property_id,position,property_reference,listing_title,locality,distance_km,quoted_fee_paise)
  select appointment,p.id,i.position,p.ref_code,p.title,p.locality,d.distance_km,
    0
  from unnest(itinerary) with ordinality as i(property_id,position)
  join public.properties p on p.id=i.property_id
  left join public.verified_property_distances d on d.property_id=p.id and d.invalidated_at is null;
  return appointment;
end;
$$;

create or replace function public.guard_managed_visit_scheduling() returns trigger
language plpgsql security definer set search_path='' as $$
declare
  booking public.managed_visit_requests; settings public.visit_operations_settings;
  stops integer; duration integer; local_open timestamp; local_close timestamp;
  proposing boolean:=new.status='proposed' and new.version is distinct from old.version;
  scheduling boolean:=new.status='scheduled' and old.status is distinct from new.status;
begin
  select * into booking from public.managed_visit_requests where appointment_id=new.id;
  if not found then return new;end if;
  stops:=cardinality(booking.property_ids);
  if new.buyer_confirmation in ('manual','account')
    and new.buyer_confirmation is distinct from old.buyer_confirmation
  then
    if booking.free_guided_visit then
      if not public.managed_visit_access_ready(new.id) then
        raise exception 'Confirm Owner access at every property before the Seeker confirms';
      end if;
    elsif not exists(select 1 from public.managed_visit_acceptances
      where appointment_id=new.id and invalidated_at is null and proposal_slot=new.slot)
    then raise exception 'Seeker must accept the current proposal and terms';end if;
  end if;

  if proposing or scheduling then
    select * into strict settings from public.visit_operations_settings where id=1;
    duration:=stops*settings.visit_minutes+(stops-1)*settings.travel_buffer_minutes;
    local_open:=lower(new.slot) at time zone 'Asia/Kolkata';
    local_close:=upper(new.slot) at time zone 'Asia/Kolkata';
    if proposing and (new.slot is null or local_close-local_open<>make_interval(mins=>duration)
      or (not public.is_operating_exception(new.id,new.slot) and (local_open::date<>local_close::date
      or local_open::time<settings.opens_at or local_close::time>settings.closes_at
      or extract(isodow from local_open)::smallint<>all(settings.working_days)
      or lower(new.slot)<now()+make_interval(mins=>settings.minimum_notice_minutes)
      or local_open::date>(now() at time zone 'Asia/Kolkata')::date+settings.advance_days)))
    then raise exception 'Choose an operational slot with the required visit and travel duration';end if;
    if stops>1 and booking.grouping_reviewed_at is null
    then raise exception 'Approve the practical tour grouping before proposing a schedule';end if;
    if exists(select 1 from public.managed_visit_stops st join public.properties p on p.id=st.property_id
      where st.appointment_id=new.id and (p.status<>'published' or p.deleted_at is not null))
    then raise exception 'An itinerary property is no longer available';end if;
  end if;
  if proposing then
    update public.managed_visit_stops st set
      access_slot=tstzrange(
        lower(new.slot)+make_interval(mins=>(st.position-1)*(settings.visit_minutes+settings.travel_buffer_minutes)),
        lower(new.slot)+make_interval(mins=>(st.position-1)*(settings.visit_minutes+settings.travel_buffer_minutes)+settings.visit_minutes)),
      access_status='pending',access_version=gen_random_uuid()
      where st.appointment_id=new.id;
  end if;
  if scheduling and exists(select 1 from public.managed_visit_stops
    where appointment_id=new.id and access_status<>'confirmed')
  then raise exception 'Confirm access at every property before scheduling';end if;
  if not proposing and new.seller_confirmation in ('account','manual')
    and new.seller_confirmation is distinct from old.seller_confirmation
    and exists(select 1 from public.managed_visit_stops
      where appointment_id=new.id and access_status<>'confirmed')
  then raise exception 'Record access separately for each property';end if;
  if scheduling and booking.free_guided_visit and (
    not public.managed_visit_access_ready(new.id)
    or coalesce(new.buyer_confirmation,'') not in ('account','manual')
  ) then raise exception 'Confirm Owner access and the Seeker’s proposed timing before scheduling';end if;
  if scheduling and not booking.free_guided_visit and not exists(select 1 from public.managed_visit_acceptances
    where appointment_id=new.id and invalidated_at is null and proposal_slot=new.slot and (fee_paise=0 or public.managed_visit_has_verified_payment(id)))
  then raise exception 'Managed booking acceptance or verified payment is required';end if;
  if not booking.free_guided_visit and (new.status in ('cancelled','reschedule_requested')
    or new.slot is distinct from old.slot or proposing)
  then
    update public.managed_visit_acceptances set invalidated_at=now()
      where appointment_id=new.id and invalidated_at is null;
  end if;
  return new;
end;
$$;

create or replace function public.managed_visit_itinerary(appointment uuid default null) returns jsonb
language sql stable security definer set search_path='' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'appointment_id',r.appointment_id,'position',st.position,'reference',st.property_reference,
    'title',st.listing_title,'locality',st.locality,
    'admin_access',case when public.is_admin() then jsonb_build_object(
      'name',coalesce(profile.full_name,c.full_name,p.owner_name),
      'phone',coalesce(profile.phone,c.phone,p.owner_phone),
      'email',coalesce(profile.email,c.email,p.owner_email),
      'availability',p.visit_availability
    ) end,'start',lower(st.access_slot),
    'finish',upper(st.access_slot),'access_status',st.access_status,'access_version',st.access_version,
    'status',a.status,'duration_minutes',cardinality(r.property_ids)*cfg.visit_minutes
      +(cardinality(r.property_ids)-1)*cfg.travel_buffer_minutes,'grouping_approved',r.grouping_reviewed_at is not null,
    'free_guided_visit',r.free_guided_visit,
    'meeting_point',case when r.free_guided_visit then cfg.origin_label end,
    'meeting_map',case when r.free_guided_visit then cfg.origin_maps_url end,
    'quote_status',case when public.customer_kind()<>'seller' then r.quote_status end,
    'fee_paise',case when public.customer_kind()<>'seller' then r.quoted_fee_paise end
  ) order by a.created_at desc,st.position),'[]'::jsonb)
  from public.managed_visit_requests r
  join public.appointments a on a.id=r.appointment_id
  cross join public.visit_operations_settings cfg
  join public.managed_visit_stops st on st.appointment_id=r.appointment_id
  join public.properties p on p.id=st.property_id
  left join public.seller_profiles profile on profile.user_id=p.seller_user_id
  left join public.seller_contacts c on c.id=p.seller_contact_id
  where (appointment is null or r.appointment_id=appointment)
    and (public.is_admin() or (public.customer_kind()='buyer' and r.buyer_id=auth.uid())
      or (public.customer_kind()='seller' and p.seller_user_id=auth.uid()));
$$;

create or replace function public.admin_appointment_register() returns jsonb
language sql stable security definer set search_path='' as $$
  select case when public.is_admin() then coalesce(jsonb_agg(jsonb_build_object(
    'id',a.id,'kind',a.kind,'status',a.status,'title',coalesce(nullif(concat_ws(' Â· ',p.ref_code,p.title),''),service.title),
    'reference',coalesce(v.ref_code,s.ref_code), 'start',lower(a.slot),
    'property_id',p.id,'locality',p.locality,'seeker_id',a.buyer,
    'created_at',a.created_at,'updated_at',greatest(a.created_at,(select max(e.created_at) from public.appointment_events e where e.appointment_id=a.id)),
    'buyer',coalesce(b.full_name,v.name),'owner',coalesce(o.full_name,c.full_name,s.contact_name),
    'buyerConfirmed',a.buyer_confirmation,'sellerConfirmed',a.seller_confirmation,
    'payment',case when payment.state='awaiting_payment' and payment.deadline<=now() then 'expired'
      else coalesce(payment.state,s.payment_status) end,
    'free_guided_visit',coalesce(managed.free_guided_visit,false),
    'stops',cardinality(managed.property_ids),'service_status',sr.status
  ) order by a.created_at desc,a.id),'[]'::jsonb) end
  from public.appointments a
  left join public.properties p on p.id=a.property_id
  left join public.seller_contacts c on c.id=p.seller_contact_id
  left join public.site_visits v on v.id=a.visit_id
  left join public.photo_shoots s on s.id=a.shoot_id
  left join public.buyer_profiles b on b.user_id=a.buyer
  left join public.seller_profiles o on o.user_id=a.seller
  left join public.managed_visit_requests managed on managed.appointment_id=a.id
  left join public.owner_service_requests sr on sr.id=a.id
  left join public.owner_services service on service.code=sr.service_code
  left join lateral (
    select pay.state,pay.deadline from public.managed_visit_payments pay
    join public.managed_visit_acceptances consent on consent.id=pay.acceptance_id
    where pay.appointment_id=a.id
    order by consent.accepted_at desc,consent.id desc limit 1
  ) payment on true
  where a.kind in ('visit','shoot','assistance');
$$;

create or replace function public.notify_customer_booking() returns trigger
language plpgsql security definer set search_path='' as $$
declare label text; key text; managed boolean; owner_account uuid;
begin
  if new.kind not in ('visit','shoot') then return new; end if;
  key:='appointment:'||new.id||':'||new.version;
  managed:=new.kind='visit' and exists(select 1 from public.managed_visit_requests where appointment_id=new.id);
  if new.status is distinct from old.status then
    label:=case new.status when 'scheduled' then 'Your appointment is confirmed'
      when 'cancelled' then 'Your appointment was cancelled'
      when 'reschedule_requested' then 'Your appointment has a rescheduling update'
      when 'completed' then 'Your appointment is complete'
      when 'no_show' then 'Your appointment status changed' end;
    if label is not null then
      if new.kind='visit' then
        perform public.emit_customer_notification(new.buyer,key,'seeker_visit',new.id,label);
        if managed then
          for owner_account in select distinct p.seller_user_id from public.managed_visit_stops s
            join public.properties p on p.id=s.property_id where s.appointment_id=new.id
          loop
            perform public.emit_customer_notification(owner_account,key,'owner_visit',new.id,label);
          end loop;
        else
          perform public.emit_customer_notification(new.seller,key,'owner_visit',new.id,label);
        end if;
      else
        perform public.emit_customer_notification(new.seller,key,'photoshoot',new.id,label);
      end if;
    end if;
  end if;
  if new.slot is not null and new.status in ('proposed','awaiting_confirmation') then
    if managed and new.seller_confirmation is distinct from old.seller_confirmation
      and new.buyer_confirmation is null and public.managed_visit_access_ready(new.id)
      and exists(select 1 from public.managed_visit_requests r cross join public.visit_operations_settings cfg
        where r.appointment_id=new.id and r.quote_status='priced' and cfg.id=1
        and (r.free_guided_visit or (cfg.seeker_terms_version is not null and cfg.seeker_terms is not null)))
    then
      perform public.emit_customer_notification(new.buyer,key||':ready','seeker_visit',new.id,
        case when exists(select 1 from public.managed_visit_requests r
          where r.appointment_id=new.id and r.free_guided_visit) then 'Confirm the time for your free guided visit'
          else 'Your guided visit proposal is ready' end);
    elsif not managed and (new.slot is distinct from old.slot or old.status not in ('proposed','awaiting_confirmation')) then
      if new.kind='visit' then
        perform public.emit_customer_notification(new.buyer,key||':proposal','seeker_visit',new.id,'Review your visit proposal');
        perform public.emit_customer_notification(new.seller,key||':proposal','owner_visit',new.id,'Confirm your property availability');
      else
        perform public.emit_customer_notification(new.seller,key||':proposal','photoshoot',new.id,'Review your photoshoot proposal');
      end if;
    end if;
  end if;
  return new;
end;
$$;

create or replace function public.classify_managed_visit_cancellation() returns trigger
language plpgsql security definer set search_path='' as $$
declare
  source text;
  decision text;
  travelling boolean;
  prior tstzrange:=coalesce(old.retained_slot,old.slot);
  cancelled_by uuid:=coalesce(new.cancelled_by,auth.uid());
  at_time timestamptz:=coalesce(new.cancelled_at,now());
begin
  if new.status not in ('cancelled','no_show') or new.status=old.status
    or not exists(select 1 from public.managed_visit_requests where appointment_id=new.id and not free_guided_visit)
  then return new;end if;

  source:=case when new.status='no_show' then 'no_show'
    when new.cancellation_reason='Property no longer available'
      and (public.customer_kind() in ('admin','seller') or new.cancelled_by is null) then 'unavailable'
    when public.customer_kind()='buyer' and cancelled_by=new.buyer then 'seeker'
    when public.customer_kind()='seller' then 'owner' else 'nimra' end;
  select exists(select 1 from public.managed_visit_outcomes o where o.appointment_id=new.id
    and o.travel_started_at<=at_time) into travelling;
  decision:=case when source='unavailable' then 'refund_or_alternative'
    when source in ('owner','nimra') then 'refund_or_reschedule'
    when source='no_show' or travelling then 'no_refund'
    when prior is null or lower(prior)>=at_time+interval '12 hours' then 'refund_or_reschedule'
    else 'complimentary_reschedule' end;
  insert into public.managed_visit_outcomes as o (
    appointment_id,cancelled_at,cancelled_by,cancellation_source,cancellation_reason,policy_outcome,prior_slot
  ) values (new.id,at_time,cancelled_by,source,new.cancellation_reason,decision,prior)
  on conflict(appointment_id) do update set cancelled_at=excluded.cancelled_at,
    cancelled_by=excluded.cancelled_by,cancellation_source=excluded.cancellation_source,
    cancellation_reason=excluded.cancellation_reason,policy_outcome=excluded.policy_outcome,prior_slot=excluded.prior_slot
  where o.cancelled_at is null;
  if decision in ('refund_or_reschedule','refund_or_alternative') then
    insert into public.managed_visit_refunds(payment_acceptance_id,amount_paise,reason)
      select p.acceptance_id,p.amount_paise,decision from public.managed_visit_payments p
      where p.appointment_id=new.id and p.state in ('verified','late_review')
      on conflict(payment_acceptance_id) do update set status='pending',reason=excluded.reason,requested_at=now()
      where managed_visit_refunds.status='carried_forward';
  end if;
  insert into public.appointment_events(appointment_id,actor_id,actor_role,action,details)
    values(new.id,cancelled_by,coalesce(public.customer_kind(),'system'),'managed_visit_cancellation_policy',
      jsonb_build_object('source',source,'outcome',decision));
  return new;
end;
$$;

create or replace function public.managed_visit_terms(appointment uuid) returns jsonb
language sql stable security definer set search_path='' as $$
  select jsonb_build_object('version',s.seeker_terms_version,'text',s.seeker_terms,
    'fee_paise',r.quoted_fee_paise,'proposal_version',a.version)
  from public.managed_visit_requests r
  join public.appointments a on a.id=r.appointment_id
  cross join public.visit_operations_settings s
  where r.appointment_id=appointment and not r.free_guided_visit and s.id=1
    and s.seeker_terms_version is not null and s.seeker_terms is not null
    and a.status in ('proposed','awaiting_confirmation') and lower(a.slot)>now()
    and r.quote_status='priced'
    and (public.is_admin() or (public.customer_kind()='buyer' and r.buyer_id=auth.uid()
      and public.managed_visit_access_ready(appointment)));
$$;

create function public.save_free_visit_schedule(policy jsonb) returns void
language plpgsql security definer set search_path='' as $$
begin
  if not public.is_admin() then raise exception 'Administrator required';end if;
  if jsonb_typeof(policy) is distinct from 'object' then raise exception 'Invalid operating policy';end if;
  update public.visit_operations_settings set
    opens_at=(policy->>'opens_at')::time,closes_at=(policy->>'closes_at')::time,
    working_days=array(select value::smallint from jsonb_array_elements_text(policy->'working_days')),
    visit_minutes=(policy->>'visit_minutes')::integer,
    travel_buffer_minutes=(policy->>'travel_buffer_minutes')::integer,
    advance_days=(policy->>'advance_days')::integer,
    minimum_notice_minutes=(policy->>'minimum_notice_minutes')::integer where id=1;
end;
$$;

-- Keep older clients safe during rollout. The new callback also fails closed if
-- the free-visit schema has not been installed on the target database.
create or replace function public.request_managed_visit(
  itinerary uuid[], preferred_date date, preferred_time time, request_key uuid, remarks text default ''
) returns uuid language sql security invoker set search_path='' as $$
  select public.request_free_guided_visit(itinerary,preferred_date,preferred_time,request_key,remarks);
$$;

create or replace function public.review_managed_visit_quote(appointment uuid, override_paise integer, reason text)
returns integer language plpgsql security definer set search_path='' as $$
declare
  booking public.appointments;
  request public.managed_visit_requests;
  active_distance_count integer;
  furthest numeric;
  resolved_fee integer;
  settled_fee integer;
begin
  if not public.is_admin() then raise exception 'Administrator required';end if;
  if coalesce(length(trim(reason)),0) not between 5 and 1000 or override_paise<0
  then raise exception 'Record why the quote was reviewed';end if;
  select * into strict booking from public.appointments where id=appointment for update;
  select * into strict request from public.managed_visit_requests where appointment_id=appointment for update;
  if request.free_guided_visit then raise exception 'Free guided visits do not have a quote';end if;
  if booking.status not in ('requested','reschedule_requested')
    or exists(select 1 from public.managed_visit_acceptances a where a.appointment_id=appointment)
  then raise exception 'The agreed booking price cannot be changed';end if;
  perform id from public.properties where id=any(request.property_ids)
    and status='published' and deleted_at is null order by id for share;
  get diagnostics active_distance_count=row_count;
  if active_distance_count<>cardinality(request.property_ids)
  then raise exception 'An itinerary property is no longer available';end if;
  select count(*),max(d.distance_km) into active_distance_count,furthest
    from public.verified_property_distances d
    where d.property_id=any(request.property_ids) and d.invalidated_at is null;
  if active_distance_count<>cardinality(request.property_ids)
  then raise exception 'Verify the distance for every property before confirming a quote';end if;
  select max((public.property_visit_quote(d.property_id)->>'fee_paise')::integer) into resolved_fee
    from public.verified_property_distances d where d.property_id=any(request.property_ids)
      and d.distance_km=furthest and d.invalidated_at is null;
  if furthest<=5 and override_paise>0 then raise exception 'Visits within 5 km are free';end if;
  settled_fee:=coalesce(override_paise,resolved_fee);
  if settled_fee is null then raise exception 'Enter a custom quote for the farthest property';end if;

  update public.managed_visit_requests set quoted_fee_paise=settled_fee,quote_status='priced'
    where appointment_id=appointment;
  update public.managed_visit_stops st
    set distance_km=d.distance_km,quoted_fee_paise=(public.property_visit_quote(d.property_id)->>'fee_paise')::integer
    from public.verified_property_distances d
    where st.appointment_id=appointment and d.property_id=st.property_id and d.invalidated_at is null;
  insert into public.appointment_events(appointment_id,actor_id,actor_role,action,details)
    values(appointment,auth.uid(),'admin','visit_quote_reviewed',jsonb_build_object(
      'previous_fee_paise',request.quoted_fee_paise,'fee_paise',settled_fee,
      'distance_km',furthest,'override',override_paise is not null,'reason',trim(reason)));
  return settled_fee;
end;
$$;

create or replace function public.offer_managed_visit_itinerary_change(
  appointment uuid, appointment_version uuid, references_text text, reason text
) returns uuid language plpgsql security definer set search_path='' as $$
declare
  a public.appointments;
  booking public.managed_visit_requests;
  refs text[];
  ids uuid[];
  priced_stops integer;
  price integer;
  quote_snapshot jsonb;
  offer uuid;
begin
  if not public.is_admin() then raise exception 'Administrator required';end if;
  refs:=regexp_split_to_array(upper(trim(coalesce(references_text,''))),'[[:space:],]+');
  if cardinality(refs) not between 1 and 3 or array_position(refs,'') is not null
    or cardinality(refs)<>(select count(distinct ref) from unnest(refs) as t(ref))
    or coalesce(length(trim(reason)),0) not between 5 and 1000
  then raise exception 'Choose one to three distinct property references and record the practical route';end if;
  select * into strict a from public.appointments where id=appointment and version=appointment_version for update;
  select * into strict booking from public.managed_visit_requests where appointment_id=appointment for update;
  if a.status not in ('requested','reschedule_requested') and not (a.status='cancelled' and exists(
    select 1 from public.managed_visit_outcomes o where o.appointment_id=appointment and o.policy_outcome='refund_or_alternative'
  )) then raise exception 'Request rescheduling before offering a revised itinerary';end if;

  with stops as (
    select p.id,p.ref_code,p.title,p.locality,d.distance_km,order_number,
      case when booking.free_guided_visit then 0
        else (public.property_visit_quote(p.id)->>'fee_paise')::integer end as individual_fee
    from unnest(refs) with ordinality as ref(code,order_number)
    join public.properties p on p.ref_code=ref.code and p.status='published' and p.deleted_at is null
    left join public.verified_property_distances d on d.property_id=p.id and d.invalidated_at is null
    where p.slug not like 'demo-%' and (booking.free_guided_visit or d.property_id is not null)
  )
  select count(*),array_agg(id order by order_number),
    (array_agg(individual_fee order by distance_km desc,individual_fee desc nulls first))[1],
    jsonb_agg(jsonb_build_object('id',id,'reference',ref_code,'title',title,'locality',locality,
      'distance',distance_km,'individual_fee',individual_fee) order by order_number)
    into priced_stops,ids,price,quote_snapshot from stops;
  if priced_stops<>cardinality(refs) or price is null
  then
    if booking.free_guided_visit then raise exception 'One or more replacement properties are unavailable';end if;
    raise exception 'Verify availability and pricing for every replacement property';
  end if;
  if ids=booking.property_ids then raise exception 'Choose a different itinerary';end if;
  if exists(select 1 from public.managed_visit_payments p where p.appointment_id=appointment
    and (p.state in ('pending_verification','late_review') or (p.state='verified' and p.amount_paise<>price)))
  then raise exception 'Resolve the previous payment or offer a replacement with the same charge';end if;

  update public.managed_visit_itinerary_changes set replaced_at=now()
    where appointment_id=appointment and replaced_at is null and accepted_at is null;
  insert into public.managed_visit_itinerary_changes(
    appointment_id,appointment_version,prior_slots,revised_properties,revised_snapshot,
    revised_fee_paise,previous_fee_paise,reason,offered_by
  ) values(
    appointment,a.version,
    (select jsonb_agg(to_jsonb(st) order by st.position) from public.managed_visit_stops st where st.appointment_id=appointment),
    ids,quote_snapshot,price,booking.quoted_fee_paise,trim(reason),auth.uid()
  ) returning id into offer;
  insert into public.appointment_events(appointment_id,actor_id,actor_role,action,details)
    values(appointment,auth.uid(),'admin','managed_itinerary_offered',jsonb_build_object('offer',offer,'fee_paise',price));
  if booking.free_guided_visit then
    perform public.emit_customer_notification(booking.buyer_id,'free-itinerary:'||offer,
      'seeker_visit',appointment,'Review the updated itinerary for your free guided visit');
  end if;
  return offer;
end;
$$;

-- Older readers can still recognize a valid free visit without receiving private route data.
create or replace function public.preview_managed_visit(itinerary uuid[]) returns jsonb
language sql stable security definer set search_path='' as $$
  select jsonb_build_object('status','priced','fee_paise',0,'origin_label',null,
    'stops',jsonb_agg(jsonb_build_object('id',p.id,'distance_km',null) order by i.position))
  from unnest(itinerary) with ordinality i(id,position)
  join public.properties p on p.id=i.id
    and p.status='published' and p.deleted_at is null and p.slug not like 'demo-%'
  having array_ndims(itinerary)=1 and cardinality(itinerary) between 1 and 3
    and count(distinct p.id)=cardinality(itinerary);
$$;

-- The legacy quote functions remain callable inside authorized definer routines.
revoke execute on function public.property_visit_quote(uuid),public.property_visit_quotes(uuid[])
  from public,anon,authenticated;

revoke execute on function public.request_free_guided_visit(uuid[],date,time,uuid,text),
  public.save_free_visit_schedule(jsonb) from public,anon;
grant execute on function public.request_free_guided_visit(uuid[],date,time,uuid,text),
  public.save_free_visit_schedule(jsonb) to authenticated;

commit;
