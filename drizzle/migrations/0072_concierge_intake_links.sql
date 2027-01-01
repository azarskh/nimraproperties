begin;

create table public.concierge_intake_links (
  id uuid primary key default gen_random_uuid(),
  contact_id uuid not null references public.concierge_contacts(id),
  token_hash bytea not null unique,
  source text not null check(source in ('whatsapp','phone')),
  expires_at timestamptz not null default (now()+interval '7 days'),
  revoked_at timestamptz,
  requirement_id uuid unique references public.concierge_requirements(id),
  created_at timestamptz not null default now(),
  created_by uuid not null references auth.users(id)
);
alter table public.concierge_intake_links enable row level security;
revoke all on public.concierge_intake_links from public,anon,authenticated;

create function public.prepare_concierge_intake(contact uuid, channel text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare link uuid; token text:=replace(gen_random_uuid()::text||gen_random_uuid()::text,'-','');
begin
  if not public.is_admin() or channel is null or channel not in ('whatsapp','phone')
  then raise exception 'Administrator required';end if;
  perform 1 from public.concierge_contacts c where c.id=contact and c.verified_at is not null
    and c.contact_via=channel for update;
  if not found then raise exception 'Confirm the contact and their preferred channel first';end if;
  update public.concierge_intake_links set revoked_at=now()
    where contact_id=contact and revoked_at is null and requirement_id is null;
  insert into public.concierge_intake_links(contact_id,token_hash,source,created_by)
    values(contact,public.concierge_token_hash(token),channel,auth.uid()) returning id into link;
  return jsonb_build_object('id',link,'token',token);
end;
$$;

create function public.concierge_intake_link_available(link uuid, token text)
returns boolean language sql stable security definer set search_path='' as $$
  select exists(select 1 from public.concierge_intake_links l where l.id=link
    and l.token_hash=public.concierge_token_hash(token) and l.requirement_id is null
    and l.revoked_at is null and l.expires_at>now() and public.customer_kind()<>'locked')
$$;

create function public.revoke_concierge_intake(link uuid)
returns void language plpgsql security definer set search_path='' as $$
begin
  if not public.is_admin() then raise exception 'Administrator required';end if;
  update public.concierge_intake_links set revoked_at=coalesce(revoked_at,now()) where id=link;
end;
$$;

create function public.submit_concierge_linked_intake(
  link uuid, token text, criteria jsonb, request_key uuid, access_secret text, consent boolean
) returns jsonb language plpgsql security definer set search_path='' as $$
declare l public.concierge_intake_links; r public.concierge_requirements;
  secret bytea:=public.concierge_token_hash(access_secret);
begin
  if public.customer_kind()='locked' or consent is distinct from true or secret is null or request_key is null
  then raise exception 'Confirm permission to follow up';end if;
  select * into strict l from public.concierge_intake_links x where x.id=link
    and x.token_hash=public.concierge_token_hash(token) and x.expires_at>now() and x.revoked_at is null for update;
  if l.requirement_id is not null then
    select * into strict r from public.concierge_requirements x where x.id=l.requirement_id
      and x.request_key=submit_concierge_linked_intake.request_key and x.guest_secret_hash=secret;
    return jsonb_build_object('id',r.id,'reference',r.reference);
  end if;
  perform public.concierge_validate_criteria(criteria);
  insert into public.concierge_requirements(contact_id,source,criteria,request_key,guest_secret_hash)
    values(l.contact_id,l.source,criteria,request_key,secret) returning * into r;
  update public.concierge_intake_links set requirement_id=r.id where id=link;
  update public.concierge_contacts set consent_at=now(),updated_at=now() where id=l.contact_id;
  return jsonb_build_object('id',r.id,'reference',r.reference);
end;
$$;

-- The browser-issued tracking secret also works for a requirement created
-- using the recipient's verified, purpose-scoped intake invitation.
create or replace function public.concierge_can_read(requirement uuid, access_secret text) returns boolean
language sql stable security definer set search_path='' as $$
  select exists(select 1 from public.concierge_requirements r join public.concierge_contacts c on c.id=r.contact_id
    where r.id=requirement and public.customer_kind()<>'locked'
    and (public.is_admin() or c.account_id=auth.uid() or (
      (r.source='website' and c.account_id is null or exists(select 1 from public.concierge_intake_links l
        where l.requirement_id=r.id and l.revoked_at is null))
      and r.created_at>now()-interval '30 days'
      and r.guest_secret_hash=public.concierge_token_hash(access_secret)
    )))
$$;

revoke execute on function public.prepare_concierge_intake(uuid,text),public.revoke_concierge_intake(uuid) from public,anon;
grant execute on function public.prepare_concierge_intake(uuid,text),public.revoke_concierge_intake(uuid) to authenticated;
revoke execute on function public.concierge_intake_link_available(uuid,text),
  public.submit_concierge_linked_intake(uuid,text,jsonb,uuid,text,boolean) from public;
grant execute on function public.concierge_intake_link_available(uuid,text),
  public.submit_concierge_linked_intake(uuid,text,jsonb,uuid,text,boolean) to anon,authenticated;

commit;
