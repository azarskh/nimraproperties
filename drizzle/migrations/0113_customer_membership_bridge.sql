-- Phase 1 of shared authentication: expose role membership without relaxing legacy
-- authorization. Dual-role activation is intentionally closed until every owner,
-- seeker and mixed-scope RPC plus account lifecycle path has been migrated.
begin;

create function public.customer_access() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare uid uuid:=auth.uid(); kind text; owner_member boolean; seeker_member boolean;
begin
  if uid is null then
    return jsonb_build_object('owner',false,'seeker',false,'admin',false,'locked',false,'dual_enabled',false);
  end if;
  kind:=public.customer_kind();
  if kind='admin' then
    return jsonb_build_object('owner',false,'seeker',false,'admin',true,'locked',false,'dual_enabled',false);
  end if;
  select exists(select from public.seller_profiles p where p.user_id=uid),
         exists(select from public.buyer_profiles p where p.user_id=uid)
    into owner_member,seeker_member;
  -- If inconsistent data is ever encountered, do not claim access to either
  -- role under the new interface. Existing legacy behavior is untouched.
  if kind='locked' or (owner_member and seeker_member) then
    return jsonb_build_object('owner',false,'seeker',false,'admin',false,'locked',true,'dual_enabled',false);
  end if;
  return jsonb_build_object('owner',owner_member and kind='seller',
    'seeker',seeker_member and kind='buyer','admin',false,'locked',false,'dual_enabled',false);
end $$;

-- Internal check for migration authors. The active membership must be decided
-- by the database, not a route, caller-supplied UID or browser role selector.
create function public.has_active_customer_role(p_role text) returns boolean
language sql stable security definer set search_path='' as $$
  select case when p_role in ('owner','seeker') then
    coalesce((public.customer_access()->>p_role)::boolean,false)
    else false end
$$;

create function public.activate_customer_profile(p_role text,p_name text,p_phone text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare access jsonb;
begin
  if auth.uid() is null then
    raise exception 'Sign in to manage your profiles' using errcode='42501';
  end if;
  if p_role is null or p_role not in ('owner','seeker') then
    raise exception 'Choose Owner or Seeker' using errcode='22023';
  end if;
  -- Existing role activation is idempotent and never overwrites profile data.
  access:=public.customer_access();
  if coalesce((access->>'admin')::boolean,false)
     or coalesce((access->>'locked')::boolean,false)
     or exists(select 1 from public.user_roles r where r.user_id=auth.uid()) then
    raise exception 'Customer profile activation is unavailable for this account' using errcode='42501';
  end if;
  if coalesce((access->>p_role)::boolean,false) then return access; end if;
  -- Hard release gate: do not remove this until role-specific RLS, shared
  -- concierge context, invitation/recovery, suspension/deletion and legacy
  -- RPC review have passed the complete dual-account rollback suite.
  raise exception 'Adding another customer profile is not available yet' using errcode='0A000';
end $$;

revoke all on function public.customer_access(),public.has_active_customer_role(text),
  public.activate_customer_profile(text,text,text) from public,anon,authenticated;
grant execute on function public.customer_access(),public.activate_customer_profile(text,text,text) to authenticated;
-- has_active_customer_role is internal only. Later role-specific RLS policies
-- may require an explicit authenticated grant, which should be reviewed then.

notify pgrst,'reload schema';
commit;
