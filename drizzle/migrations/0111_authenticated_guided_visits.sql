begin;
-- Preserve the original contact on a previously guest-submitted requirement.
-- Never link a person based on an email/phone alone; require its valid private
-- capability and the matching authenticated Seeker contact.
alter table public.concierge_requirements add column linked_from_contact_id uuid references public.concierge_contacts(id);
create function public.link_guided_visit_seeker(req_id uuid, collection_id uuid, link_token text, access_secret text) returns void
language plpgsql security definer set search_path='' as $$
declare req public.concierge_requirements; contact public.concierge_contacts; buyer public.buyer_profiles; target uuid;
begin
 if public.customer_kind() <> 'buyer' or auth.uid() is null then raise exception 'Seeker account required';end if;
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
end;$$;
revoke execute on function public.link_guided_visit_seeker(uuid,uuid,text,text) from public,anon,authenticated,service_role;
create or replace function public.submit_concierge_visit_slots_with_terms(requirement uuid,collection uuid,token text,access_secret text,selections jsonb,request_key uuid,contact_confirmed boolean,terms_version text,accepted_terms boolean,assisted boolean default false) returns jsonb
language plpgsql security definer set search_path='' as $$ declare receipt jsonb; item jsonb; channel text;
begin
 perform public.require_nimra_terms(terms_version,accepted_terms,assisted);
 perform pg_advisory_xact_lock(hashtext('nimra-guided-group-calendar'));
 if assisted then
   if not public.is_admin() then raise exception 'Admin attestation required';end if;
 else
   perform public.link_guided_visit_seeker(requirement,collection,token,access_secret);
 end if;
 select case when assisted then case when c.contact_via='whatsapp' then 'whatsapp' else 'phone' end else 'private_link' end into channel
 from public.concierge_requirements r join public.concierge_contacts c on c.id=r.contact_id where r.id=requirement;
 receipt:=public.submit_concierge_visit_slots(requirement,collection,token,access_secret,selections,request_key,contact_confirmed);
 for item in select * from jsonb_array_elements(receipt) loop
 if not exists(select 1 from public.nimra_terms_acceptances a where a.record_kind='visit' and a.record_id=(item->>'id')::uuid and a.action='guided_visit_request') then
 perform public.record_nimra_terms('visit',(item->>'id')::uuid,'guided_visit_request',terms_version,accepted_terms,assisted,channel);end if;
 end loop;return receipt;end;$$;
revoke execute on function public.submit_concierge_visit_slots_with_terms(uuid,uuid,text,text,jsonb,uuid,boolean,text,boolean,boolean) from public,anon,authenticated;
grant execute on function public.submit_concierge_visit_slots_with_terms(uuid,uuid,text,text,jsonb,uuid,boolean,text,boolean,boolean) to authenticated;
-- Direct public scheduling also requires a valid email on the authenticated
-- profile; existing appointment/contact history is not changed.
create or replace function public.request_guided_visit_slots_with_terms(selections jsonb,request_key uuid,remarks text,terms_version text,accepted_terms boolean) returns jsonb
language plpgsql security definer set search_path='' as $$ declare receipt jsonb; item jsonb;
begin
 perform public.require_nimra_terms(terms_version,accepted_terms,false);
 if public.customer_kind()<>'buyer' or not exists(select 1 from public.buyer_profiles b where b.user_id=auth.uid()
 and nullif(trim(b.email),'') is not null and b.email ~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$')
 then raise exception 'Complete your Seeker profile with a valid email';end if;
 receipt:=public.request_guided_visit_slots(selections,request_key,remarks);
 for item in select * from jsonb_array_elements(receipt) loop
 if not exists(select 1 from public.nimra_terms_acceptances a where a.record_kind='visit' and a.record_id=(item->>'id')::uuid and a.action='guided_visit_request') then
 perform public.record_nimra_terms('visit',(item->>'id')::uuid,'guided_visit_request',terms_version,accepted_terms,false,'website');end if;
 end loop;return receipt;end;$$;
-- Old paid/free wrapper must not bypass current slot scheduling and terms.
revoke execute on function public.request_managed_visit(uuid[],date,time,uuid,text) from public,anon,authenticated;
-- Leave ordinary Contact messages, existing enquiries, existing visits, and
-- admin follow-up data in place; only new property-linked enquiries are closed.
create function public.reject_retired_property_enquiry() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.property_id is not null or new.property_ref is not null or new.kind='interest' then
   raise exception 'Schedule a guided visit through your Seeker account';
 end if;
 return new;
end;$$;
revoke execute on function public.reject_retired_property_enquiry() from public,anon,authenticated,service_role;
create trigger reject_retired_property_enquiry before insert on public.enquiries for each row execute function public.reject_retired_property_enquiry();
commit;
