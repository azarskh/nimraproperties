begin;
-- Preserve prior published data without inventing acceptance. Future publish transitions require evidence.
create function public.admin_attest_property_terms(property uuid,terms_version text,accepted_terms boolean,source text) returns void
language plpgsql security definer set search_path='' as $$
begin
 if public.is_admin() is distinct from true then raise exception 'Administrator required' using errcode='42501';end if;
 perform public.require_nimra_terms(terms_version,accepted_terms,true);
 if source not in ('phone','whatsapp') or not exists(select 1 from public.properties p where p.id=property and p.status='draft' and p.deleted_at is null) then raise exception 'Select a valid property draft and customer consent channel';end if;
 perform public.record_nimra_terms('property',property,'owner_listing_terms_attested',terms_version,accepted_terms,true,source);
end;$$;
revoke execute on function public.admin_attest_property_terms(uuid,text,boolean,text) from public,anon;
grant execute on function public.admin_attest_property_terms(uuid,text,boolean,text) to authenticated;
create function public.nimra_listing_has_current_terms(target public.properties) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.nimra_terms_acceptances a where a.version='2027-01-02-v2' and public.nimra_owner_subject_matches(a.subject_owner_contact_id,a.subject_owner_user_id,(target).seller_contact_id,(target).seller_user_id) and (
  (a.record_kind='property' and a.record_id=(target).id and a.action in ('property_revision_submit','owner_listing_terms_attested'))
  or (a.record_kind='property_application' and a.action in ('property_listing_submit','property_listing_resubmit')
    and exists(select 1 from public.seller_applications s where s.id=a.record_id and (s.property_id=(target).id or s.id=(target).application_id)))
  or (a.record_kind='owner_review' and a.action='owner_review_submit' and exists(select 1 from public.concierge_listing_reviews r where r.id=a.record_id and r.property_id=(target).id and r.status='approved' and r.revoked_at is null and r.content_hash=public.concierge_listing_hash(target) and r.media_hash=public.concierge_review_media_hash((target).id)))
 ));
$$;
revoke execute on function public.nimra_listing_has_current_terms(public.properties) from public,anon,authenticated,service_role;
create function public.admin_listing_publication_consent(property uuid) returns boolean
language sql stable security definer set search_path='' as $$
 select case when public.is_admin() then coalesce((select public.nimra_listing_has_current_terms(p) from public.properties p where p.id=property),false) else false end;
$$;
revoke execute on function public.admin_listing_publication_consent(uuid) from public,anon,service_role;
grant execute on function public.admin_listing_publication_consent(uuid) to authenticated;
create function public.require_nimra_listing_terms_for_publication() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if new.status<>'published' or (tg_op='UPDATE' and old.status='published') then return new;end if;
 if public.nimra_listing_has_current_terms(new) is distinct from true then raise exception 'Obtain approval of the current Nimra Terms & Conditions from the Owner before publishing';end if;
 return new;
end;$$;
revoke execute on function public.require_nimra_listing_terms_for_publication() from public,anon,authenticated;
create trigger require_nimra_listing_terms_publish before insert or update of status on public.properties for each row execute function public.require_nimra_listing_terms_for_publication();
commit;
