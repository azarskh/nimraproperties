-- Prepared from the effective post-0111 catalog, not obsolete migrations.
-- The dual-profile feature remains disabled until lifecycle and mixed-context review passes.
begin;

-- Policy expressions require this current-user-only helper. No arbitrary UID parameter.
grant execute on function public.has_active_customer_role(text) to authenticated,anon;
CREATE OR REPLACE FUNCTION public.accept_managed_visit(appointment uuid, proposal_version uuid, acknowledged_version text, acknowledged_fee_paise integer)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare acceptance uuid; booking public.appointments;
begin
  select x.id into acceptance from public.managed_visit_acceptances x
  join public.appointments a on a.id=x.appointment_id
  where x.appointment_id=appointment and x.buyer_id=auth.uid() and public.has_active_customer_role('seeker')
    and a.status='scheduled' and x.invalidated_at is null and x.proposal_slot=a.slot
    and x.proposal_version=accept_managed_visit.proposal_version
    and x.terms_version=acknowledged_version and x.fee_paise=acknowledged_fee_paise;
  if found then return acceptance;end if;
  acceptance:=public.accept_managed_visit_base(appointment,proposal_version,acknowledged_version,acknowledged_fee_paise);
  if acknowledged_fee_paise=0 or public.managed_visit_has_verified_payment(acceptance) then
    select * into strict booking from public.appointments where id=appointment for update;
    if booking.status='awaiting_confirmation' and booking.buyer_confirmation='account'
      and public.managed_visit_access_ready(appointment) then
      -- The existing appointment triggers still enforce operating rules and reservation conflicts.
      update public.appointments set status='scheduled',retained_slot=null,version=gen_random_uuid()
        where id=appointment;
      update public.site_visits set status='confirmed',
        confirmed_date=(lower(booking.slot) at time zone 'Asia/Kolkata')::date,
        confirmed_time=(lower(booking.slot) at time zone 'Asia/Kolkata')::time::text
        where id=booking.visit_id;
      insert into public.appointment_events(appointment_id,actor_id,actor_role,action,details)
        values(appointment,auth.uid(),'buyer','schedule',
          jsonb_build_object('from',booking.status,'to','scheduled','new_slot',booking.slot,'automatic',true));
    end if;
  end if;
  return acceptance;
end;
$function$;

CREATE OR REPLACE FUNCTION public.accept_managed_visit_base(appointment uuid, proposal_version uuid, acknowledged_version text, acknowledged_fee_paise integer)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  booking public.managed_visit_requests;
  proposal public.appointments;
  settings public.visit_operations_settings;
  prior public.managed_visit_acceptances;
  acceptance uuid;
begin
  if not public.has_active_customer_role('seeker') then raise exception 'Seeker account required';end if;
  select * into strict settings from public.visit_operations_settings where id=1 for share;
  select * into strict booking from public.managed_visit_requests
    where appointment_id=appointment and buyer_id=auth.uid();
  select * into strict proposal from public.appointments where id=appointment for update;
  if proposal.status not in ('proposed','awaiting_confirmation') or proposal.slot is null
    or lower(proposal.slot)<=now() or booking.quote_status<>'priced'
  then raise exception 'No actionable priced proposal';end if;
  if exists(select 1 from public.managed_visit_stops st
    join public.properties p on p.id=st.property_id
    where st.appointment_id=appointment and (p.status<>'published' or p.deleted_at is not null))
  then raise exception 'An itinerary property is no longer available';end if;
  select * into prior from public.managed_visit_acceptances
    where appointment_id=appointment and invalidated_at is null;
  if found then
    if prior.proposal_version=proposal_version
      and prior.terms_version is not distinct from acknowledged_version
      and prior.fee_paise is not distinct from acknowledged_fee_paise
    then return prior.id;end if;
    raise exception 'Booking already accepted under different terms';
  end if;
  if proposal.version is distinct from proposal_version
    or settings.seeker_terms_version is null or settings.seeker_terms is null
    or settings.seeker_terms_version is distinct from acknowledged_version
    or booking.quoted_fee_paise is distinct from acknowledged_fee_paise
  then raise exception 'Refresh and review the current proposal and terms';end if;

  insert into public.managed_visit_acceptances(appointment_id,buyer_id,proposal_slot,proposal_version,fee_paise,terms_version,terms_text)
  values(appointment,auth.uid(),proposal.slot,proposal.version,booking.quoted_fee_paise,settings.seeker_terms_version,settings.seeker_terms)
  returning id into acceptance;
  perform public.calendar_action(jsonb_build_object('action','confirm','id',appointment,'version',proposal.version));
  return acceptance;
end;
$function$;

CREATE OR REPLACE FUNCTION public.accept_managed_visit_itinerary_change(offer uuid, fee_paise integer)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  change public.managed_visit_itinerary_changes;
  a public.appointments;
  anchor public.properties;
  visible_count integer;
  previous uuid[];
begin
  if not public.has_active_customer_role('seeker') then raise exception 'Seeker account required';end if;
  select c.* into strict change from public.managed_visit_itinerary_changes c
    join public.managed_visit_requests r on r.appointment_id=c.appointment_id and r.buyer_id=auth.uid()
    where c.id=offer;
  select * into strict a from public.appointments where id=change.appointment_id for update;
  select * into strict change from public.managed_visit_itinerary_changes where id=offer for update;
  if change.accepted_at is not null and change.accepted_by=auth.uid() and fee_paise=change.revised_fee_paise then return;end if;
  if change.replaced_at is not null or change.appointment_version is distinct from a.version
    or fee_paise is distinct from change.revised_fee_paise
  then raise exception 'Review the latest tour and charge';end if;
  perform id from public.properties where id=any(change.revised_properties)
    and status='published' and deleted_at is null order by id for share;
  get diagnostics visible_count=row_count;
  if visible_count<>cardinality(change.revised_properties) then raise exception 'A proposed property is no longer available';end if;
  if exists(select 1 from public.managed_visit_payments p where p.appointment_id=a.id
    and (p.state in ('pending_verification','late_review') or (p.state='verified' and p.amount_paise<>fee_paise)))
  then raise exception 'Resolve the previous payment before accepting this itinerary';end if;
  select * into strict anchor from public.properties where id=change.revised_properties[1];
  select property_ids into previous from public.managed_visit_requests where appointment_id=a.id;
  if a.status='cancelled' then
    -- Rebooking validates the recorded cancellation, refund and ownership under
    -- the same appointment lock. Make the authorised route available to it first.
    update public.managed_visit_itinerary_changes set accepted_by=auth.uid(),accepted_at=now() where id=offer;
  end if;
  update public.managed_visit_requests set property_ids=change.revised_properties,
    quoted_fee_paise=change.revised_fee_paise,quote_status='priced',
    grouping_reviewed_at=now(),grouping_reviewed_by=change.offered_by,grouping_reason=change.reason
    where appointment_id=a.id;
  delete from public.managed_visit_stops where appointment_id=a.id;
  insert into public.managed_visit_stops(appointment_id,property_id,position,property_reference,listing_title,locality,distance_km,quoted_fee_paise)
    select a.id,(snapshot->>'id')::uuid,position,snapshot->>'reference',snapshot->>'title',snapshot->>'locality',
      (snapshot->>'distance')::numeric,(snapshot->>'individual_fee')::integer
    from jsonb_array_elements(change.revised_snapshot) with ordinality as x(snapshot,position);
  if a.status='cancelled' then
    perform public.request_managed_visit_rebooking(a.id,a.version);
  end if;
  update public.appointments set property_id=anchor.id,seller=anchor.seller_user_id,
    seller_confirmation=null,buyer_confirmation=null,version=gen_random_uuid() where id=a.id;
  update public.site_visits set property_id=anchor.id where id=a.visit_id;
  update public.managed_visit_itinerary_changes set accepted_by=auth.uid(),accepted_at=now() where id=offer;
  insert into public.appointment_events(appointment_id,actor_id,actor_role,action,details)
    values(a.id,auth.uid(),'buyer','managed_itinerary_accepted',
      jsonb_build_object('offer',offer,'prior_properties',previous,'fee_paise',fee_paise));
end;
$function$;

CREATE OR REPLACE FUNCTION public.accept_owner_listing_terms(version text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare cfg public.visit_operations_settings;
begin
  if not public.has_active_customer_role('owner') then raise exception 'Owner account required';end if;
  select * into strict cfg from public.visit_operations_settings where id=1 for share;
  if version is null or version is distinct from cfg.owner_terms_version
  then raise exception 'Review the current Owner agreement';end if;
  insert into public.owner_listing_acknowledgements(owner_id,terms_version,terms_text)
    values(auth.uid(),cfg.owner_terms_version,cfg.owner_terms) on conflict (owner_id,terms_version) do nothing;
end;
$function$;

CREATE OR REPLACE FUNCTION public.accept_owner_photoshoot_charge(appointment uuid, quote_version uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare cfg public.visit_operations_settings; booking public.appointments; due_at timestamptz;
begin
  if not public.has_active_customer_role('owner') then raise exception 'Owner account required';end if;
  select * into strict booking from public.appointments where id=appointment and seller=auth.uid() for update;
  if booking.status not in ('proposed','awaiting_confirmation') or lower(booking.slot)<=now() or booking.slot is null
  then raise exception 'Wait for a current photoshoot schedule proposal';end if;
  select * into strict cfg from public.visit_operations_settings where id=1 for share;
  if coalesce(cfg.upi_id,'') !~ '^[A-Za-z0-9._-]{2,128}@[A-Za-z0-9.-]{2,64}$' or coalesce(length(trim(cfg.upi_display_name)),0)<2
  then raise exception 'Photoshoot payment details are not configured';end if;
  due_at:=least(now()+interval '2 hours',lower(booking.slot));
  update public.owner_photoshoot_charges set accepted_at=now(),state='awaiting_payment',deadline=due_at,
    upi_id=cfg.upi_id,payee_name=cfg.upi_display_name,qr_object=cfg.upi_qr_object
    where appointment_id=appointment and version=quote_version and state='offered';
  if not found then raise exception 'Review the latest photoshoot quote';end if;
  perform public.release_expired_operational_holds();
  insert into public.operational_calendar_reservations(appointment_id,provisional_slot,provisional_until)
    values(appointment,public.operational_calendar_range(booking.slot,cfg.travel_buffer_minutes),due_at)
    on conflict(appointment_id) do update
      set provisional_slot=excluded.provisional_slot,provisional_until=excluded.provisional_until;
  insert into public.appointment_events(appointment_id,actor_id,actor_role,action)
    values(appointment,auth.uid(),'seller','photoshoot_quote_accepted');
end;
$function$;

CREATE OR REPLACE FUNCTION public.authenticated_concierge_review_photo_paths(review uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select coalesce((select jsonb_agg(jsonb_build_object('path', x.path,
    'category', coalesce((select m->>'category' from jsonb_array_elements(p.photo_metadata) m where m->>'path'=x.path limit 1),'Other'))
    order by x.pos) from unnest(p.photos) with ordinality x(path,pos)), '[]'::jsonb)
  from public.concierge_listing_reviews l join public.properties p on p.id=l.property_id
  where l.id=review and l.revoked_at is null and l.expires_at>now()
    and p.status='draft' and p.deleted_at is null and l.content_hash=public.concierge_listing_hash(p)
    and l.media_hash=public.concierge_review_media_hash(p.id)
    and (public.is_admin() or (public.has_active_customer_role('owner') and p.seller_user_id=auth.uid()))
$function$;

CREATE OR REPLACE FUNCTION public.authenticated_concierge_review_walkthrough_paths(review uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select coalesce((select jsonb_agg(jsonb_build_object('path',w.object_path,'status',w.status,'duration_ms',w.duration_ms) order by w.created_at desc)
    from public.property_walkthroughs w where w.property_id=p.id and w.status in ('pending','approved')), '[]'::jsonb)
  from public.concierge_listing_reviews l join public.properties p on p.id=l.property_id
  where l.id=review and l.revoked_at is null and l.expires_at>now()
    and p.status='draft' and p.deleted_at is null and l.content_hash=public.concierge_listing_hash(p)
    and l.media_hash=public.concierge_review_media_hash(p.id)
    and (public.is_admin() or (public.has_active_customer_role('owner') and p.seller_user_id=auth.uid()))
$function$;

CREATE OR REPLACE FUNCTION public.bind_blank_form_receipt_internal(form_id uuid, invite_token text, receipt_id uuid, receipt_secret text, reference text, automatic boolean)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare invite public.blank_form_invites; rid uuid; ref text; received timestamptz;
  invitation_hash bytea:=public.concierge_token_hash(invite_token);
  receipt_hash bytea:=public.concierge_token_hash(receipt_secret);
begin
  if automatic is null then return false;end if;
  if automatic then
    if invitation_hash is null or receipt_id is null or public.is_admin() or public.customer_kind()='locked'
      then return false;end if;
  elsif not public.is_admin() then return false;
  end if;
  select * into invite from public.blank_form_invites b where b.id=form_id for update;
  if not found then return false;end if;
  if automatic and (invite.revoked_at is not null or invite.expires_at<=now() or invite.token_hash<>invitation_hash)
    then return false;end if;

  if invite.kind='blank_seeker' then
    select r.id,r.reference,r.created_at into rid,ref,received
      from public.concierge_requirements r join public.concierge_contacts c on c.id=r.contact_id
      where r.created_at>=invite.created_at and c.phone=invite.recipient_phone and (
        (automatic and r.id=receipt_id and receipt_hash is not null and r.guest_secret_hash=receipt_hash)
        or (not automatic and upper(r.reference)=upper(trim($5))));
  elsif invite.kind='blank_service' then
    select r.id,r.reference,r.created_at into rid,ref,received
      from public.concierge_service_requests r join public.concierge_contacts c on c.id=r.contact_id
      where r.created_at>=invite.created_at and c.phone=invite.recipient_phone and (
        (automatic and r.id=receipt_id and receipt_hash is not null and r.token_hash=receipt_hash)
        or (not automatic and upper(r.reference)=upper(trim($5))));
  elsif invite.kind='blank_owner' then
    select a.id,a.ref_code,a.created_at into rid,ref,received from public.seller_applications a
      where a.created_at>=invite.created_at and public.concierge_phone(a.owner_phone)=invite.recipient_phone and (
        (automatic and a.id=receipt_id and auth.uid() is not null and public.has_active_customer_role('owner') and a.owner_user_id=auth.uid())
        or (not automatic and upper(a.ref_code)=upper(trim($5))));
  end if;
  if rid is null then return false;end if;
  if invite.record_id is not null then return invite.record_id=rid;end if;
  update public.blank_form_invites b set record_id=rid,reference=ref,responded_at=received,responded_by=auth.uid()
    where b.id=invite.id;
  return true;
exception when unique_violation then
  -- A receipt may belong to only one recipient invitation of this kind.
  return false;
end;
$function$;

CREATE OR REPLACE FUNCTION public.can_access_visit_payment_evidence(object_name text, access_mode text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select exists (
    select 1 from public.managed_visit_payments p
    join public.managed_visit_acceptances a on a.id=p.acceptance_id
    join public.appointments ap on ap.id=p.appointment_id
    where split_part(object_name,'/',1)=a.buyer_id::text
      and split_part(object_name,'/',2)=p.acceptance_id::text
      and object_name ~ '^[a-f0-9-]{36}/[a-f0-9-]{36}/[a-f0-9-]{36}[.](png|jpg|webp)$'
      and (
        (access_mode='read' and object_name=p.screenshot_object and
          (public.is_admin() or (public.has_active_customer_role('seeker') and a.buyer_id=auth.uid())))
        or (public.has_active_customer_role('seeker') and a.buyer_id=auth.uid() and (
          (access_mode='upload' and p.state='awaiting_payment' and a.invalidated_at is null
            and ap.status in ('proposed','awaiting_confirmation') and ap.slot=a.proposal_slot
            and lower(ap.slot)>now())
          or (access_mode in ('read','remove') and p.screenshot_object is distinct from object_name)
        ))
      )
  );
$function$;

CREATE OR REPLACE FUNCTION public.can_attach_concierge_review_photo(review uuid, token text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select exists (
    select 1 from public.concierge_listing_reviews l
    join public.properties p on p.id=l.property_id
    where l.id=review and l.revoked_at is null and l.expires_at>now()
      and l.status='awaiting_owner'
      and (l.token_hash=public.concierge_token_hash(token)
        or (token is null and public.has_active_customer_role('owner') and p.seller_user_id=auth.uid()))
      and l.media_hash=public.concierge_review_media_hash(p.id)
      and l.owner_contact_id=p.seller_contact_id
      and p.status='draft' and p.deleted_at is null
      and l.content_hash=public.concierge_listing_hash(p) and cardinality(p.photos)<8
      and exists(select 1 from storage.buckets b where b.id='property-photos' and not b.public)
  )
$function$;

CREATE OR REPLACE FUNCTION public.can_attach_concierge_review_walkthrough(review uuid, expected_revision integer)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select exists(select 1 from public.concierge_listing_reviews l join public.properties p on p.id=l.property_id
    where l.id=review and l.status='awaiting_owner' and l.revoked_at is null and l.expires_at>now()
      and p.status='draft' and p.deleted_at is null and p.seller_user_id=auth.uid()
      and public.has_active_customer_role('owner') and l.content_revision=expected_revision
      and l.owner_contact_id=p.seller_contact_id and l.content_hash=public.concierge_listing_hash(p)
      and l.media_hash=public.concierge_review_media_hash(p.id))
$function$;

CREATE OR REPLACE FUNCTION public.can_read_visit_payment_qr(object_name text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select public.is_admin() or (
    public.has_active_customer_role('seeker') and exists(
      select 1 from public.managed_visit_payments p join public.managed_visit_acceptances a on a.id=p.acceptance_id
      where p.qr_object=object_name and p.state='awaiting_payment' and p.deadline>now()
        and a.buyer_id=auth.uid() and a.invalidated_at is null
    )
  ) or (
    public.has_active_customer_role('owner') and exists(
      select 1 from public.owner_photoshoot_charges c join public.appointments a on a.id=c.appointment_id
      where c.qr_object=object_name and c.state='awaiting_payment' and c.deadline>now()
        and a.seller=auth.uid()
    )
  );
$function$;

CREATE OR REPLACE FUNCTION public.can_submit_walkthrough(property uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select exists(select 1 from public.properties p where p.id=property and p.deleted_at is null
    and p.status in ('draft','published') and
      (public.is_admin() or (public.has_active_customer_role('owner') and p.seller_user_id=auth.uid())));
$function$;

CREATE OR REPLACE FUNCTION public.concierge_appointment_view(appointment uuid, token text DEFAULT NULL::text, access_secret text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 select jsonb_build_object('version',a.version,'status',a.status,'grouped',a.guided_group_id is not null,
 'ready',case when a.guided_group_id is not null then a.status='scheduled' else public.managed_visit_access_ready(a.id) end,
 'can_respond',a.guided_group_id is not null or c.verified_at is not null or (a.buyer=auth.uid() and public.has_active_customer_role('seeker')),
 'confirmed',a.status='scheduled' or coalesce(a.buyer_confirmation in ('manual','account'),false),
 'starts_at',case when a.guided_group_id is not null or a.status in ('scheduled','completed') or public.managed_visit_access_ready(a.id) then lower(a.slot) end,
 'meeting_point',case when a.status in ('scheduled','completed') then cfg.origin_label end,
 'itinerary',case when a.guided_group_id is not null or a.status in ('scheduled','completed') or public.managed_visit_access_ready(a.id)
 then (select jsonb_agg(jsonb_build_object('title',s.listing_title,'time',lower(s.access_slot)) order by s.position) from public.managed_visit_stops s where s.appointment_id=a.id)
 else '[]'::jsonb end)
 from public.appointments a join public.concierge_visit_selections v on v.appointment_id=a.id
 join public.concierge_requirements r on r.id=v.requirement_id join public.concierge_contacts c on c.id=r.contact_id
 cross join public.visit_operations_settings cfg where a.id=appointment and cfg.id=1 and public.concierge_appointment_access(appointment,token,access_secret)
$function$;

CREATE OR REPLACE FUNCTION public.concierge_service_payer(quote uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select exists(select 1 from public.concierge_service_quotes q
    join public.owner_service_requests s on s.id=q.line_id
    join public.concierge_service_requests r on r.id=s.concierge_request_id
    join public.concierge_contacts c on c.id=r.contact_id
    where q.id=quote and q.status='accepted' and (
      (public.is_admin() and c.verified_at is not null)
      or (public.has_active_customer_role('owner') and s.owner_id=auth.uid() and c.account_id=auth.uid())))
$function$;

CREATE OR REPLACE FUNCTION public.create_listing_photoshoot_request()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if new.details->>'media_plan'='nimra_photoshoot' and new.owner_user_id=auth.uid()
    and public.has_active_customer_role('owner') then
    insert into public.photo_shoots(application_id,contact_name,contact_phone,charge,notes)
      values(new.id,new.owner_name,new.owner_phone,999,'Professional photoshoot requested with listing submission');
  end if;
  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION public.current_managed_visit_itinerary_change(appointment uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select jsonb_build_object('offer',c.id,'properties',c.revised_snapshot,'before_paise',c.previous_fee_paise,
    'charge_paise',c.revised_fee_paise,'note',c.reason)
  from public.managed_visit_itinerary_changes c
  join public.appointments a on a.id=c.appointment_id and a.version=c.appointment_version
  join public.managed_visit_requests r on r.appointment_id=a.id
  where c.appointment_id=appointment and c.accepted_at is null and c.replaced_at is null and
    (public.is_admin() or (public.has_active_customer_role('seeker') and r.buyer_id=auth.uid()));
$function$;

CREATE OR REPLACE FUNCTION public.customer_cancel_guided_visit(appointment uuid, token text DEFAULT NULL::text, access_secret text DEFAULT NULL::text, reason text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare a public.appointments;
begin
 if public.is_admin() or length(trim(coalesce(reason,'')))<3 then raise exception 'Enter a cancellation reason';end if;
 perform pg_advisory_xact_lock(hashtext('nimra-guided-group-calendar'));
 select * into strict a from public.appointments x where x.id=appointment and x.guided_group_id is not null for update;
 if not(public.concierge_appointment_access(appointment,token,access_secret) or (public.has_active_customer_role('seeker') and a.buyer=auth.uid()))
 or a.status not in ('requested','scheduled') or lower(a.slot)<=now()
 then raise exception 'This visit is not available to cancel';end if;
 perform set_config('nimra.guided_visit_operation','yes',true);
 update public.appointments set status='cancelled',retained_slot=null,cancellation_reason=left(reason,1000),cancelled_at=now(),cancelled_by=auth.uid(),version=gen_random_uuid() where id=a.id;
 update public.site_visits set status='cancelled' where id=a.visit_id;
 insert into public.appointment_events(appointment_id,actor_id,actor_role,action,details)
 values(a.id,auth.uid(),'buyer','guided_visit_cancel',jsonb_build_object('reason',left(reason,1000)));
end;
$function$;

CREATE OR REPLACE FUNCTION public.edit_concierge_listing_review(review uuid, token text, patch jsonb, notes text DEFAULT ''::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare original public.properties; updated public.properties; r public.concierge_listing_reviews; entry record; fields text;
begin
  if patch is null or jsonb_typeof(patch)<>'object' or patch='{}'::jsonb
    or pg_column_size(patch)>12000 or length(coalesce(notes,''))>1000
  then raise exception 'Provide valid edits to the current draft';end if;
  for entry in select key,value from jsonb_each(patch) loop
    if entry.key in ('price','carpet_area','builtup_area','maintenance','deposit') then
      if (entry.key='price' and jsonb_typeof(entry.value)<>'number')
        or (entry.key<>'price' and jsonb_typeof(entry.value) not in ('number','null'))
      then raise exception 'Enter valid numeric details';end if;
      if jsonb_typeof(entry.value)='number' and ((entry.value #>> '{}')::numeric<0 or (entry.value #>> '{}')::numeric>100000000000)
      then raise exception 'Enter a valid amount or area';end if;
    elsif entry.key in ('title','locality','description','bhk','furnishing','parking','possession_status') then
      if jsonb_typeof(entry.value) not in ('string','null') then raise exception 'Enter valid property details';end if;
      if entry.key in ('title','locality') and (jsonb_typeof(entry.value)<>'string' or length(trim(entry.value #>> '{}'))<2)
      then raise exception 'Title and locality are required';end if;
      if length(entry.value #>> '{}') > (case when entry.key='description' then 3000 when entry.key='title' then 120 else 150 end)
      then raise exception 'Property detail is too long';end if;
    elsif entry.key='amenities' then
      if jsonb_typeof(entry.value)<>'array' then raise exception 'Enter amenities as a list';end if;
      if jsonb_array_length(entry.value)>40 or exists(select 1 from jsonb_array_elements(entry.value) e where jsonb_typeof(e)<>'string' or length(e #>> '{}')>100)
      then raise exception 'Provide a valid amenities list';end if;
    else raise exception 'This detail cannot be modified through the private review';end if;
  end loop;
  select p.* into strict original from public.properties p join public.concierge_listing_reviews l on l.property_id=p.id
    where l.id=review for update of p;
  select * into strict r from public.concierge_listing_reviews l where l.id=review for update;
  if r.revoked_at is not null or r.expires_at<=now() or original.status<>'draft' or original.deleted_at is not null
    or r.status<>'awaiting_owner' or r.content_hash<>public.concierge_listing_hash(original)
    or public.customer_kind() in ('locked','admin')
    or not coalesce(r.token_hash=public.concierge_token_hash(token)
      or (public.has_active_customer_role('owner') and original.seller_user_id=auth.uid()),false)
  then raise exception 'Open the latest private review link';end if;
  update public.properties p set
    title=case when patch?'title' then trim(patch->>'title') else p.title end,
    locality=case when patch?'locality' then trim(patch->>'locality') else p.locality end,
    latitude=case when patch?'locality' and trim(patch->>'locality') is distinct from p.locality then null else p.latitude end,
    longitude=case when patch?'locality' and trim(patch->>'locality') is distinct from p.locality then null else p.longitude end,
    price=case when patch?'price' then (patch->>'price')::numeric else p.price end,
    bhk=case when patch?'bhk' then nullif(trim(patch->>'bhk'),'') else p.bhk end,
    description=case when patch?'description' then nullif(trim(patch->>'description'),'') else p.description end,
    carpet_area=case when patch?'carpet_area' then (patch->>'carpet_area')::numeric else p.carpet_area end,
    builtup_area=case when patch?'builtup_area' then (patch->>'builtup_area')::numeric else p.builtup_area end,
    maintenance=case when patch?'maintenance' then (patch->>'maintenance')::numeric else p.maintenance end,
    deposit=case when patch?'deposit' then (patch->>'deposit')::numeric else p.deposit end,
    furnishing=case when patch?'furnishing' then nullif(trim(patch->>'furnishing'),'') else p.furnishing end,
    parking=case when patch?'parking' then nullif(trim(patch->>'parking'),'') else p.parking end,
    possession_status=case when patch?'possession_status' then nullif(trim(patch->>'possession_status'),'') else p.possession_status end,
    amenities=case when patch?'amenities' then array(select jsonb_array_elements_text(patch->'amenities')) else p.amenities end
  where p.id=original.id returning p.* into updated;
  select string_agg(replace(key,'_',' '),', ' order by key) into fields from jsonb_object_keys(patch) as k(key);
  update public.concierge_listing_reviews l set status='changes_requested',
    snapshot=public.concierge_listing_snapshot(updated),content_hash=public.concierge_listing_hash(updated),
    corrections=left('Owner updated draft fields: '||fields||'. '||coalesce(notes,''),2000),responded_at=now()
  where l.id=review;
end;
$function$;

CREATE OR REPLACE FUNCTION public.link_guided_visit_seeker(req_id uuid, collection_id uuid, link_token text, access_secret text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare req public.concierge_requirements; contact public.concierge_contacts; buyer public.buyer_profiles; target uuid;
begin
 if not public.has_active_customer_role('seeker') or auth.uid() is null then raise exception 'Seeker account required';end if;
 select * into strict buyer from public.buyer_profiles where user_id=auth.uid();
 if nullif(trim(buyer.email),'') is null or public.concierge_phone(buyer.phone) is null then raise exception 'Complete your Seeker profile';end if;
 select * into strict req from public.concierge_requirements where id=req_id for update;
 select * into strict contact from public.concierge_contacts where id=req.contact_id for share;
 if contact.account_id=auth.uid() then return;end if;
 if contact.account_id is not null or contact.owner_contact_id is not null or
 not (public.concierge_can_read(req_id,access_secret) or exists (
 select 1 from public.concierge_collections c where c.id=collection_id and c.requirement_id=req_id and public.concierge_collection_access(c.id,link_token,access_secret)))
 then raise exception 'Open your own private request or collection';end if;
 if contact.phone is distinct from public.concierge_phone(buyer.phone) or
 (nullif(trim(contact.email),'') is not null and lower(trim(contact.email)) is distinct from lower(trim(buyer.email)))
 then raise exception 'Sign in with matching contact details';end if;
 insert into public.concierge_contacts as c(account_id,full_name,phone,email,contact_via)
 values(auth.uid(),buyer.full_name,public.concierge_phone(buyer.phone),buyer.email,'website')
 on conflict(account_id) do update set updated_at=now() returning c.id into target;
 if not exists(select 1 from public.concierge_contacts c where c.id=target and c.phone=public.concierge_phone(buyer.phone) and (c.email is null or lower(trim(c.email))=lower(trim(buyer.email)))) then
   raise exception 'Sign in with matching contact details';end if;
 -- Only the proven requirement moves to the account. Other guest requests and
 -- all historical visit rows remain unchanged, and original contact is retained.
 update public.concierge_requirements set contact_id=target,
 linked_from_contact_id=coalesce(linked_from_contact_id,contact.id),updated_at=now() where id=req_id;
end;$function$;

CREATE OR REPLACE FUNCTION public.lock_concierge_review_revision(review uuid, token text, expected_revision integer)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare p public.properties; r public.concierge_listing_reviews;
begin
  select p0.* into strict p from public.properties p0 join public.concierge_listing_reviews l on p0.id=l.property_id where l.id=review for update of p0;
  select * into strict r from public.concierge_listing_reviews l where l.id=review for update;
  if r.revoked_at is not null or r.expires_at<=now() or r.status<>'awaiting_owner' or p.status<>'draft' or p.deleted_at is not null
    or not coalesce(r.token_hash=public.concierge_token_hash(token) or (public.has_active_customer_role('owner') and p.seller_user_id=auth.uid()),false)
  then raise exception 'Open your current private review link'; end if;
  if expected_revision is null or expected_revision<>r.content_revision or r.content_hash<>public.concierge_listing_hash(p)
    or r.media_hash<>public.concierge_review_media_hash(p.id) or r.owner_contact_id is distinct from p.seller_contact_id
  then raise exception 'Draft updated. Refresh the same private review link before continuing.'; end if;
end;
$function$;

CREATE OR REPLACE FUNCTION public.managed_visit_cancellation_status(appointment uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select jsonb_build_object(
    'travel_started_at',o.travel_started_at,'cancelled_at',o.cancelled_at,'outcome',o.policy_outcome,
    'complimentary_rebooking_used',exists(
      select 1 from public.managed_visit_rebookings q where q.appointment_id=r.appointment_id
        and q.policy='complimentary_reschedule'),
    'can_rebook',coalesce(a.status='cancelled' and o.cancelled_at is not null
      and o.policy_outcome in ('refund_or_reschedule','complimentary_reschedule')
      and not (o.policy_outcome='complimentary_reschedule' and exists(
        select 1 from public.managed_visit_rebookings q where q.appointment_id=r.appointment_id
          and q.policy='complimentary_reschedule'))
      and not exists(select 1 from public.managed_visit_stops st join public.properties p on p.id=st.property_id
        where st.appointment_id=r.appointment_id and (p.status<>'published' or p.deleted_at is not null))
      and not exists(select 1 from public.managed_visit_payments p
        left join public.managed_visit_refunds f on f.payment_acceptance_id=p.acceptance_id
        where p.appointment_id=r.appointment_id
          and (p.state in ('late_review','pending_verification') or f.status='completed')),false),
    'refunds',coalesce((select jsonb_agg(jsonb_build_object(
      'acceptance',f.payment_acceptance_id,'amount_paise',f.amount_paise,'status',f.status,
      'completed_at',f.completed_at))
      from public.managed_visit_refunds f join public.managed_visit_payments p
        on p.acceptance_id=f.payment_acceptance_id where p.appointment_id=r.appointment_id),'[]'::jsonb))
  from public.managed_visit_requests r
  join public.appointments a on a.id=r.appointment_id
  left join public.managed_visit_outcomes o on o.appointment_id=r.appointment_id
  where r.appointment_id=appointment
    and (public.is_admin() or (public.has_active_customer_role('seeker') and r.buyer_id=auth.uid()));
$function$;

CREATE OR REPLACE FUNCTION public.managed_visit_payment_status_base(appointment uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select jsonb_build_object(
    'acceptance_id',p.acceptance_id,'amount_paise',p.amount_paise,'deadline',p.deadline,
    'state',case when p.state='awaiting_payment' and p.deadline<=now() then 'expired'
      when p.state='awaiting_payment' and a.invalidated_at is not null then 'superseded' else p.state end,
    'upi_id',case when p.state='awaiting_payment' and p.deadline>now() and a.invalidated_at is null then p.upi_id end,
    'payee_name',p.payee_name,'qr_object',case when p.deadline>now() and a.invalidated_at is null then p.qr_object end,
    'instructions',case when p.deadline>now() and a.invalidated_at is null then p.instructions end,
    'submitted_reference',p.submitted_reference,'booking_reference',v.ref_code,'verified_at',p.verified_at
  )
  from public.managed_visit_acceptances a
  left join public.managed_visit_payment_transfers t on t.acceptance_id=a.id
  join public.managed_visit_payments p on p.acceptance_id=coalesce(t.payment_acceptance_id,a.id)
  join public.appointments ap on ap.id=p.appointment_id
  left join public.site_visits v on v.id=ap.visit_id
  where p.appointment_id=appointment and
    (public.is_admin() or (public.has_active_customer_role('seeker') and a.buyer_id=auth.uid()))
  order by a.accepted_at desc,a.id desc limit 1;
$function$;

CREATE OR REPLACE FUNCTION public.managed_visit_terms(appointment uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select jsonb_build_object('version',s.seeker_terms_version,'text',s.seeker_terms,
    'fee_paise',r.quoted_fee_paise,'proposal_version',a.version)
  from public.managed_visit_requests r
  join public.appointments a on a.id=r.appointment_id
  cross join public.visit_operations_settings s
  where r.appointment_id=appointment and not r.free_guided_visit and s.id=1
    and s.seeker_terms_version is not null and s.seeker_terms is not null
    and a.status in ('proposed','awaiting_confirmation') and lower(a.slot)>now()
    and r.quote_status='priced'
    and (public.is_admin() or (public.has_active_customer_role('seeker') and r.buyer_id=auth.uid()
      and public.managed_visit_access_ready(appointment)));
$function$;

CREATE OR REPLACE FUNCTION public.my_current_property_review(property uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select jsonb_build_object('id',r.id,'status',r.status,
    'available',r.expires_at>now() and r.content_hash=public.concierge_listing_hash(p)
      and r.media_hash=public.concierge_review_media_hash(p.id) and r.owner_contact_id=p.seller_contact_id)
  from public.properties p join public.concierge_listing_reviews r on r.property_id=p.id
  where p.id=property and p.seller_user_id=auth.uid() and public.has_active_customer_role('owner')
    and p.status='draft' and p.deleted_at is null and r.revoked_at is null
  order by r.version desc limit 1
$function$;

CREATE OR REPLACE FUNCTION public.my_enquiries()
 RETURNS TABLE(id uuid, property_ref text, title text, kind text, status text, message text, created_at timestamp with time zone)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 select e.id,e.property_ref,p.title,e.kind,e.status,e.message,e.created_at from public.enquiries e left join public.properties p on p.id=e.property_id and p.status='published'
 where e.buyer_id=auth.uid() and public.has_active_customer_role('seeker') order by e.created_at desc
$function$;

CREATE OR REPLACE FUNCTION public.my_listings()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 select coalesce(jsonb_agg(public.revision_fields(p)||jsonb_build_object(
 'id',p.id,'ref_code',p.ref_code,'slug',p.slug,'status',p.status,'interest_count',p.interest_count,
 'application_id',p.application_id,'city',p.city,'updated_at',p.updated_at,
 'revision',case when r.property_id is not null then jsonb_build_object(
 'status',r.status,'remarks',r.remarks,'version',r.version,'proposal',case when r.status<>'approved' then r.proposal end,
 'stale',r.status<>'approved' and (r.baseline<>public.revision_fields(p) and r.baseline<>(public.revision_fields(p) - array['facing','furnishing','floor_number','total_floors','property_age','possession_status']))) end)
 order by p.created_at desc),'[]'::jsonb)
 from public.properties p left join public.listing_revisions r on r.property_id=p.id
 where p.seller_user_id=auth.uid() and public.has_active_customer_role('owner') and p.deleted_at is null
$function$;

CREATE OR REPLACE FUNCTION public.my_visit_brokerage()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 select case when public.has_active_customer_role('seeker') then coalesce(jsonb_agg(jsonb_build_object('reference',s.reference,'property_reference',s.property_reference,'kind',s.transaction_kind,'closed_at',s.closed_at,'fee',s.seeker_fee_paise,'visit_adjustment',s.adjustment_paise,'paid',(select coalesce(sum(r.amount_paise),0) from public.brokerage_receipts r where r.settlement_id=s.id and r.payer='seeker'),'cancelled_after_closure_at',d.post_closure_cancelled_at,'refund_reviewed',f.deal_id is not null,'refund_due',coalesce(f.approved_refund_paise,0),'refund_paid',case when f.refunded_at is not null then f.approved_refund_paise else 0 end) order by s.closed_at desc),'[]'::jsonb) end
 from public.brokerage_settlements s left join public.concierge_deals d on d.id=s.concierge_deal_id left join public.concierge_token_refund_reviews f on f.deal_id=d.id and f.party='seeker' where s.seeker_id=auth.uid();
$function$;

CREATE OR REPLACE FUNCTION public.notify_seller_availability()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if public.has_active_customer_role('owner') then
    perform public.emit_admin_notification(
      'seller_availability:' || new.id || ':' || new.updated_at,
      'seller_availability_changed', 'property', new.id,
      'Seller visit availability changed',
      coalesce(new.ref_code, 'A property') || ' has new seller visit preferences.'
    );
  end if;
  return new;
end $function$;

CREATE OR REPLACE FUNCTION public.open_concierge_listing_review(review uuid, token text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select jsonb_build_object('id',l.id,'version',l.version,'revision',l.content_revision,'status',l.status,'listing',public.concierge_listing_snapshot(p))
  from public.concierge_listing_reviews l join public.properties p on p.id=l.property_id
  where l.id=review and l.revoked_at is null and l.expires_at>now()
    and p.status='draft' and p.deleted_at is null and l.content_hash=public.concierge_listing_hash(p)
    and l.media_hash=public.concierge_review_media_hash(p.id)
    and public.customer_kind()<>'locked'
    and (public.is_admin() or (public.has_active_customer_role('owner') and p.seller_user_id=auth.uid())
      or l.token_hash=public.concierge_token_hash(token))
$function$;

CREATE OR REPLACE FUNCTION public.owner_listing_photo_visible(object_path text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select public.has_active_customer_role('owner') and (
    exists(select 1 from public.properties p where p.seller_user_id=auth.uid() and p.deleted_at is null and object_path=any(p.photos))
    or exists(select 1 from public.seller_applications a where a.owner_user_id=auth.uid() and object_path=any(a.photo_paths)))
$function$;

CREATE OR REPLACE FUNCTION public.owner_photoshoot_checkout(appointment uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select jsonb_build_object('version',c.version,'state',
    case when c.state='awaiting_payment' and c.deadline<=now() then 'expired' else c.state end,
    'base_paise',c.base_paise,'travel_paise',c.travel_paise,'note',c.quoted_note,'deadline',c.deadline,
    'upi_id',case when c.state='awaiting_payment' and c.deadline>now() then c.upi_id end,
    'payee_name',c.payee_name,
    'qr_object',case when c.state='awaiting_payment' and c.deadline>now() then c.qr_object end,
    'reference',c.transaction_reference,'booking_reference',shoot.ref_code)
  from public.owner_photoshoot_charges c join public.appointments a on a.id=c.appointment_id
  join public.photo_shoots shoot on shoot.id=c.shoot_id
  where c.appointment_id=appointment
    and (public.is_admin() or (public.has_active_customer_role('owner') and a.seller=auth.uid()));
$function$;

CREATE OR REPLACE FUNCTION public.owner_portfolio_activity()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select coalesce(jsonb_object_agg(p.id::text,jsonb_build_object(
    'views',(select count(*) from public.property_events e where e.property_id=p.id and e.action='view'),
    'completed_visits',(select count(*) from public.concierge_stop_outcomes s join public.appointments a on a.id=s.appointment_id
      where s.property_id=p.id and s.outcome='visited' and a.status='completed')
  )), '{}'::jsonb)
  from public.properties p where public.has_active_customer_role('owner') and p.seller_user_id=auth.uid() and p.deleted_at is null
$function$;

CREATE OR REPLACE FUNCTION public.owner_workspace_agenda(property uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 with owned as (
   select p.id,p.title from public.properties p
   where p.seller_user_id=auth.uid() and p.deleted_at is null
     and (property is null or p.id=property) and public.has_active_customer_role('owner')
 ), events as (
   select a.id, a.kind, a.status, lower(a.slot) as starts_at, p.id as property_id,
     coalesce(p.title, case when a.kind='shoot' then 'Professional photoshoot' else 'Property service' end) as title
   from public.appointments a left join owned p on p.id=a.property_id
   where public.has_active_customer_role('owner') and a.seller=auth.uid() and (property is null or p.id is not null)
     and a.kind in ('visit','shoot','assistance')
     and not exists(select 1 from public.managed_visit_stops s where s.appointment_id=a.id)
   union all
   select a.id,'visit',a.status,lower(s.access_slot),p.id,p.title
   from public.managed_visit_stops s join owned p on p.id=s.property_id
   join public.appointments a on a.id=s.appointment_id
 ), upcoming as (
   select distinct on (id,property_id) * from events
   where status in ('scheduled','proposed','awaiting_confirmation','reschedule_requested')
     and (starts_at is null or starts_at>=now())
   order by id,property_id,starts_at
 ), recent as (
   select * from upcoming order by starts_at nulls last,id,property_id limit 20
 )
 select coalesce(jsonb_agg(to_jsonb(recent) order by starts_at nulls last,id,property_id),'[]')
 from recent
$function$;

CREATE OR REPLACE FUNCTION public.property_activity(pid uuid, event_type text DEFAULT NULL::text, token uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare p public.properties; staff boolean;
begin
 select * into strict p from public.properties where id=pid and deleted_at is null;
 staff:=public.is_admin() or coalesce(p.seller_user_id=auth.uid() and public.has_active_customer_role('owner'),false);
 if p.status<>'published' and not staff then raise exception 'Unavailable';end if;
 if event_type in ('view','share') and token is not null and p.status='published'
   and p.slug not like 'demo-%' and not staff and public.customer_kind()<>'locked' then
   insert into public.property_events(property_id,action,event_key,viewer_account_id)
     values(pid,event_type,token,case when event_type='view' and public.has_active_customer_role('seeker') then auth.uid() end)
     on conflict do nothing;
 end if;
 return jsonb_build_object('views',(select count(*) from public.property_events where property_id=pid and action='view'),
   'interests',p.interest_count)||case when staff then jsonb_build_object(
   'shares',(select count(*) from public.property_events where property_id=pid and action='share'),
   'saved',(select count(*) from public.buyer_favourites where property_id=pid),
   'enquiries',(select count(*) from public.enquiries where property_id=pid and kind='enquiry'),
   'signed_in_viewers',(select count(distinct viewer_account_id) from public.property_events where property_id=pid and action='view'),
   'confirmed_visits',(select count(distinct a.id) from public.appointments a where a.kind='visit'
     and a.status='scheduled' and lower(a.slot)>now() and (a.property_id=pid or exists(
       select 1 from public.managed_visit_stops s where s.appointment_id=a.id and s.property_id=pid))),
   'visited_stops',(select count(*) from public.concierge_stop_outcomes s
     join public.appointments a on a.id=s.appointment_id where s.property_id=pid
     and s.outcome='visited' and a.status='completed'),
   'active_deals',(select count(*) from public.concierge_deals where property_id=pid
     and status in ('awaiting_agreement','agreement_recorded')),
   'successful_deals',(select count(*) from public.concierge_deals where property_id=pid and status='closed')
 ) else '{}'::jsonb end;
end
$function$;

CREATE OR REPLACE FUNCTION public.property_walkthrough_review(property uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select coalesce(jsonb_agg(jsonb_build_object('id',w.id,'status',w.status,
    'path',case when public.is_admin() or w.uploaded_by=auth.uid() then w.object_path end,
    'duration_ms',w.duration_ms,'note',w.review_note)
    order by w.created_at desc),'[]'::jsonb)
  from public.property_walkthroughs w
  join public.properties p on p.id=w.property_id
  where p.id=property and w.status in ('approved','pending','rejected') and p.deleted_at is null
    and (public.is_admin() or (public.has_active_customer_role('owner') and p.seller_user_id=auth.uid()));
$function$;

CREATE OR REPLACE FUNCTION public.remove_concierge_review_photo(review uuid, token text, object_path text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare original public.properties; updated public.properties; r public.concierge_listing_reviews;
begin
  select p.* into strict original from public.properties p join public.concierge_listing_reviews l on p.id=l.property_id where l.id=review for update of p;
  select * into strict r from public.concierge_listing_reviews l where l.id=review for update;
  if r.revoked_at is not null or r.expires_at<=now() or r.status<>'awaiting_owner'
    or original.status<>'draft' or original.deleted_at is not null
    or r.content_hash<>public.concierge_listing_hash(original)
    or not coalesce(r.token_hash=public.concierge_token_hash(token)
      or (token is null and public.has_active_customer_role('owner') and original.seller_user_id=auth.uid()),false)
    or not coalesce(object_path=any(original.photos),false)
  then raise exception 'Open the latest private review'; end if;
  update public.properties p set
    photos=array_remove(original.photos,object_path),
    photo_metadata=coalesce((
      select jsonb_agg(
        coalesce((select m from jsonb_array_elements(original.photo_metadata) m where m->>'path'=x.path limit 1),
          jsonb_build_object('path',x.path,'category','Other'))
        || jsonb_build_object('position',x.pos-1,'is_cover',x.pos=1) order by x.pos)
      from unnest(array_remove(original.photos,object_path)) with ordinality x(path,pos)
    ),'[]'::jsonb)
  where p.id=original.id returning p.* into updated;
  update public.concierge_listing_reviews l set content_hash=public.concierge_listing_hash(updated),
    snapshot=public.concierge_listing_snapshot(updated) where l.id=review;
end;
$function$;

CREATE OR REPLACE FUNCTION public.request_free_guided_visit(itinerary uuid[], preferred_date date, preferred_time time without time zone, request_key uuid, remarks text DEFAULT ''::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  customer public.buyer_profiles;
  settings public.visit_operations_settings;
  appointment uuid;
  visit uuid;
  count_stops integer;
  prior public.managed_visit_requests;
  preferred_instant timestamptz;
begin
  if not public.has_active_customer_role('seeker') then raise exception 'Seeker account required'; end if;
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
$function$;

CREATE OR REPLACE FUNCTION public.request_guided_visit_slots(selections jsonb, request_key uuid, remarks text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare customer public.buyer_profiles; prior public.guided_visit_batches; contact uuid; req uuid; item record;
 receipt jsonb:='[]'::jsonb; purpose text;
begin
 if not public.has_active_customer_role('seeker') or request_key is null then raise exception 'Seeker account required';end if;
 if jsonb_typeof(selections) is distinct from 'array' or jsonb_array_length(selections) not between 1 and 3
   or (select count(distinct x->>'property_id') from jsonb_array_elements(selections) x)<>jsonb_array_length(selections)
 then raise exception 'Choose one to three distinct properties';end if;
 perform pg_advisory_xact_lock(hashtext('nimra-guided-group-calendar'));
 select * into strict customer from public.buyer_profiles where user_id=auth.uid();
 select * into prior from public.guided_visit_batches b where b.request_key=request_guided_visit_slots.request_key;
 if found then
  if prior.selections<>selections or not public.concierge_can_read(prior.requirement_id,null) then raise exception 'Request key already used';end if;
  return prior.receipt;
 end if;
 insert into public.concierge_contacts as c(account_id,full_name,phone,email,contact_via)
  values(auth.uid(),customer.full_name,public.concierge_phone(customer.phone),customer.email,'website')
  on conflict(account_id) do update set updated_at=now() returning c.id into contact;
 select p.purpose into strict purpose from public.properties p where p.id=(selections->0->>'property_id')::uuid;
 insert into public.concierge_requirements(contact_id,source,criteria,request_key,guest_secret_hash)
   values(contact,'website',jsonb_build_object('purpose',purpose,'notes',left(coalesce(remarks,''),1000)),gen_random_uuid(),public.concierge_token_hash(replace(gen_random_uuid()::text||gen_random_uuid()::text,'-',''))) returning id into req;
 for item in select (x->>'property_id')::uuid pid,(x->>'date')::date as visit_day,(x->>'time')::time start_time from jsonb_array_elements(selections) x loop
   receipt:=receipt||jsonb_build_array(public.create_guided_visit_participant(req,null,item.pid,item.visit_day,item.start_time,remarks));
 end loop;
 insert into public.guided_visit_batches values(request_key,req,selections,receipt,now());
 return receipt;
end;
$function$;

CREATE OR REPLACE FUNCTION public.request_guided_visit_slots_with_terms(selections jsonb, request_key uuid, remarks text, terms_version text, accepted_terms boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$ declare receipt jsonb; item jsonb;
begin
 perform public.require_nimra_terms(terms_version,accepted_terms,false);
 if not public.has_active_customer_role('seeker') or not exists(select 1 from public.buyer_profiles b where b.user_id=auth.uid()
 and nullif(trim(b.email),'') is not null and b.email ~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$')
 then raise exception 'Complete your Seeker profile with a valid email';end if;
 receipt:=public.request_guided_visit_slots(selections,request_key,remarks);
 for item in select * from jsonb_array_elements(receipt) loop
 if not exists(select 1 from public.nimra_terms_acceptances a where a.record_kind='visit' and a.record_id=(item->>'id')::uuid and a.action='guided_visit_request') then
 perform public.record_nimra_terms('visit',(item->>'id')::uuid,'guided_visit_request',terms_version,accepted_terms,false,'website');end if;
 end loop;return receipt;end;$function$;

CREATE OR REPLACE FUNCTION public.request_managed_visit_rebooking(appointment uuid, appointment_version uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare booking public.appointments; outcome public.managed_visit_outcomes;
begin
  if not public.has_active_customer_role('seeker') then raise exception 'Seeker account required';end if;
  select * into strict booking from public.appointments a where a.id=appointment and a.buyer=auth.uid()
    and a.version=appointment_version and a.status='cancelled' for update;
  select * into strict outcome from public.managed_visit_outcomes o where o.appointment_id=appointment for update;
  if outcome.cancelled_at is null or (outcome.policy_outcome not in ('refund_or_reschedule','complimentary_reschedule')
      and not (outcome.policy_outcome='refund_or_alternative' and exists(
        select 1 from public.managed_visit_itinerary_changes c where c.appointment_id=appointment
          and c.appointment_version=request_managed_visit_rebooking.appointment_version and c.accepted_by=auth.uid() and c.accepted_at is not null)))
    or exists(select 1 from public.managed_visit_stops st join public.properties p on p.id=st.property_id
      where st.appointment_id=appointment and (p.status<>'published' or p.deleted_at is not null))
  then raise exception 'This booking needs manual assistance to rebook';end if;

  perform f.payment_acceptance_id from public.managed_visit_refunds f
    join public.managed_visit_payments p on p.acceptance_id=f.payment_acceptance_id
    where p.appointment_id=appointment order by f.payment_acceptance_id for update of f;
  if exists(select 1 from public.managed_visit_refunds f join public.managed_visit_payments p
    on p.acceptance_id=f.payment_acceptance_id where p.appointment_id=appointment and f.status='completed')
    or exists(select 1 from public.managed_visit_payments p where p.appointment_id=appointment
      and p.state in ('late_review','pending_verification'))
  then raise exception 'Nimra must resolve the existing payment before rebooking';end if;

  insert into public.managed_visit_rebookings(
    appointment_id,choice_by,cancelled_at,policy,prior_slot,prior_travel_started)
    values(appointment,auth.uid(),outcome.cancelled_at,outcome.policy_outcome,outcome.prior_slot,outcome.travel_started_at);
  update public.managed_visit_refunds f set status='carried_forward'
    where f.status='pending' and exists(select 1 from public.managed_visit_payments p
      where p.acceptance_id=f.payment_acceptance_id and p.appointment_id=appointment);
  update public.managed_visit_outcomes set travel_started_at=null,travel_recorded_by=null,cancelled_at=null,
    cancelled_by=null,cancellation_source=null,cancellation_reason=null,policy_outcome=null
    where appointment_id=appointment;
  update public.appointments set status='reschedule_requested',slot=null,retained_slot=null,
    original_slot=coalesce(original_slot,booking.slot),cancelled_by=null,cancelled_at=null,cancellation_reason=null,
    buyer_confirmation=null,seller_confirmation=null,version=gen_random_uuid() where id=appointment;
  update public.site_visits set status='rescheduled',confirmed_date=null,confirmed_time=null where id=booking.visit_id;
  insert into public.appointment_events(appointment_id,actor_id,actor_role,action,details)
    values(appointment,auth.uid(),'buyer','reschedule',jsonb_build_object(
      'policy',outcome.policy_outcome,'previous_cancellation',outcome.cancelled_at,'original_slot',outcome.prior_slot));
end;
$function$;

CREATE OR REPLACE FUNCTION public.request_owner_service(service text, property uuid, notes text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare id uuid;
begin
  if not public.has_active_customer_role('owner') then raise exception 'Owner account required';end if;
  if service in ('photography','video')
    or not exists(select 1 from public.owner_services where code=service and available)
    or coalesce(length(trim(notes)),0) not between 5 and 2000
    or (service='promotion' and (property is null or not exists(select 1 from public.properties p where p.id=property and p.seller_user_id=auth.uid() and p.status='published' and p.deleted_at is null and p.slug not like 'demo-%')))
    or (property is not null and not exists(select 1 from public.properties where properties.id=property
      and seller_user_id=auth.uid() and deleted_at is null))
  then raise exception 'Choose an available service and enter the request details';end if;
  insert into public.appointments(kind,seller,property_id,preferences)
    values('assistance',auth.uid(),property,trim(notes)) returning appointments.id into id;
  insert into public.owner_service_requests(id,owner_id,property_id,service_code,request_notes)
    values(id,auth.uid(),property,service,trim(notes));
  return id;
end;
$function$;

CREATE OR REPLACE FUNCTION public.request_property_status(pid uuid, requested text, reason text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare p public.properties;rid uuid;
begin
 if not public.has_active_customer_role('owner') or length(trim(reason))<5 or requested not in ('unpublish','archive','sold','rented','restore') then raise exception 'Invalid request';end if;
 select * into strict p from public.properties where id=pid and seller_user_id=auth.uid() for update;
 if (requested='restore' and p.status<>'archived') or (requested<>'restore' and p.status<>'published') then raise exception 'Invalid property state';end if;
 if requested='sold' and p.purpose<>'sell' or requested='rented' and p.purpose='sell' then raise exception 'Invalid purpose';end if;
 insert into public.property_status_requests(property_id,seller_id,request_type,reason) values(pid,auth.uid(),requested,left(trim(reason),1000)) returning id into rid;
 if requested<>'restore' then update public.properties set status='archived' where id=pid;end if;
 return rid;
end $function$;

CREATE OR REPLACE FUNCTION public.require_owner_listing_agreement()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare current_version text;
begin
  if new.owner_user_id=auth.uid() and (not public.is_admin() and not public.has_active_customer_role('owner')) then
    raise exception 'Owner account required';
  end if;
  if new.owner_user_id=auth.uid() and public.has_active_customer_role('owner') then
    select owner_terms_version into current_version from public.visit_operations_settings where id=1 for share;
    if current_version is not null then
      select a.id into new.owner_acknowledgement_id from public.owner_listing_acknowledgements a
        where a.owner_id=auth.uid() and a.terms_version=current_version;
      if new.owner_acknowledgement_id is null then raise exception 'Accept the current Owner agreement before submission';end if;
    else
      new.owner_acknowledgement_id:=null;
    end if;

    if coalesce(cardinality(new.photo_paths),0)=0 and new.details->>'media_plan' is distinct from 'nimra_photoshoot'
    then raise exception 'Upload photographs or request a Nimra photoshoot';end if;
  end if;
  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION public.respond_concierge_appointment(appointment uuid, version uuid, operation text, token text, access_secret text, explanation text DEFAULT NULL::text, keep_original boolean DEFAULT NULL::boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare a public.appointments; guest_verified boolean; next_status text; retained tstzrange;
  original tstzrange; note text:=nullif(trim(explanation),'');
begin
  if not public.concierge_appointment_access(appointment,token,access_secret)
    or public.is_admin() or operation is null or operation not in ('confirm','reschedule','cancel')
  then raise exception 'Open your active visit before responding';end if;
  select * into strict a from public.appointments x where x.id=appointment and x.version=respond_concierge_appointment.version for update;
  if not public.concierge_appointment_access(appointment,token,access_secret) then raise exception 'Open the latest visit link';end if;
  if a.status in ('completed','cancelled','no_show') then raise exception 'This visit is closed';end if;
  if operation<>'confirm' and coalesce(length(note),0) not between 5 and 1000
  then raise exception 'Tell Nimra why the visit needs to change';end if;
  if operation='reschedule' and keep_original is null then raise exception 'Choose whether the original slot works';end if;
  if a.buyer=auth.uid() and public.has_active_customer_role('seeker') then
    perform public.calendar_action(jsonb_build_object('id',appointment,'version',version,'action',operation,
      'reason',case when operation='cancel' then 'Other' end,'note',note,
      'keep_original',case when keep_original then 'yes' else 'no' end));
    return;
  end if;
  select c.verified_at is not null into guest_verified from public.concierge_visit_selections s
    join public.concierge_requirements r on r.id=s.requirement_id
    join public.concierge_contacts c on c.id=r.contact_id where s.appointment_id=a.id;
  if guest_verified is distinct from true then raise exception 'Nimra must verify your contact before you change or confirm a schedule';end if;

  if operation='confirm' then
    if a.buyer_confirmation in ('account','manual') then return;end if;
    if a.status not in ('proposed','awaiting_confirmation') or not public.managed_visit_access_ready(a.id)
    then raise exception 'Nimra is still coordinating the schedule';end if;
    update public.appointments set buyer_confirmation='manual',status='awaiting_confirmation',version=gen_random_uuid()
      where id=a.id;
    next_status:='awaiting_confirmation';
  elsif operation='reschedule' then
    if a.status not in ('proposed','awaiting_confirmation','scheduled') then raise exception 'There is no proposed time to change';end if;
    original:=case when a.status='scheduled' then a.slot else coalesce(a.original_slot,a.slot) end;
    retained:=case when keep_original then
      case when a.status='scheduled' then a.slot else a.retained_slot end end;
    update public.appointments set status='reschedule_requested',version=gen_random_uuid(),
      original_slot=original,retained_slot=retained,buyer_confirmation=null,seller_confirmation=null,
      reschedule_count=reschedule_count+1,preferences=concat_ws(' ┬╖ ',a.preferences,note)
      where id=a.id;
    update public.site_visits set status='rescheduled',confirmed_date=null,confirmed_time=null where id=a.visit_id;
    next_status:='reschedule_requested';
  else
    update public.appointments set status='cancelled',version=gen_random_uuid(),retained_slot=null,
      cancelled_at=now(),cancelled_by=auth.uid(),cancellation_reason='Other'
      where id=a.id;
    update public.site_visits set status='cancelled',confirmed_date=null,confirmed_time=null where id=a.visit_id;
    next_status:='cancelled';
  end if;
  insert into public.appointment_events(appointment_id,actor_id,actor_role,action,details)
    values(a.id,auth.uid(),'guest',operation,jsonb_build_object('from',a.status,'to',next_status,
      'source','verified_concierge_link','notes',note,'retained_slot',retained));
end;
$function$;

CREATE OR REPLACE FUNCTION public.respond_concierge_listing_review(review uuid, token text, response text, corrections text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare record public.concierge_listing_reviews; original public.properties;
begin
  if response is null or response not in ('approved','changes_requested')
    or length(coalesce(corrections,''))>2000
    or (response='changes_requested' and length(trim(coalesce(corrections,'')))<5)
  then raise exception 'Confirm permission to publish or describe the required changes';end if;
  select p.* into strict original from public.properties p join public.concierge_listing_reviews l on l.property_id=p.id
    where l.id=review for update of p;
  select * into strict record from public.concierge_listing_reviews l where l.id=review for update;
  if record.revoked_at is not null or record.expires_at<=now() or original.status<>'draft'
    or original.deleted_at is not null or record.content_hash<>public.concierge_listing_hash(original)
    or public.customer_kind() in ('locked','admin')
    or not coalesce(record.token_hash=public.concierge_token_hash(token)
      or (public.has_active_customer_role('owner') and original.seller_user_id=auth.uid()),false)
  then raise exception 'Open the latest private review link';end if;
  if record.status=response then return;end if;
  if record.status<>'awaiting_owner' then raise exception 'This review was already answered';end if;
  update public.concierge_listing_reviews set status=response,corrections=nullif(trim(respond_concierge_listing_review.corrections),''),
    responded_at=now() where id=review;
end;
$function$;

CREATE OR REPLACE FUNCTION public.resubmit_seller_application_with_terms(application uuid, _data jsonb, terms_version text, accepted_terms boolean)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$ declare app uuid;
begin
 perform public.require_nimra_terms(terms_version,accepted_terms,false);
 if not public.has_active_customer_role('owner') or jsonb_typeof(_data)<>'object' or coalesce(_data->>'status','pending_review')<>'pending_review' or exists(select 1 from jsonb_array_elements_text(coalesce(_data->'photo_paths','[]'::jsonb)) p where split_part(p,'/',1)<>auth.uid()::text and not exists(select 1 from public.seller_applications a where a.id=application and p=any(a.photo_paths))) then raise exception 'Invalid submission';end if;
 update public.seller_applications a set title=trim(_data->>'title'),category=_data->>'category',purpose=_data->>'purpose',property_type=_data->>'property_type',locality=_data->>'locality',city=_data->>'city',expected_price=nullif(_data->>'expected_price','')::numeric,details=coalesce(_data->'details','{}'),photo_paths=array(select jsonb_array_elements_text(coalesce(_data->'photo_paths','[]'))),owner_name=trim(_data->>'owner_name'),owner_phone=trim(_data->>'owner_phone'),owner_email=(select email from auth.users where id=auth.uid()),status='pending_review' where a.id=application and a.owner_user_id=auth.uid() and a.status='changes_requested' and a.property_id is null returning id into app;
 if app is null then raise exception 'Application is no longer open for editing';end if;
 perform public.record_nimra_terms('property_application',app,'property_listing_resubmit',terms_version,accepted_terms,false,'website');return app;
end;$function$;

CREATE OR REPLACE FUNCTION public.save_availability(pid uuid, slots jsonb, version timestamp with time zone)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare previous public.properties; saved public.properties;
begin
  if jsonb_typeof(slots) is distinct from 'object' or pg_column_size(slots)>24000
  then raise exception 'Invalid availability';end if;
  select * into previous from public.properties
    where id=pid and updated_at=version and deleted_at is null
      and (public.is_admin() or (seller_user_id=auth.uid() and public.has_active_customer_role('owner')))
    for update;
  if not found then raise exception 'Listing unavailable or changed';end if;
  update public.properties set visit_availability=slots where id=pid returning * into saved;
  if previous.status='draft' and saved.visit_availability is distinct from previous.visit_availability then
    update public.concierge_listing_reviews r
      set content_hash=public.concierge_listing_hash(saved),
          snapshot=public.concierge_listing_snapshot(saved),
          content_revision=r.content_revision+1
      where r.property_id=saved.id and r.owner_contact_id=saved.seller_contact_id
        and r.revoked_at is null and r.content_hash=public.concierge_listing_hash(previous);
  end if;
end
$function$;

CREATE OR REPLACE FUNCTION public.save_owner_availability_bulk(targets jsonb, schedule jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare target record; listing public.properties; saved public.properties; entry record; exception_date text;
begin
  if not public.has_active_customer_role('owner') then
    raise exception 'Owner account required' using errcode='42501';
  end if;
  if jsonb_typeof(targets) is distinct from 'array' or jsonb_typeof(schedule) is distinct from 'object'
    or pg_column_size(schedule)>24000 then raise exception 'Invalid availability';end if;
  if jsonb_array_length(targets) not between 1 and 100
    or (select count(distinct t->>'id') from jsonb_array_elements(targets) t)<>jsonb_array_length(targets)
    or jsonb_typeof(schedule->'days') is distinct from 'object'
    or jsonb_typeof(schedule->'dates') is distinct from 'array'
    or coalesce(schedule->>'duration','') !~ '^(|[1-9][0-9]{0,3})$'
  then raise exception 'Invalid availability';end if;
  if nullif(schedule->>'duration','')::int>1440 or jsonb_array_length(schedule->'dates')>366
  then raise exception 'Invalid availability';end if;
  for entry in select * from jsonb_each(schedule->'days') loop
    if entry.key not in ('Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday')
      or jsonb_typeof(entry.value) is distinct from 'array'
    then raise exception 'Invalid availability';end if;
    if jsonb_array_length(entry.value)>24 or exists (
      select 1 from jsonb_array_elements_text(entry.value) t where t is null or t !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
    ) then raise exception 'Invalid availability';end if;
  end loop;
  for exception_date in select jsonb_array_elements_text(schedule->'dates') loop
    if exception_date is null or exception_date !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
    then raise exception 'Invalid unavailable date';end if;
    perform exception_date::date;
  end loop;
  for target in select x.id,x.version from jsonb_to_recordset(targets) as x(id uuid,version timestamptz) order by x.id loop
    select * into listing from public.properties
      where id=target.id and seller_user_id=auth.uid() and deleted_at is null
        and updated_at=target.version for update;
    if not found then raise exception 'Listing unavailable or changed';end if;
    perform public.save_availability(listing.id,
      coalesce(listing.visit_availability,'{}'::jsonb) ||
        jsonb_build_object('days',schedule->'days','dates',schedule->'dates','duration',schedule->'duration'),
      listing.updated_at);
    if listing.status='draft' then
      select * into strict saved from public.properties where id=listing.id;
      -- Availability is an operational preference, but a stale review form must refresh.
      update public.concierge_listing_reviews r
        set content_hash=public.concierge_listing_hash(saved),
            snapshot=public.concierge_listing_snapshot(saved),
            content_revision=r.content_revision+1
        where r.property_id=saved.id and r.owner_contact_id=saved.seller_contact_id and r.revoked_at is null
          and r.content_hash=public.concierge_listing_hash(listing);
    end if;
  end loop;
end;
$function$;

CREATE OR REPLACE FUNCTION public.save_revision(pid uuid, expected uuid, listed_at timestamp with time zone, proposed jsonb, submit_review boolean, restart boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare p public.properties; r public.listing_revisions; v public.properties; snapshot jsonb;
begin
 if not public.has_active_customer_role('owner') then raise exception 'Seller required'; end if;
 select * into strict p from public.properties where id=pid and seller_user_id=auth.uid() and status in ('published','draft') and deleted_at is null for update;
 select * into r from public.listing_revisions where property_id=pid for update;
 snapshot:=public.revision_fields(p);
 if p.status='draft' and submit_review then
   if exists(select 1 from public.visit_operations_settings cfg where cfg.id=1 and cfg.owner_terms_version is not null and not exists(select 1 from public.owner_listing_acknowledgements a where a.owner_id=auth.uid() and a.terms_version=cfg.owner_terms_version)) then raise exception 'Accept the current Owner agreement before submission';end if;
 end if;
 if r.version is distinct from expected or r.status='pending_review' or
    (r.status in ('changes_requested','draft','rejected') and (r.baseline<>snapshot and r.baseline<>(snapshot - array['facing','furnishing','floor_number','total_floors','property_age','possession_status'])) and restart is not true)
    or p.updated_at is distinct from listed_at then raise exception 'Refresh your listing'; end if;
 if jsonb_typeof(proposed) is distinct from 'object' or not proposed ?& array(select jsonb_object_keys(snapshot - array['facing','furnishing','floor_number','total_floors','property_age','possession_status']))
 then raise exception 'Incomplete proposal'; end if;
 select * into v from jsonb_populate_record(p,proposed);
 if coalesce(length(trim(v.title)),0)<3 or coalesce(length(trim(v.locality)),0)<2
 or coalesce(length(trim(v.property_type)),0)=0 or coalesce(v.category,'') not in ('plot','commercial','residential')
 or coalesce(v.purpose,'') not in ('sell','rent','lease') or coalesce(v.price,-1)<0
 or v.carpet_area<0 or v.builtup_area<0 or v.carpet_area>v.builtup_area
 or v.amenities is null or v.photos is null or cardinality(v.photos)>8
 or (p.status='draft' and submit_review and cardinality(v.photos)=0)
 or cardinality(v.photos)<>(select count(distinct x) from unnest(v.photos) x)
 or jsonb_array_length(v.photo_metadata) is distinct from cardinality(v.photos)
 or v.price_negotiable is null or v.listing_terms is null or v.private_pricing is null or v.visit_availability is null
 then raise exception 'Invalid property details'; end if;
 if exists(select from unnest(v.photos) with ordinality u(path,i)
 where (v.photo_metadata->(i::int-1)->>'path') is distinct from path
 or (not(path=any(p.photos)) and (split_part(path,'/',1)<>auth.uid()::text
 or path ~ '(^|/)\.\.(/|$)' or not exists(select from storage.objects o where o.bucket_id='property-photos' and o.name=path))))
 then raise exception 'Invalid photo'; end if;
 insert into public.listing_revisions(property_id,baseline,proposal,status)
 values(pid,snapshot,public.revision_fields(v),case when submit_review then 'pending_review' else 'draft' end)
 on conflict(property_id) do update set version=gen_random_uuid(),baseline=excluded.baseline,proposal=excluded.proposal,
 status=excluded.status,updated_at=now(),remarks=case when submit_review or r.status='approved' then '' else r.remarks end;
end $function$;

CREATE OR REPLACE FUNCTION public.seeker_enquiry_history()
 RETURNS TABLE(id uuid, reference text, property_ref text, title text, kind text, status text, message text, created_at timestamp with time zone)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select e.id,e.ref_code,e.property_ref,p.title,e.kind,e.status,e.message,e.created_at
  from public.enquiries e
  left join public.properties p on p.id=e.property_id and p.status='published' and p.deleted_at is null
  where e.buyer_id=auth.uid() and public.has_active_customer_role('seeker')
  order by e.created_at desc,e.id desc;
$function$;

CREATE OR REPLACE FUNCTION public.seller_submission_gate()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
 if auth.uid() is not null and not public.is_admin() and (not public.has_active_customer_role('owner') or new.owner_user_id is distinct from auth.uid() or new.status<>'pending_review') then raise exception 'Seller account required'; end if;
 return new;
end $function$;

CREATE OR REPLACE FUNCTION public.set_concierge_review_photo_category(review uuid, token text, object_path text, photo_category text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare original public.properties; updated public.properties; r public.concierge_listing_reviews;
begin
  if photo_category is null or photo_category not in ('Living Room','Master Bedroom','Additional Bedrooms','Kitchen','Bathroom','Balcony','Gallery/Terrace','Building Exterior','Society Amenities','Parking','Other')
  then raise exception 'Choose a valid photo category'; end if;
  select p.* into strict original from public.properties p join public.concierge_listing_reviews l on p.id=l.property_id where l.id=review for update of p;
  select * into strict r from public.concierge_listing_reviews l where l.id=review for update;
  if r.revoked_at is not null or r.expires_at<=now() or r.status<>'awaiting_owner'
    or original.status<>'draft' or original.deleted_at is not null
    or r.content_hash<>public.concierge_listing_hash(original)
    or not coalesce(r.token_hash=public.concierge_token_hash(token)
      or (token is null and public.has_active_customer_role('owner') and original.seller_user_id=auth.uid()),false)
    or not coalesce(object_path=any(original.photos),false)
  then raise exception 'Open the latest private review'; end if;
  update public.properties p set photo_metadata=(
    select jsonb_agg(coalesce((select m from jsonb_array_elements(original.photo_metadata) m where m->>'path'=x.path limit 1),
      jsonb_build_object('path', x.path, 'category','Other','position',x.pos-1,'is_cover',x.pos=1))
      || case when x.path=object_path then jsonb_build_object('category',photo_category) else '{}'::jsonb end order by x.pos)
    from unnest(original.photos) with ordinality x(path,pos))
  where p.id=original.id returning p.* into updated;
  update public.concierge_listing_reviews l set content_hash=public.concierge_listing_hash(updated),
    snapshot=public.concierge_listing_snapshot(updated) where l.id=review;
end;
$function$;

CREATE OR REPLACE FUNCTION public.submit_managed_visit_payment(acceptance uuid, reference text, screenshot text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare p public.managed_visit_payments; booking_id uuid;
begin
  if not public.has_active_customer_role('seeker') then raise exception 'Seeker required';end if;
  select a.appointment_id into strict booking_id from public.managed_visit_acceptances a
    where a.id=acceptance and a.buyer_id=auth.uid();
  perform 1 from public.appointments where id=booking_id for update;
  select * into strict p from public.managed_visit_payments where acceptance_id=acceptance for update;
  if p.state='pending_verification' and p.submitted_reference=upper(trim(reference))
    and p.screenshot_object=screenshot then return;end if;
  if p.state<>'awaiting_payment' then raise exception 'Payment has already been submitted';end if;
  if split_part(screenshot,'/',2) is distinct from acceptance::text
    or not coalesce(public.can_access_visit_payment_evidence(screenshot,'upload'),false)
    or not exists(select 1 from storage.objects where bucket_id='visit-payment-evidence' and name=screenshot)
  then raise exception 'Upload a payment screenshot for this booking first';end if;
  perform public.submit_managed_visit_payment_base(acceptance,reference);
  update public.managed_visit_payments set screenshot_object=screenshot where acceptance_id=acceptance;
end;
$function$;

CREATE OR REPLACE FUNCTION public.submit_managed_visit_payment_base(acceptance uuid, reference text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  p public.managed_visit_payments;
  a public.managed_visit_acceptances;
  booking public.appointments;
  ref text:=upper(trim(reference));
begin
  if not public.has_active_customer_role('seeker') or coalesce(ref,'') !~ '^[A-Z0-9]{8,35}$'
  then raise exception 'Enter a valid transaction reference as the Seeker';end if;
  select * into strict a from public.managed_visit_acceptances where id=acceptance and buyer_id=auth.uid();
  select * into strict booking from public.appointments where id=a.appointment_id for update;
  select * into strict a from public.managed_visit_acceptances where id=acceptance;
  select * into strict p from public.managed_visit_payments where acceptance_id=acceptance for update;
  if p.state='pending_verification' and p.submitted_reference=ref then return;end if;
  if p.state<>'awaiting_payment' or booking.status not in ('proposed','awaiting_confirmation')
    or a.invalidated_at is not null or a.proposal_slot is distinct from booking.slot or lower(booking.slot)<=now()
  then raise exception 'Payment is no longer available for this proposal';end if;

  update public.managed_visit_payments set submitted_reference=ref,submitted_at=now(),state='pending_verification'
    where acceptance_id=acceptance;
  -- Timely submissions hold the slot for review until the appointment starts.
  -- Late submissions are recorded for review without reacquiring a released slot.
  if p.deadline>now() then
    update public.operational_calendar_reservations set provisional_until=lower(booking.slot)
      where appointment_id=booking.id and provisional_until>now();
  end if;
  insert into public.appointment_events(appointment_id,actor_id,actor_role,action)
    values(booking.id,auth.uid(),'buyer','visit_payment_submitted');
  perform public.emit_admin_notification(
    'visit-payment:'||acceptance,'visit_payment_submitted','visit',booking.id,
    'Visit payment awaiting review','Check the actual receipt before confirming the visit.');
end;
$function$;

CREATE OR REPLACE FUNCTION public.submit_owner_photoshoot_payment(appointment uuid, reference text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare ref text:=upper(trim(reference)); booking public.appointments; due_at timestamptz;
begin
  if not public.has_active_customer_role('owner') or coalesce(ref,'') !~ '^[A-Z0-9]{8,35}$'
  then raise exception 'Enter a valid Owner transaction reference';end if;
  select * into strict booking from public.appointments where id=appointment and seller=auth.uid() for update;
  update public.owner_photoshoot_charges set transaction_reference=ref,submitted_at=now(),state='pending_verification'
    where appointment_id=appointment and state='awaiting_payment' returning deadline into due_at;
  if not found then raise exception 'Photoshoot payment is unavailable or already submitted';end if;
  if booking.status in ('proposed','awaiting_confirmation') and due_at>now() and lower(booking.slot)>now() then
    update public.operational_calendar_reservations set provisional_until=lower(booking.slot)
      where appointment_id=appointment and provisional_until>now();
  end if;
  perform public.emit_admin_notification('photoshoot-payment:'||appointment||':'||ref,'photoshoot_payment_submitted',
    'shoot',appointment,'Photoshoot payment awaiting review','Verify the actual receipt before confirming the photoshoot.');
end;
$function$;

CREATE OR REPLACE FUNCTION public.submit_seller_application(_data jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'auth'
AS $function$
declare
  v_user uuid := auth.uid();
  v_email text;
  v_address text;
  v_id uuid;
  v_contact_id uuid;
begin
  if not public.has_active_customer_role('owner') then
    raise exception 'Owner account required';
  end if;
  if jsonb_typeof(_data) <> 'object' then raise exception 'invalid_submission'; end if;
  if coalesce(length(trim(_data->>'title')), 0) < 3 then raise exception 'invalid_title'; end if;
  if coalesce(length(trim(_data->>'owner_name')), 0) < 2 then raise exception 'invalid_owner_name'; end if;
  if coalesce(length(regexp_replace(coalesce(_data->>'owner_phone',''), '\D','','g')),0) < 10 then raise exception 'invalid_owner_phone'; end if;
  if jsonb_typeof(coalesce(_data->'photo_paths','[]'::jsonb)) <> 'array' then raise exception 'invalid_photos'; end if;
  if jsonb_array_length(coalesce(_data->'photo_paths','[]'::jsonb)) > 8 then raise exception 'too_many_photos'; end if;
  if exists (select 1 from jsonb_array_elements_text(coalesce(_data->'photo_paths','[]'::jsonb)) p where split_part(p, '/', 1) <> v_user::text) then
    raise exception 'invalid_photo_path';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(v_user::text, 726381));
  select auth_user.email, profile.address into v_email, v_address
  from auth.users auth_user
  left join public.seller_profiles profile on profile.user_id = auth_user.id
  where auth_user.id = v_user;
  if coalesce(_data->>'status','pending_review') <> 'pending_review' then raise exception 'invalid_submission_status'; end if;

  insert into public.seller_contacts(auth_user_id, full_name, email, phone, address)
  values (v_user, trim(_data->>'owner_name'), coalesce(v_email, nullif(_data->>'owner_email','')), trim(_data->>'owner_phone'), v_address)
  on conflict (auth_user_id) do update set
    full_name = excluded.full_name,
    email = excluded.email,
    phone = excluded.phone,
    address = coalesce(excluded.address, public.seller_contacts.address),
    updated_at = now()
  returning id into v_contact_id;

  insert into public.seller_applications (
    owner_user_id,seller_contact_id,title,category,purpose,property_type,locality,city,expected_price,details,photo_paths,owner_name,owner_phone,owner_email,owner_whatsapp,status
  ) values (
    v_user,v_contact_id,trim(_data->>'title'),coalesce(_data->>'category','residential'),coalesce(_data->>'purpose','sell'),coalesce(_data->>'property_type','Apartment'),
    trim(coalesce(_data->>'locality','')),coalesce(nullif(trim(_data->>'city'),''),'Pune'),nullif(_data->>'expected_price','')::numeric,
    coalesce(_data->'details','{}'::jsonb),array(select jsonb_array_elements_text(coalesce(_data->'photo_paths','[]'::jsonb))),
    trim(_data->>'owner_name'),trim(_data->>'owner_phone'),coalesce(v_email,nullif(_data->>'owner_email','')),
    nullif(_data->>'owner_whatsapp',''),'pending_review'
  ) returning id into v_id;

  insert into public.seller_profiles(user_id,email,full_name,phone)
  values (v_user,coalesce(v_email,''),trim(_data->>'owner_name'),trim(_data->>'owner_phone'))
  on conflict(user_id) do update set email=excluded.email,
    full_name=case when public.seller_profiles.full_name='' then excluded.full_name else public.seller_profiles.full_name end,
    phone=case when public.seller_profiles.phone='' then excluded.phone else public.seller_profiles.phone end;
  return v_id;
end $function$;

CREATE OR REPLACE FUNCTION public.write_owner_review_details(review uuid, token text, patch jsonb, notes text, permission boolean, submit_for_approval boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare original public.properties; updated public.properties; candidate public.properties;
  r public.concierge_listing_reviews; entry record; effective jsonb; snapshot_before jsonb;
  snapshot_after jsonb; changes jsonb; names text;
begin
  if (submit_for_approval and permission is not true) or patch is null or jsonb_typeof(patch)<>'object'
    or pg_column_size(patch)>26000 or length(coalesce(notes,''))>1000 then
    raise exception 'Confirm authority to publish and provide valid property details';
  end if;
  select p.* into strict original from public.properties p join public.concierge_listing_reviews l on l.property_id=p.id where l.id=review for update of p;
  select * into strict r from public.concierge_listing_reviews l where l.id=review for update;
  if r.revoked_at is not null or r.expires_at<=now() or original.status<>'draft'
    or original.deleted_at is not null or r.status<>'awaiting_owner'
    or r.content_hash<>public.concierge_listing_hash(original)
    or public.customer_kind() in ('locked','admin')
    or not coalesce(r.token_hash=public.concierge_token_hash(token)
      or (public.has_active_customer_role('owner') and original.seller_user_id=auth.uid()),false)
    then raise exception 'Open the latest private review link'; end if;

  for entry in select key,value from jsonb_each(patch) loop
    if entry.key in ('price','negotiated_price','carpet_area','builtup_area','maintenance','deposit','minimum_price') then
      if jsonb_typeof(entry.value) not in ('number','null') or (entry.key='price' and jsonb_typeof(entry.value)<>'number')
        or (jsonb_typeof(entry.value)='number' and ((entry.value #>> '{}')::numeric<0 or (entry.value #>> '{}')::numeric>100000000000))
      then raise exception 'Enter valid price or area'; end if;
    elsif entry.key in ('floor_number','total_floors') then
      if jsonb_typeof(entry.value) not in ('number','null') or (jsonb_typeof(entry.value)='number' and
        ((entry.value #>> '{}') !~ (case when entry.key='floor_number' then '^-?[0-9]{1,3}$' else '^[0-9]{1,3}$' end))) then raise exception 'Enter valid floor number'; end if;
    elsif entry.key in ('title','locality','city','address','project_name','description','bhk','property_type','category','purpose','furnishing','parking','possession_status','property_age','facing') then
      if jsonb_typeof(entry.value) not in ('string','null') or length(entry.value #>> '{}') >
        (case when entry.key='description' then 3000 when entry.key='address' then 500 when entry.key='title' then 120 else 150 end)
      then raise exception 'Enter valid listing text'; end if;
    elsif entry.key='amenities' then
      if jsonb_typeof(entry.value)<>'array' then raise exception 'Enter amenities as a list'; end if;
      if jsonb_array_length(entry.value)>100 or exists(select 1 from jsonb_array_elements(entry.value) e where jsonb_typeof(e)<>'string' or length(e #>> '{}')>100)
      then raise exception 'Enter valid amenities'; end if;
    elsif entry.key='price_negotiable' then
      if jsonb_typeof(entry.value)<>'boolean' then raise exception 'Choose whether price is negotiable'; end if;
    elsif entry.key='landmarks' then
      if jsonb_typeof(entry.value)<>'array' or pg_column_size(entry.value)>4000 then raise exception 'Enter valid landmarks'; end if;
      if exists(select 1 from jsonb_array_elements(entry.value) e where jsonb_typeof(e)<>'object' or e-array['name','distance']<>'{}'::jsonb or jsonb_typeof(e->'name') is distinct from 'string' or jsonb_typeof(e->'distance') is distinct from 'string' or length(trim(e->>'name')) not between 1 and 100 or length(trim(e->>'distance')) not between 1 and 50) then raise exception 'Enter valid landmark names and distances'; end if;
    elsif entry.key='listing_terms' then
      if jsonb_typeof(entry.value)<>'object' or pg_column_size(entry.value)>10000 then raise exception 'Enter valid listing terms'; end if;
    elsif entry.key='owner_intake' then
      if jsonb_typeof(entry.value) is distinct from 'object' or not public.valid_owner_listing_intake(entry.value)
      then raise exception 'Enter valid private location and document details';end if;
    elsif entry.key='visit_availability' then
      if jsonb_typeof(entry.value)<>'object' or pg_column_size(entry.value)>7000 or
        (entry.value - array['days','duration','dates','instructions','access'])<>'{}'::jsonb
      then raise exception 'Enter valid visit availability'; end if;
    else raise exception 'This field cannot be modified through the private review';
    end if;
  end loop;
  effective:=patch-array['minimum_price','owner_intake'];
  if patch ?| array['minimum_price','owner_intake'] then
    effective:=effective||jsonb_build_object('private_pricing',original.private_pricing
      || case when patch?'minimum_price' then jsonb_build_object('minimum',patch->'minimum_price') else '{}'::jsonb end
      || case when patch?'owner_intake' then jsonb_build_object('owner_intake',patch->'owner_intake') else '{}'::jsonb end);
  end if;
  select * into candidate from jsonb_populate_record(original,effective);
  if coalesce(length(trim(candidate.title)),0)<3 or coalesce(length(trim(candidate.city)),0)<2
    or coalesce(length(trim(candidate.locality)),0)<2 or coalesce(length(trim(candidate.property_type)),0)<1
    or coalesce(candidate.category,'') not in ('residential','commercial','plot') or coalesce(candidate.purpose,'') not in ('sell','rent','lease')
    or coalesce(candidate.price,-1)<0 or candidate.carpet_area>candidate.builtup_area
    or (candidate.floor_number>candidate.total_floors)
  then raise exception 'Check required property details, price, area and floor values'; end if;

  snapshot_before:=public.concierge_listing_snapshot(original);
  if effective<>'{}'::jsonb then
    update public.properties p set title=trim(candidate.title),city=trim(candidate.city),locality=trim(candidate.locality),
      address=candidate.address,project_name=candidate.project_name,category=candidate.category,purpose=candidate.purpose,
      property_type=candidate.property_type,bhk=candidate.bhk,description=candidate.description,
      price=candidate.price,negotiated_price=candidate.negotiated_price,price_negotiable=candidate.price_negotiable,
      carpet_area=candidate.carpet_area,builtup_area=candidate.builtup_area,maintenance=candidate.maintenance,deposit=candidate.deposit,
      total_floors=candidate.total_floors,floor_number=candidate.floor_number,property_age=candidate.property_age,
      facing=candidate.facing,furnishing=candidate.furnishing,parking=candidate.parking,possession_status=candidate.possession_status,
      amenities=candidate.amenities,landmarks=candidate.landmarks,listing_terms=candidate.listing_terms,
      private_pricing=candidate.private_pricing,visit_availability=candidate.visit_availability,
      latitude=case when (candidate.city,candidate.locality,candidate.address) is distinct from (original.city,original.locality,original.address) then null else p.latitude end,
      longitude=case when (candidate.city,candidate.locality,candidate.address) is distinct from (original.city,original.locality,original.address) then null else p.longitude end
    where p.id=original.id returning p.* into updated;
  else updated:=original; end if;
  snapshot_after:=public.concierge_listing_snapshot(updated);
  select coalesce(jsonb_object_agg(key,jsonb_build_object('before',coalesce(r.owner_changes->key->'before',snapshot_before->key),'after',snapshot_after->key)),'{}'::jsonb),
    string_agg(replace(key,'_',' '),', ' order by key) into changes,names
    from jsonb_object_keys(snapshot_after) k(key) where snapshot_before->key is distinct from snapshot_after->key;
  update public.concierge_listing_reviews l
    set status=case when submit_for_approval then 'approved' else l.status end,
        snapshot=snapshot_after, content_hash=public.concierge_listing_hash(updated),
        owner_changes=r.owner_changes||changes,
        corrections=case when submit_for_approval then
          left(concat(case when names is not null then 'Owner updated: '||names||'. ' else '' end,trim(coalesce(notes,''))),2000)
          else l.corrections end,
        responded_at=case when submit_for_approval then now() else l.responded_at end,
        content_revision=case when submit_for_approval then l.content_revision else l.content_revision+1 end
    where l.id=review;
end;
$function$;

CREATE OR REPLACE FUNCTION public.concierge_deal_role(deal uuid)
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select case
    when contact.account_id=auth.uid() and owner.auth_user_id=auth.uid() then null
    when public.has_active_customer_role('seeker') and contact.account_id=auth.uid() then 'seeker'
    when public.has_active_customer_role('owner') and owner.auth_user_id=auth.uid() then 'owner'
  end
  from public.concierge_deals d join public.concierge_requirements r on r.id=d.requirement_id
  join public.concierge_contacts contact on contact.id=r.contact_id
  join public.seller_contacts owner on owner.id=d.owner_contact_id
  where d.id=deal
$function$;

alter policy "application_gate" on "public"."seller_applications" using (((public.has_active_customer_role('owner') OR public.is_admin())));
alter policy "buyer_profile_edit" on "public"."buyer_profiles" using (((user_id = auth.uid()) AND (public.has_active_customer_role('seeker')))) with check ((user_id = auth.uid()));
alter policy "buyer_profile_read" on "public"."buyer_profiles" using ((is_admin() OR ((user_id = auth.uid()) AND (public.has_active_customer_role('seeker')))));
alter policy "customer_notifications_mark_read" on "public"."customer_notifications" using (((recipient_id = ( SELECT auth.uid() AS uid)) AND (public.has_active_customer_role('owner') OR public.has_active_customer_role('seeker')))) with check (((recipient_id = ( SELECT auth.uid() AS uid)) AND (public.has_active_customer_role('owner') OR public.has_active_customer_role('seeker'))));
alter policy "customer_notifications_read" on "public"."customer_notifications" using (((recipient_id = ( SELECT auth.uid() AS uid)) AND (public.has_active_customer_role('owner') OR public.has_active_customer_role('seeker'))));
alter policy "listing_private_fields" on "public"."properties" using ((public.is_admin() OR (seller_user_id=auth.uid() AND public.has_active_customer_role('owner'))));
alter policy "managed_acceptance_read" on "public"."managed_visit_acceptances" using ((is_admin() OR ((public.has_active_customer_role('seeker')) AND (buyer_id = auth.uid()))));
alter policy "managed_visit_request_read" on "public"."managed_visit_requests" using ((is_admin() OR ((public.has_active_customer_role('seeker')) AND (buyer_id = auth.uid()))));
alter policy "owner_catalogue_read" on "public"."owner_services" using ((is_admin() OR ((public.has_active_customer_role('owner')) AND available)));
alter policy "owner_service_request_read" on "public"."owner_service_requests" using ((is_admin() OR ((public.has_active_customer_role('owner')) AND (owner_id = auth.uid()))));
alter policy "properties public read published or seller own" on "public"."properties" using ((status='published' OR public.is_admin() OR (seller_user_id=auth.uid() AND public.has_active_customer_role('owner'))));
alter policy "property_status_request_read" on "public"."property_status_requests" using ((public.is_admin() OR (seller_id=auth.uid() AND public.has_active_customer_role('owner'))));
alter policy "saved_insert" on "public"."buyer_favourites" with check (((buyer_id = auth.uid()) AND (public.has_active_customer_role('seeker')) AND listing_visible(property_id)));
alter policy "saved_read" on "public"."buyer_favourites" using (((buyer_id = auth.uid()) AND (public.has_active_customer_role('seeker'))));
alter policy "saved_remove" on "public"."buyer_favourites" using (((buyer_id = auth.uid()) AND (public.has_active_customer_role('seeker'))));
alter policy "seller_profile_gate" on "public"."seller_profiles" using (((public.has_active_customer_role('owner') OR public.is_admin())));
alter policy "cleanup_unlinked_walkthrough_upload" on "storage"."objects" using (((bucket_id = 'property-walkthroughs'::text) AND ((public.has_active_customer_role('owner') OR public.is_admin())) AND unlinked_walkthrough_upload(name)));
alter policy "file_gate" on "storage"."objects" using (((bucket_id <> ALL (ARRAY['property-photos'::text, 'application-uploads'::text])) OR ((public.has_active_customer_role('owner') OR public.is_admin()))));
alter policy "owner_walkthrough_file_insert" on "storage"."objects" with check (((bucket_id = 'property-walkthroughs'::text) AND ((public.has_active_customer_role('owner') OR public.is_admin())) AND (name ~ '^[a-f0-9-]{36}/[a-f0-9-]{36}[.]mp4$'::text) AND ((storage.foldername(name))[1] = (auth.uid())::text)));
alter policy "owner_walkthrough_file_read" on "storage"."objects" using (((bucket_id = 'property-walkthroughs'::text) AND (is_admin() OR ((public.has_active_customer_role('owner')) AND ((storage.foldername(name))[1] = (auth.uid())::text)))));

notify pgrst,'reload schema';
commit;
