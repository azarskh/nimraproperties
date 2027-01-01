begin;

-- Extra, independently expiring tracking links let staff share an offered
-- quotation without rotating the customer's already-issued capability.
-- Only the hash is stored. No table access is granted to API roles.
create table public.concierge_service_share_links (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.concierge_service_requests(id) on delete cascade,
  token_hash bytea not null unique,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default(now()+interval '30 days'),
  revoked_at timestamptz,
  created_by uuid references auth.users(id) on delete set null
);
alter table public.concierge_service_share_links enable row level security;
revoke all on public.concierge_service_share_links from public,anon,authenticated,service_role;
create index concierge_service_share_links_active on public.concierge_service_share_links(request_id,expires_at)
  where revoked_at is null;

create function public.admin_issue_concierge_service_link(request uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare token text:=replace(gen_random_uuid()::text||gen_random_uuid()::text,'-','');
  locked_request uuid; expires timestamptz;
begin
  if not public.is_admin() then raise exception 'Administrator required';end if;
  select r.id into locked_request from public.concierge_service_requests r
    join public.concierge_contacts c on c.id=r.contact_id
    where r.id=request and c.verified_at is not null for update of r;
  if not found then raise exception 'Verify the customer before preparing a private tracking link';end if;
  if (select count(*) from public.concierge_service_share_links l where l.request_id=locked_request
      and l.revoked_at is null and l.expires_at>now()) >=20
  then raise exception 'Too many active private links. Explicitly replace the previous links to continue.';end if;
  insert into public.concierge_service_share_links(request_id,token_hash,created_by)
    values(locked_request,public.concierge_token_hash(token),auth.uid())
    returning expires_at into expires;
  return jsonb_build_object('token',token,'expires_at',expires);
end;
$$;
revoke execute on function public.admin_issue_concierge_service_link(uuid) from public,anon;
grant execute on function public.admin_issue_concierge_service_link(uuid) to authenticated;

create or replace function public.concierge_service_access(request uuid, token text) returns boolean
language sql stable security definer set search_path='' as $$
  select exists(select 1 from public.concierge_service_requests r join public.concierge_contacts c on c.id=r.contact_id
    where r.id=request and public.customer_kind()<>'locked'
    and (public.is_admin() or c.account_id=auth.uid()
      or (r.expires_at>now() and r.token_hash=public.concierge_token_hash(token))
      or (c.verified_at is not null and exists(select 1 from public.concierge_service_share_links l
        where l.request_id=r.id and l.revoked_at is null and l.expires_at>now()
          and l.token_hash=public.concierge_token_hash(token)))))
$$;
revoke execute on function public.concierge_service_access(uuid,text) from public,anon,authenticated;

-- Manual replacement is still the explicit security operation. Lock the same
-- request row before revoking every previous private link (including extras).
create or replace function public.admin_service_share_link(request uuid) returns text
language plpgsql security definer set search_path='' as $$
declare token text:=replace(gen_random_uuid()::text||gen_random_uuid()::text,'-','');
begin
  if not public.is_admin() then raise exception 'Administrator required';end if;
  update public.concierge_service_requests r
    set token_hash=public.concierge_token_hash(token),expires_at=now()+interval '30 days'
    where r.id=request and exists(select 1 from public.concierge_contacts c where c.id=r.contact_id and c.verified_at is not null);
  if not found then raise exception 'Verify the sale or service contact before replacing the link';end if;
  update public.concierge_service_share_links l set revoked_at=now()
    where l.request_id=request and l.revoked_at is null;
  return token;
end;
$$;
revoke execute on function public.admin_service_share_link(uuid) from public,anon;
grant execute on function public.admin_service_share_link(uuid) to authenticated;
commit;
