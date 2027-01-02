begin;
create table public.nimra_terms_documents(version text primary key, document_text text not null, sha256 text not null check(sha256 ~ '^[a-f0-9]{64}$'), released_at timestamptz not null default now());
alter table public.nimra_terms_documents enable row level security;
revoke all on public.nimra_terms_documents from public,anon,authenticated,service_role;
insert into public.nimra_terms_documents(version,document_text,sha256) values ('2027-01-02-v1',$nimra_terms$Terms & Conditions

Version 2027-01-02-v1

1. Scope of services

Nimra Properties provides property listing, property search, curated recommendations, guided property visits and assistance with property transactions. Nimra Properties also coordinates optional property services when separately requested and accepted.

Basic property listing, browsing, property search assistance and guided site visits are free. There is no mandatory subscription, membership, listing charge, platform fee or site visit fee. Customers are not required to buy optional services or promotions.

Submitting a request does not guarantee property availability, an appointment, a successful transaction or acceptance by another party. Nimra Properties coordinates the parties and communicates confirmed arrangements.

2. Brokerage on a successfully closed property transaction

For a sale or purchase successfully concluded through Nimra Properties, Nimra Properties charges the Property Owner 2% and the Property Seeker 2% of the final agreed sale consideration. Each party is responsible for its own brokerage. For example, on a sale of ₹50,00,000 (₹50 lakh), the Owner pays ₹1,00,000 and the Seeker pays ₹1,00,000 as brokerage.

For a rental transaction successfully concluded through Nimra Properties, Nimra Properties charges the Property Seeker a one-time brokerage equal to the first month's agreed base rent. The rental Property Owner pays ₹0 brokerage. For example, an agreed monthly rent of ₹15,000 means ₹15,000 brokerage from the Seeker and ₹0 from the rental Owner.

No brokerage is payable merely for listing, searching, shortlisting, requesting or attending a free visit. Brokerage becomes due only upon the successful closure of the relevant transaction. The final deal summary will identify the agreed transaction value, applicable brokerage for each party and the amount due.

Any applicable statutory charges, third-party expenses or taxes are distinct from Nimra Properties' brokerage and must be disclosed where applicable before the customer commits. No undisclosed Nimra Properties charge will be added. Previously accepted paid visit agreements retain their own recorded terms; new guided visits remain free.

3. Property listings and Owner responsibilities

By submitting a listing, the Owner confirms that the Owner is entitled to list the property or has the necessary authority, and that the supplied property details, pricing, availability, photographs, videos and document declarations are accurate to the best of the Owner's knowledge. The Owner must inform Nimra Properties of material changes or if the property is no longer available.

The Owner authorises Nimra Properties to review the supplied listing information and, after review and applicable approval, publish the agreed public listing details and media. Private contact details, exact access information and private document declarations are used for authorised coordination and review rather than public display.

Nimra Properties may request clarification or documentation, refuse misleading or inappropriate content, and remove or update unavailable listings. A basic listing may remain available without an automatic expiry while the property is available.

The Owner must have appropriate rights to supplied media and must not include personal documents, private contact information or other inappropriate content in public listing media.

4. Free guided visits

Every new guided property visit arranged through Nimra Properties is free of cost. The Seeker may initially request visits for up to three selected properties, subject to available slots. A Nimra Properties representative coordinates and guides each visit.

A requested time is not a confirmed visit until Nimra Properties coordinates and confirms it. An Owner's availability, property access and representative availability may require a change. The Seeker and Owner should notify Nimra Properties as soon as possible if they cannot attend.

Free visit rescheduling and cancellation do not incur a Nimra Properties visit fee. The visit concerns the identified property and time; it does not itself create a purchase, lease or rental contract or make brokerage payable.

5. Optional property services, quotations and inspections

An optional service request (for example, photography, cleaning, painting or plumbing) is a request for assistance and is not a paid order. Nimra Properties may assess the scope and request a physical inspection before preparing a quotation. Any chargeable inspection must be disclosed and separately accepted in advance.

A quotation will identify the requested services, relevant scope or items, quoted amounts and applicable conditions. The customer may review the quotation before accepting it. Work or charges are not authorised merely by opening a quotation.

Acceptance of a specific quotation confirms the agreed scope and amount under that quotation. If scope, price or other material conditions change, Nimra Properties will communicate the change and seek the customer's agreement before proceeding with the changed work. Any applicable cancellation, refund, timing or service-specific conditions will be disclosed in the quotation before acceptance.

Nimra Properties will provide updates on the actual progress of accepted services. A quotation is not proof of payment. Payment receipts are issued for payments actually received and verified; completion and payment status are recorded separately.

6. Property verification, documents and transaction agreements

Property information and document declarations may be supplied by Owners or other third parties. The parties should independently verify the property's title, ownership, status, encumbrances, approvals, applicable registration, condition and transaction documents before completing a transaction.

Nimra Properties assists with coordination and information, but listing or visiting a property does not replace professional legal, valuation, tax or title verification. A property purchase or rental must be completed through the applicable legally required documents, signatures and registration. Applicable statutory protections and registration/disclosure requirements continue to apply.

7. Contact information, communications and records

By using a request or listing form, the customer provides relevant information for responding to the request, arranging property visits, coordinating services and keeping transaction records. Nimra Properties may communicate with the customer by the contact method supplied for these purposes. This does not constitute consent to unrelated marketing.

Nimra Properties will restrict private customer details and records to authorised purposes and access. Individual private form and quotation links should not be forwarded to unauthorised people. Customers may contact Nimra Properties to ask for corrections or to raise privacy-related concerns.

Electronic consent records identify the accepted terms version, related action and time. When a representative records customer consent on behalf of a customer, it is recorded as a representative's attestation rather than falsely identified as an online customer click.

8. Questions, concerns and applicable law

Customers may raise questions, corrections, service concerns or disputes with Nimra Properties using the contact details shown below. Nimra Properties will review the concern and communicate the available next steps.

These terms are subject to applicable Indian law and do not exclude or restrict a customer's rights, remedies or protections that cannot lawfully be excluded. Any dispute may be addressed through the applicable lawful dispute-resolution channels.

A new version of the terms will be identified separately. Changes do not silently replace the version accepted for an earlier action. A materially revised quotation or transaction agreement requires the applicable new acceptance.$nimra_terms$,'7dbb8676dec017a2570eedf39dfdd47ead55dcac229a91561a7d4e76ad8f353f');
insert into public.nimra_terms_documents(version,document_text,sha256) values ('2027-01-02-v2',$nimra_terms$Terms & Conditions

Version 2027-01-02-v2

1. Scope of services

Nimra Properties provides property listing, property search, curated recommendations, guided property visits and assistance with property transactions. Nimra Properties also coordinates optional property services when separately requested and accepted.

Basic property listing, browsing, property search assistance and guided site visits are free. There is no mandatory subscription, membership, listing charge, platform fee or site visit fee. Customers are not required to buy optional services or promotions.

Submitting a request does not guarantee property availability, an appointment, a successful transaction or acceptance by another party. Nimra Properties coordinates the parties and communicates confirmed arrangements.

2. Brokerage, token-stage payment and transaction cancellation

For a sale or purchase agreed through Nimra Properties, Nimra Properties charges the Property Owner 2% and the Property Seeker 2% of the agreed sale consideration. Each party is responsible for its own brokerage. On a ₹50,00,000 (₹50 lakh) sale, each pays ₹1,00,000.

For an agreed rental transaction, the Property Seeker pays one-time brokerage equal to the first month's agreed base rent. The rental Property Owner pays ₹0 brokerage. For ₹15,000 monthly rent, the Seeker pays ₹15,000 and the Owner pays ₹0.

Listing, searching, shortlisting and guided site visits remain free. Once the parties have agreed the transaction in writing and approved the deal summary and brokerage terms, brokerage is payable at the token-payment stage, before proceeding further with the transaction. It is separate from the property token, deposit, rent or purchase consideration payable directly between the parties. Nimra Properties records payment only when actually received and verified and does not hold or guarantee the property token.

If an agreed sale for which the full brokerage has been paid is subsequently cancelled, the ordinary brokerage refund is 1.70% of the agreed sale consideration to each paying party, with 0.30% retained from each party's 2% brokerage for coordination services already provided. For ₹50 lakh, each paid ₹1,00,000; the illustrative refund is ₹85,000 and retention ₹15,000 per party.

If an agreed rental for which brokerage has been paid is subsequently cancelled, the ordinary refund is two-thirds of the brokerage paid by the Seeker and Nimra Properties retains one-third. For ₹15,000 brokerage, the illustrative refund is ₹10,000 and retention ₹5,000. A rental Owner pays no brokerage.

These are ordinary cancellation calculations, not automatic forfeitures. Any retention is subject to applicable law, attributable cancellation reasons, services provided and reasonable compensation. Nimra Properties will review title or documentation defects, financing failure, fraud, default by another party and exceptional circumstances. Where Nimra Properties cancels, materially fails to provide the agreed service or the law requires it, the affected customer receives the applicable full refund or other remedy. Only the amount actually paid may be refunded; any approved refund and transfer are recorded separately. The parties' token, deposit and property payment refunds are governed by their separate transaction agreement and applicable law.

Any applicable statutory charges, third-party expenses or taxes are distinct from Nimra Properties' brokerage and must be disclosed before commitment. Earlier accepted agreements, including earlier paid visit agreements, keep their recorded terms. New guided visits remain free.

3. Property listings and Owner responsibilities

By submitting a listing, the Owner confirms that the Owner is entitled to list the property or has the necessary authority, and that the supplied property details, pricing, availability, photographs, videos and document declarations are accurate to the best of the Owner's knowledge. The Owner must inform Nimra Properties of material changes or if the property is no longer available.

The Owner authorises Nimra Properties to review the supplied listing information and, after review and applicable approval, publish the agreed public listing details and media. Private contact details, exact access information and private document declarations are used for authorised coordination and review rather than public display.

Nimra Properties may request clarification or documentation, refuse misleading or inappropriate content, and remove or update unavailable listings. A basic listing may remain available without an automatic expiry while the property is available.

The Owner must have appropriate rights to supplied media and must not include personal documents, private contact information or other inappropriate content in public listing media.

4. Free guided visits

Every new guided property visit arranged through Nimra Properties is free of cost. The Seeker may initially request visits for up to three selected properties, subject to available slots. A Nimra Properties representative coordinates and guides each visit.

A requested time is not a confirmed visit until Nimra Properties coordinates and confirms it. An Owner's availability, property access and representative availability may require a change. The Seeker and Owner should notify Nimra Properties as soon as possible if they cannot attend.

Free visit rescheduling and cancellation do not incur a Nimra Properties visit fee. The visit concerns the identified property and time; it does not itself create a purchase, lease or rental contract or make brokerage payable.

5. Optional property services, quotations and inspections

An optional service request (for example, photography, cleaning, painting or plumbing) is free to submit and is not itself a paid order. Nimra Properties may assess the scope and request a physical inspection before preparing a quotation. Any chargeable inspection must be disclosed and separately accepted in advance.

The quotation identifies scope, items, pricing, applicable taxes or third-party charges if any, advance payment, preferred date and time, and cancellation conditions. Opening a quotation does not authorise work or charges. Acceptance requires a separate affirmative action.

After the customer accepts the quotation, the agreed amount is payable in advance. Nimra Properties confirms the service schedule after payment is received and verified and availability is confirmed. Any material change to the scope, price or agreed schedule requires the customer's separate agreement. A quotation is not proof of payment; receipts are issued only for verified amounts actually received.

A customer who cancels at least 24 hours before the confirmed service start is eligible for a full refund of the verified advance. Within 24 hours, the ordinary voluntary cancellation policy does not offer a refund or guaranteed cancellation. Requests are reviewed rather than automatically refused or forfeited; any retained amount must reflect applicable law and reasonable documented costs. If Nimra Properties cancels or fails to deliver, the customer is entitled to the applicable full refund or other remedy. Statutory remedies and exceptional circumstances remain available.

Nimra Properties records actual service progress and payment separately. Accepted refund requests will be processed within a reasonable period as required by applicable law, with confirmation of the actual refund. Earlier accepted quotations retain the conditions agreed at the time.

6. Property verification, documents and transaction agreements

Property information and document declarations may be supplied by Owners or other third parties. The parties should independently verify the property's title, ownership, status, encumbrances, approvals, applicable registration, condition and transaction documents before completing a transaction.

Nimra Properties assists with coordination and information, but listing or visiting a property does not replace professional legal, valuation, tax or title verification. A property purchase or rental must be completed through the applicable legally required documents, signatures and registration. Applicable statutory protections and registration/disclosure requirements continue to apply.

7. Contact information, communications and records

By using a request or listing form, the customer provides relevant information for responding to the request, arranging property visits, coordinating services and keeping transaction records. Nimra Properties may communicate with the customer by the contact method supplied for these purposes. This does not constitute consent to unrelated marketing.

Nimra Properties will restrict private customer details and records to authorised purposes and access. Individual private form and quotation links should not be forwarded to unauthorised people. Customers may contact Nimra Properties to ask for corrections or to raise privacy-related concerns.

Electronic consent records identify the accepted terms version, related action and time. When a representative records customer consent on behalf of a customer, it is recorded as a representative's attestation rather than falsely identified as an online customer click.

Nimra Properties may send an email or WhatsApp acknowledgement containing the actual request, confirmation, agreed quotation or deal terms, consent version and applicable payment or refund status. An acknowledgement confirms a recorded action; it does not establish consent if the customer has not actually given it. A customer may reply for clarification or correction.

8. Questions, concerns and applicable law

Customers may raise questions, corrections, service concerns or disputes using the contact details shown below. Nimra Properties will acknowledge complaints and communicate the available next steps, aiming to acknowledge within 48 hours and resolve within one month where applicable.

These terms are subject to applicable Indian law and do not exclude or restrict a customer's rights, remedies or protections that cannot lawfully be excluded. Any dispute may be addressed through the applicable lawful dispute-resolution channels.

A new version of the terms will be identified separately. Changes do not silently replace the version accepted for an earlier action. A materially revised quotation or transaction agreement requires the applicable new acceptance.$nimra_terms$,'e610145590cd356210bc9bd06f50a872e6be7db3e7fe24baad6cfab821350a87');
create table public.nimra_terms_acceptances(
 id uuid primary key default gen_random_uuid(), record_kind text not null,record_id uuid not null, action text not null,
 version text not null references public.nimra_terms_documents(version),accepted_at timestamptz not null default clock_timestamp(), actor_id uuid,actor_role text not null,
 source text not null,assisted boolean not null,
 subject_owner_contact_id uuid, subject_owner_user_id uuid,
 unique(record_kind,record_id,action,version,accepted_at),
 check(actor_role in ('admin_attestation','owner','seeker','guest')),
 check((actor_role='admin_attestation')=assisted),check(source in ('website','private_link','phone','whatsapp')),
 check(record_kind not in ('property','property_application','owner_review') or subject_owner_contact_id is not null or subject_owner_user_id is not null)
);
alter table public.nimra_terms_acceptances enable row level security;
revoke all on public.nimra_terms_acceptances from public,anon,authenticated,service_role;
create function public.require_nimra_terms(version text,accepted boolean,assisted boolean default false) returns void
language plpgsql security definer set search_path='' as $$
begin
 if accepted is distinct from true or version is distinct from '2027-01-02-v2' then raise exception 'Read and accept the current Nimra terms before submitting';end if;
 if assisted is distinct from public.is_admin() then raise exception 'Admin must explicitly attest to customer consent; customers accept for themselves';end if;
end;$$;
-- Subject identity is snapshotted, never inferred from a later owner reassignment.
create function public.nimra_owner_subject_matches(subject_contact uuid,subject_user uuid,target_contact uuid,target_user uuid) returns boolean
language sql stable security definer set search_path='' as $$
 select (subject_contact is not null or subject_user is not null)
 and (subject_contact is null or subject_contact=target_contact)
 and (subject_user is null or subject_user=coalesce(target_user,c.auth_user_id))
 and not (target_user is not null and c.auth_user_id is not null and target_user<>c.auth_user_id)
 from (select 1) x left join public.seller_contacts c on c.id=target_contact;
$$;
revoke execute on function public.nimra_owner_subject_matches(uuid,uuid,uuid,uuid) from public,anon,authenticated,service_role;
create function public.record_nimra_terms(record_kind text,record_id uuid,action text,version text,accepted boolean,assisted boolean default false,source text default 'website') returns void
language plpgsql security definer set search_path='' as $$
 declare role_name text; owner_contact uuid; owner_user uuid; linked_user uuid;
begin
 perform public.require_nimra_terms(version,accepted,assisted);
 if record_id is null or record_kind is null or action is null or source not in ('website','private_link','phone','whatsapp') then raise exception 'Invalid acceptance record';end if;
 role_name:=case when assisted then 'admin_attestation' when public.customer_kind()='seller' then 'owner' when public.customer_kind()='buyer' then 'seeker' else 'guest' end;
 if record_kind='property_application' then
  select a.seller_contact_id,a.owner_user_id into strict owner_contact,owner_user from public.seller_applications a where a.id=record_id for share;
 elsif record_kind='property' then
  select p.seller_contact_id,p.seller_user_id into strict owner_contact,owner_user from public.properties p where p.id=record_id for share;
 elsif record_kind='owner_review' then
  select p.seller_contact_id,p.seller_user_id into strict owner_contact,owner_user from public.concierge_listing_reviews r join public.properties p on p.id=r.property_id where r.id=record_id and r.owner_contact_id is not distinct from p.seller_contact_id for share of r,p;
 end if;
 if record_kind in ('property','property_application','owner_review') then
  if owner_contact is not null then select c.auth_user_id into strict linked_user from public.seller_contacts c where c.id=owner_contact for share;end if;
  if owner_contact is null and owner_user is null or (owner_user is not null and linked_user is not null and owner_user<>linked_user) then raise exception 'Owner identity is missing or inconsistent';end if;
  owner_user:=coalesce(owner_user,linked_user);
 end if;
 insert into public.nimra_terms_acceptances(record_kind,record_id,action,version,actor_id,actor_role,source,assisted,subject_owner_contact_id,subject_owner_user_id)
 values(record_kind,record_id,action,version,auth.uid(),role_name,source,assisted,owner_contact,owner_user);
end;$$;
revoke execute on function public.require_nimra_terms(text,boolean,boolean),public.record_nimra_terms(text,uuid,text,text,boolean,boolean,text) from public,anon,authenticated,service_role;
create function public.admin_nimra_terms(record_kind text,record_id uuid) returns jsonb
language sql stable security definer set search_path='' as $$
 select case when public.is_admin() then coalesce(jsonb_agg(to_jsonb(a)||jsonb_build_object('document_sha256',d.sha256,'subject_matches_current_owner',case
 when admin_nimra_terms.record_kind='property' then (select coalesce(public.nimra_owner_subject_matches(a.subject_owner_contact_id,a.subject_owner_user_id,p.seller_contact_id,p.seller_user_id),false) from public.properties p where p.id=admin_nimra_terms.record_id)
 when admin_nimra_terms.record_kind='property_application' then (select coalesce(public.nimra_owner_subject_matches(a.subject_owner_contact_id,a.subject_owner_user_id,s.seller_contact_id,s.owner_user_id),false) from public.seller_applications s where s.id=admin_nimra_terms.record_id)
 when admin_nimra_terms.record_kind='owner_review' then (select coalesce(public.nimra_owner_subject_matches(a.subject_owner_contact_id,a.subject_owner_user_id,p.seller_contact_id,p.seller_user_id),false) from public.concierge_listing_reviews r join public.properties p on p.id=r.property_id where r.id=admin_nimra_terms.record_id)
 else null end) order by a.accepted_at desc),'[]'::jsonb) else '[]'::jsonb end
 from public.nimra_terms_acceptances a join public.nimra_terms_documents d on d.version=a.version where
 (a.record_kind=admin_nimra_terms.record_kind and a.record_id=admin_nimra_terms.record_id)
 or (admin_nimra_terms.record_kind='property' and ((a.record_kind='property_application' and exists(select 1 from public.seller_applications s where s.id=a.record_id and (s.property_id=admin_nimra_terms.record_id or s.id=(select p.application_id from public.properties p where p.id=admin_nimra_terms.record_id)))) or (a.record_kind='owner_review' and exists(select 1 from public.concierge_listing_reviews r where r.id=a.record_id and r.property_id=admin_nimra_terms.record_id))));
$$;
revoke execute on function public.admin_nimra_terms(text,uuid) from public,anon;
grant execute on function public.admin_nimra_terms(text,uuid) to authenticated;

create function public.submit_seller_application_with_terms(_data jsonb,terms_version text,accepted_terms boolean) returns uuid
language plpgsql security definer set search_path='' as $$ declare app uuid;
begin perform public.require_nimra_terms(terms_version,accepted_terms,false);
 app:=public.submit_seller_application(_data);
 perform public.record_nimra_terms('property_application',app,'property_listing_submit',terms_version,accepted_terms,false,'website');return app;end;$$;
create function public.resubmit_seller_application_with_terms(application uuid,_data jsonb,terms_version text,accepted_terms boolean) returns uuid
language plpgsql security definer set search_path='' as $$ declare app uuid;
begin
 perform public.require_nimra_terms(terms_version,accepted_terms,false);
 if public.customer_kind()<>'seller' or jsonb_typeof(_data)<>'object' or coalesce(_data->>'status','pending_review')<>'pending_review' or exists(select 1 from jsonb_array_elements_text(coalesce(_data->'photo_paths','[]'::jsonb)) p where split_part(p,'/',1)<>auth.uid()::text and not exists(select 1 from public.seller_applications a where a.id=application and p=any(a.photo_paths))) then raise exception 'Invalid submission';end if;
 update public.seller_applications a set title=trim(_data->>'title'),category=_data->>'category',purpose=_data->>'purpose',property_type=_data->>'property_type',locality=_data->>'locality',city=_data->>'city',expected_price=nullif(_data->>'expected_price','')::numeric,details=coalesce(_data->'details','{}'),photo_paths=array(select jsonb_array_elements_text(coalesce(_data->'photo_paths','[]'))),owner_name=trim(_data->>'owner_name'),owner_phone=trim(_data->>'owner_phone'),owner_email=(select email from auth.users where id=auth.uid()),status='pending_review' where a.id=application and a.owner_user_id=auth.uid() and a.status='changes_requested' and a.property_id is null returning id into app;
 if app is null then raise exception 'Application is no longer open for editing';end if;
 perform public.record_nimra_terms('property_application',app,'property_listing_resubmit',terms_version,accepted_terms,false,'website');return app;
end;$$;
drop policy if exists "seller applications own edit" on public.seller_applications;
create function public.save_revision_with_terms(pid uuid,expected uuid,listed_at timestamptz,proposed jsonb,submit_review boolean,restart boolean,terms_version text,accepted_terms boolean) returns void
language plpgsql security definer set search_path='' as $$
begin if submit_review then perform public.require_nimra_terms(terms_version,accepted_terms,false);end if;
 perform public.save_revision(pid,expected,listed_at,proposed,submit_review,restart);
 if submit_review then perform public.record_nimra_terms('property',pid,'property_revision_submit',terms_version,accepted_terms,false,'website');end if;
end;$$;
create function public.submit_concierge_owner_review_with_terms(review uuid,token text,patch jsonb,notes text,permission boolean,expected_revision integer,terms_version text,accepted_terms boolean) returns void
language plpgsql security definer set search_path='' as $$
begin perform public.require_nimra_terms(terms_version,accepted_terms,false);
 perform public.submit_concierge_owner_review_versioned(review,token,patch,notes,permission,expected_revision);
 perform public.record_nimra_terms('owner_review',review,'owner_review_submit',terms_version,accepted_terms,false,'private_link');
end;$$;
create or replace function public.request_guided_visit_slots(selections jsonb, request_key uuid, remarks text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare customer public.buyer_profiles; prior public.guided_visit_batches; contact uuid; req uuid; item record;
 receipt jsonb:='[]'::jsonb; purpose text;
begin
 if public.customer_kind()<>'buyer' or request_key is null then raise exception 'Seeker account required';end if;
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
$$;

create function public.request_guided_visit_slots_with_terms(selections jsonb,request_key uuid,remarks text,terms_version text,accepted_terms boolean) returns jsonb
language plpgsql security definer set search_path='' as $$ declare receipt jsonb; item jsonb;
begin perform public.require_nimra_terms(terms_version,accepted_terms,false);
 receipt:=public.request_guided_visit_slots(selections,request_key,remarks);
 for item in select * from jsonb_array_elements(receipt) loop
 if not exists(select 1 from public.nimra_terms_acceptances a where a.record_kind='visit' and a.record_id=(item->>'id')::uuid and a.action='guided_visit_request') then
 perform public.record_nimra_terms('visit',(item->>'id')::uuid,'guided_visit_request',terms_version,accepted_terms,false,'website');end if;
 end loop;return receipt;end;$$;
create or replace function public.submit_concierge_visit_slots(requirement uuid, collection uuid, token text, access_secret text, selections jsonb, request_key uuid, contact_confirmed boolean)
returns jsonb language plpgsql security definer set search_path='' as $$
declare item record; receipt jsonb:='[]'::jsonb; prior public.guided_visit_batches;
begin
 if contact_confirmed is distinct from true or request_key is null or not(public.concierge_can_read(requirement,access_secret) or
   exists(select 1 from public.concierge_collections c where c.id=collection and c.requirement_id=requirement and public.concierge_collection_access(collection,token,access_secret)))
 then raise exception 'Open your current requirement or collection before requesting a visit';end if;
 if jsonb_typeof(selections) is distinct from 'array' or jsonb_array_length(selections) not between 1 and 3
   or (select count(distinct x->>'property_id') from jsonb_array_elements(selections) x)<>jsonb_array_length(selections)
 then raise exception 'Choose one to three distinct properties';end if;
 perform pg_advisory_xact_lock(hashtext('nimra-guided-group-calendar'));
 select * into prior from public.guided_visit_batches b where b.request_key=submit_concierge_visit_slots.request_key;
 if found then
  if prior.requirement_id<>requirement or prior.selections<>selections then raise exception 'Request key already used';end if;
  return prior.receipt;
 end if;
 if collection is not null and (not public.concierge_collection_access(collection,token,access_secret)
   or jsonb_array_length(selections)<>(select count(*) from public.concierge_collection_properties cp join jsonb_array_elements(selections) x on cp.property_id=(x->>'property_id')::uuid where cp.collection_id=collection))
 then raise exception 'Choose listings from the current collection';end if;
 if (select count(*) from public.concierge_visit_selections s join public.appointments a on a.id=s.appointment_id where s.requirement_id=requirement and a.status not in ('completed','cancelled','no_show'))+jsonb_array_length(selections)>3
 then raise exception 'This requirement already has open visits';end if;
 for item in select (x->>'property_id')::uuid pid,(x->>'date')::date as visit_day,(x->>'time')::time start_time from jsonb_array_elements(selections) x loop
   receipt:=receipt||jsonb_build_array(public.create_guided_visit_participant(requirement,collection,item.pid,item.visit_day,item.start_time,null));
 end loop;
 insert into public.guided_visit_batches values(request_key,requirement,selections,receipt,now());
 return receipt;
end;
$$;

create function public.submit_concierge_visit_slots_with_terms(requirement uuid,collection uuid,token text,access_secret text,selections jsonb,request_key uuid,contact_confirmed boolean,terms_version text,accepted_terms boolean,assisted boolean default false) returns jsonb
language plpgsql security definer set search_path='' as $$ declare receipt jsonb; item jsonb; channel text;
begin perform public.require_nimra_terms(terms_version,accepted_terms,assisted);
 select case when assisted then case when c.contact_via='whatsapp' then 'whatsapp' else 'phone' end else 'private_link' end into channel from public.concierge_requirements r join public.concierge_contacts c on c.id=r.contact_id where r.id=requirement;
 receipt:=public.submit_concierge_visit_slots(requirement,collection,token,access_secret,selections,request_key,contact_confirmed);
 for item in select * from jsonb_array_elements(receipt) loop
 if not exists(select 1 from public.nimra_terms_acceptances a where a.record_kind='visit' and a.record_id=(item->>'id')::uuid and a.action='guided_visit_request') then
 perform public.record_nimra_terms('visit',(item->>'id')::uuid,'guided_visit_request',terms_version,accepted_terms,assisted,channel);end if;
 end loop;return receipt;end;$$;
create function public.admin_add_guided_visit_with_terms(requirement uuid,property uuid,visit_date date,visit_time time,reason text,terms_version text,accepted_terms boolean) returns jsonb
language plpgsql security definer set search_path='' as $$ declare receipt jsonb;
begin perform public.require_nimra_terms(terms_version,accepted_terms,true);
 receipt:=public.admin_add_guided_visit(requirement,property,visit_date,visit_time,reason);
 perform public.record_nimra_terms('visit',(receipt->>'id')::uuid,'guided_visit_request',terms_version,accepted_terms,true,'phone');return receipt;end;$$;
revoke execute on function public.submit_seller_application(jsonb),public.save_revision(uuid,uuid,timestamptz,jsonb,boolean,boolean),public.submit_concierge_owner_review_versioned(uuid,text,jsonb,text,boolean,integer),public.request_guided_visit_slots(jsonb,uuid,text),public.submit_concierge_visit_slots(uuid,uuid,text,text,jsonb,uuid,boolean),public.admin_add_guided_visit(uuid,uuid,date,time,text) from public,anon,authenticated;
revoke execute on function public.submit_seller_application_with_terms(jsonb,text,boolean),public.resubmit_seller_application_with_terms(uuid,jsonb,text,boolean),public.save_revision_with_terms(uuid,uuid,timestamptz,jsonb,boolean,boolean,text,boolean),public.submit_concierge_owner_review_with_terms(uuid,text,jsonb,text,boolean,integer,text,boolean),public.request_guided_visit_slots_with_terms(jsonb,uuid,text,text,boolean),public.submit_concierge_visit_slots_with_terms(uuid,uuid,text,text,jsonb,uuid,boolean,text,boolean,boolean),public.admin_add_guided_visit_with_terms(uuid,uuid,date,time,text,text,boolean) from public,anon,authenticated;
grant execute on function public.submit_seller_application_with_terms(jsonb,text,boolean),public.resubmit_seller_application_with_terms(uuid,jsonb,text,boolean),public.save_revision_with_terms(uuid,uuid,timestamptz,jsonb,boolean,boolean,text,boolean),public.request_guided_visit_slots_with_terms(jsonb,uuid,text,text,boolean),public.admin_add_guided_visit_with_terms(uuid,uuid,date,time,text,text,boolean) to authenticated;
grant execute on function public.submit_concierge_owner_review_with_terms(uuid,text,jsonb,text,boolean,integer,text,boolean),public.submit_concierge_visit_slots_with_terms(uuid,uuid,text,text,jsonb,uuid,boolean,text,boolean,boolean) to anon,authenticated;
commit;
