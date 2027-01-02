-- Separate final release switch. Deploy compatible role-specific frontend first.
-- Never silently enable a pre-existing inconsistent dual identity or staff profile.
begin;
do $gate$
begin
 if exists(select 1 from public.buyer_profiles b join public.seller_profiles o using(user_id)) then
  raise exception 'Existing dual identities require an explicit reconciliation before this one-time release switch';end if;
 if not exists(select 1 from pg_attribute where attrelid='public.concierge_service_requests'::regclass and attname='requester_role' and not attisdropped)
 or to_regprocedure('public.customer_notifications_for_role(text)') is null
 or to_regprocedure('public.calendar_items_for_role(text)') is null
 or to_regprocedure('public.submit_concierge_services_with_terms_for_role(text,jsonb,uuid,text,text,boolean,boolean)') is null
 or to_regprocedure('public.mark_customer_notifications_for_role(text,uuid,boolean)') is null then
  raise exception 'Required role-aware service, calendar and notification migrations are missing';end if;
end $gate$;
create or replace function public.dual_customer_profiles_enabled() returns boolean
language sql immutable security definer set search_path='' as $$select true$$;
revoke all on function public.dual_customer_profiles_enabled() from public,anon,authenticated;
notify pgrst,'reload schema';
commit;
