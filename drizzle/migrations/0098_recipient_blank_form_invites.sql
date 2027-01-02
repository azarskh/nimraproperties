begin;

-- Recipient-specific blank invitations contain no customer data in the link.
-- They open the ordinary public form and never bypass login, consent or RLS.
create table public.blank_form_invites (
  id uuid primary key default gen_random_uuid(),
  kind text not null check(kind in ('blank_seeker','blank_owner','blank_service')),
  recipient_name text not null check(length(trim(recipient_name)) between 2 and 100),
  recipient_phone text not null check(recipient_phone ~ '^\+[1-9][0-9]{7,14}$'),
  token_hash bytea not null unique,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default(now()+interval '14 days'),
  created_by uuid not null references auth.users(id),
  revoked_at timestamptz,
  record_id uuid,
  reference text,
  responded_at timestamptz,
  responded_by uuid references auth.users(id),
  unique(kind,record_id),
  check((record_id is null)=(responded_at is null))
);
alter table public.blank_form_invites enable row level security;
revoke all on public.blank_form_invites from public,anon,authenticated,service_role;
alter table public.shared_form_events drop constraint shared_form_events_kind_check;
alter table public.shared_form_events add constraint shared_form_events_kind_check
  check(kind in ('seeker_intake','collection','owner_review','service_tracking','visit_feedback','blank_seeker','blank_owner','blank_service'));

create function public.admin_prepare_blank_form(kind text,recipient_name text,recipient_phone text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare result public.blank_form_invites; token text:=replace(gen_random_uuid()::text||gen_random_uuid()::text,'-',''); phone text:=public.concierge_phone(recipient_phone);
begin
  if not public.is_admin() then raise exception 'Administrator required';end if;
  if kind is null or kind not in ('blank_seeker','blank_owner','blank_service')
    or coalesce(length(trim(recipient_name)),0) not between 2 and 100 or phone is null
  then raise exception 'Choose a form and enter the recipient name and valid phone';end if;
  insert into public.blank_form_invites(kind,recipient_name,recipient_phone,token_hash,created_by)
  values($1,trim($2),phone,public.concierge_token_hash(token),auth.uid()) returning * into result;
  return jsonb_build_object('id',result.id,'token',token,'expires_at',result.expires_at);
end;
$$;

-- A manual response association requires an actual new receipt matching the
-- invited phone, and cannot bind that receipt to more than one invitation.
create function public.admin_bind_blank_form_response(form_id uuid,reference text)
returns void language plpgsql security definer set search_path='' as $$
declare invite public.blank_form_invites; rid uuid; ref text; received timestamptz;
begin
  if not public.is_admin() then raise exception 'Administrator required';end if;
  select * into strict invite from public.blank_form_invites b where b.id=form_id for update;
  if invite.record_id is not null then raise exception 'A response is already linked';end if;
  if invite.kind='blank_seeker' then
    select r.id,r.reference,r.created_at into rid,ref,received from public.concierge_requirements r
      join public.concierge_contacts c on c.id=r.contact_id where upper(r.reference)=upper(trim($2))
      and r.created_at>=invite.created_at and c.phone=invite.recipient_phone;
  elsif invite.kind='blank_service' then
    select r.id,r.reference,r.created_at into rid,ref,received from public.concierge_service_requests r
      join public.concierge_contacts c on c.id=r.contact_id where upper(r.reference)=upper(trim($2))
      and r.created_at>=invite.created_at and c.phone=invite.recipient_phone;
  elsif invite.kind='blank_owner' then
    select a.id,a.ref_code,a.created_at into rid,ref,received from public.seller_applications a
      where upper(a.ref_code)=upper(trim($2)) and a.created_at>=invite.created_at
      and public.concierge_phone(a.owner_phone)=invite.recipient_phone;
  end if;
  if rid is null then raise exception 'No matching new submission for this recipient and reference';end if;
  update public.blank_form_invites b set record_id=rid,reference=ref,responded_at=received,responded_by=auth.uid()
    where b.id=invite.id;
end;
$$;

create function public.record_blank_form_open(kind text,form_id uuid,token text)
returns void language plpgsql security definer set search_path='' as $$
declare issued timestamptz; secret bytea:=public.concierge_token_hash(token);
begin
  if secret is null or public.is_admin() or public.customer_kind()='locked' then return;end if;
  select b.created_at into issued from public.blank_form_invites b where b.id=form_id and b.kind=$1
    and b.token_hash=secret and b.revoked_at is null and b.expires_at>now();
  if issued is null then return;end if;
  insert into public.shared_form_events as e(kind,form_id,issued_at,opened_at) values($1,$2,issued,now())
    on conflict on constraint shared_form_events_pkey do update set opened_at=coalesce(e.opened_at,excluded.opened_at);
end;
$$;

create or replace function public.shared_form_rows()
returns table(kind text,id uuid,reference text,recipient_name text,recipient_phone text,source text,
  contact_id uuid,contact_verified boolean,contact_via text,record_id uuid,created_at timestamptz,
  expires_at timestamptz,revoked boolean,stale boolean,shared_at timestamptz,opened_at timestamptz,submitted_at timestamptz)
language sql stable security definer set search_path='' as $$
  select 'seeker_intake'::text,l.id,r.reference,c.full_name,c.phone,l.source,c.id,c.verified_at is not null,c.contact_via,
    r.id,l.created_at,l.expires_at,l.revoked_at is not null,false,null::timestamptz,null::timestamptz,r.created_at
  from public.concierge_intake_links l join public.concierge_contacts c on c.id=l.contact_id
  left join public.concierge_requirements r on r.id=l.requirement_id
  union all
  select 'collection',l.id,r.reference,c.full_name,c.phone,r.source,c.id,c.verified_at is not null,c.contact_via,
    r.id,l.created_at,l.expires_at,l.revoked_at is not null,false,l.manually_shared_at,l.opened_at,
    (select min(v.created_at) from public.concierge_visit_selections v where v.collection_id=l.id)
  from public.concierge_collections l join public.concierge_requirements r on r.id=l.requirement_id
  join public.concierge_contacts c on c.id=r.contact_id
  union all
  select 'owner_review',l.id,p.ref_code,c.full_name,public.concierge_phone(coalesce(nullif(c.whatsapp,''),c.phone)),
    null::text,c.id,true,'whatsapp',p.id,l.created_at,l.expires_at,l.revoked_at is not null,
    (p.status not in ('draft','published') or p.deleted_at is not null or (l.status='awaiting_owner' and (l.content_hash<>public.concierge_listing_hash(p) or l.media_hash<>public.concierge_review_media_hash(p.id)))),
    null::timestamptz,null::timestamptz,l.responded_at
  from public.concierge_listing_reviews l join public.properties p on p.id=l.property_id
  join public.seller_contacts c on c.id=l.owner_contact_id
  where l.verification_reference <> 'Authenticated Owner submitted this draft for publication review.'
  union all
  select 'service_tracking',l.id,r.reference,c.full_name,c.phone,r.source,c.id,c.verified_at is not null,c.contact_via,
    r.id,l.created_at,l.expires_at,l.revoked_at is not null,false,null::timestamptz,null::timestamptz,
    (select min(q.responded_at) from public.concierge_service_quotes q join public.owner_service_requests o on o.id=q.line_id
       where o.concierge_request_id=r.id and q.responded_at>=l.created_at)
  from public.concierge_service_share_links l join public.concierge_service_requests r on r.id=l.request_id
  join public.concierge_contacts c on c.id=r.contact_id
  union all
  select 'visit_feedback',v.appointment_id,sv.ref_code,c.full_name,c.phone,r.source,c.id,c.verified_at is not null,c.contact_via,
    v.appointment_id,v.feedback_expires_at-interval '14 days',v.feedback_expires_at,false,false,null::timestamptz,null::timestamptz,
    (select min(f.created_at) from public.concierge_visit_feedback f join public.concierge_stop_outcomes o on o.id=f.stop_id
       where o.appointment_id=v.appointment_id)
  from public.concierge_visit_selections v join public.concierge_requirements r on r.id=v.requirement_id
  join public.concierge_contacts c on c.id=r.contact_id join public.appointments a on a.id=v.appointment_id
  left join public.site_visits sv on sv.id=a.visit_id
  where v.feedback_token_hash is not null and v.feedback_expires_at is not null
  union all
  select b.kind,b.id,b.reference,b.recipient_name,b.recipient_phone,'whatsapp',null::uuid,false,'whatsapp',
    b.record_id,b.created_at,b.expires_at,b.revoked_at is not null,false,null::timestamptz,null::timestamptz,b.responded_at
  from public.blank_form_invites b;
$$;

revoke execute on function public.shared_form_rows() from public,anon,authenticated,service_role;
revoke execute on function public.admin_prepare_blank_form(text,text,text),public.admin_bind_blank_form_response(uuid,text) from public,anon;
grant execute on function public.admin_prepare_blank_form(text,text,text),public.admin_bind_blank_form_response(uuid,text) to authenticated;
revoke execute on function public.record_blank_form_open(text,uuid,text) from public;
grant execute on function public.record_blank_form_open(text,uuid,text) to anon,authenticated;
commit;
