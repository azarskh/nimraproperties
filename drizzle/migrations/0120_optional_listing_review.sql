begin;
-- A private Owner review is an optional coordination tool, not a second consent gate.
-- The independent 0104/0108 versioned Terms trigger remains unchanged.
create function public.nimra_listing_review_unresolved(target public.properties) returns boolean
language sql stable security definer set search_path='' as $$
 select coalesce((select review.status='changes_requested' and review.owner_contact_id=(target).seller_contact_id
    and not exists(select 1 from public.nimra_terms_acceptances a
      where a.record_kind='property' and a.record_id=(target).id and a.action='owner_listing_terms_attested'
        and a.actor_role='admin_attestation' and a.assisted and a.source in ('phone','whatsapp')
        and a.accepted_at>=review.responded_at
        and public.nimra_owner_subject_matches(a.subject_owner_contact_id,a.subject_owner_user_id,(target).seller_contact_id,(target).seller_user_id))
   from public.concierge_listing_reviews review where review.property_id=(target).id order by review.version desc limit 1),false);
$$;
revoke execute on function public.nimra_listing_review_unresolved(public.properties) from public,anon,authenticated,service_role;
create or replace function public.require_concierge_listing_permission() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if old.status<>'draft' or new.status<>'published' then return new;end if;
  if coalesce(new.price,0)<=0 then raise exception 'Set an asking price before publishing the draft';end if;
  if public.nimra_listing_review_unresolved(new)
  then raise exception 'Review the Owner correction request before publishing; update the saved draft and resolve the request or record their explicit approval';end if;
  return new;
end;
$$;

-- Return only source labels for the requested Admin records, based on genuine attributed
-- self-submission evidence rather than whether an Owner account merely exists.
create function public.admin_listing_application_origins(applications uuid[]) returns jsonb
language sql stable security definer set search_path='' as $$
 select case when public.is_admin() and cardinality(applications)<=1000 then coalesce(jsonb_object_agg(s.id::text,
 case when exists(select 1 from public.nimra_terms_acceptances a where a.record_kind='property_application'
   and a.record_id=s.id and a.action in ('property_listing_submit','property_listing_resubmit')
   and a.actor_role='owner' and not a.assisted and a.source='website' and a.actor_id=s.owner_user_id
   and public.nimra_owner_subject_matches(a.subject_owner_contact_id,a.subject_owner_user_id,s.seller_contact_id,s.owner_user_id))
 then 'owner_submitted' else 'application_origin_unverified' end),'{}'::jsonb) else '{}'::jsonb end
 from public.seller_applications s where s.id=any(applications);
$$;
revoke execute on function public.admin_listing_application_origins(uuid[]) from public,anon,service_role;
grant execute on function public.admin_listing_application_origins(uuid[]) to authenticated;
create function public.admin_listing_publication_workflow(property uuid) returns jsonb
language sql stable security definer set search_path='' as $$
 select case when public.is_admin() then jsonb_build_object(
  'terms_ready',public.nimra_listing_has_current_terms(p),
  'review_unresolved',public.nimra_listing_review_unresolved(p),
  'has_review',exists(select 1 from public.concierge_listing_reviews r where r.property_id=p.id),
  'review_has_changes',coalesce((select r.status='changes_requested' or r.owner_changes<>'{}'::jsonb from public.concierge_listing_reviews r where r.property_id=p.id order by r.version desc limit 1),false),
  'origin',case when p.application_id is null then 'admin_assisted'
   else coalesce(public.admin_listing_application_origins(array[p.application_id])->>p.application_id::text,'application_origin_unverified') end)
 else null end from public.properties p where p.id=property;
$$;
revoke execute on function public.admin_listing_publication_workflow(uuid) from public,anon,service_role;
grant execute on function public.admin_listing_publication_workflow(uuid) to authenticated;
commit;
