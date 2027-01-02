begin;

-- Staff records actual manual sending/follow-up, never assumed WhatsApp delivery.
-- No capability plaintext or recipient data is duplicated in this audit table.
create table public.shared_form_events (
  kind text not null check(kind in ('seeker_intake','collection','owner_review','service_tracking','visit_feedback')),
  form_id uuid not null,
  issued_at timestamptz not null,
  shared_at timestamptz,
  opened_at timestamptz,
  followed_up_at timestamptz,
  primary key(kind,form_id,issued_at)
);
alter table public.shared_form_events enable row level security;
revoke all on public.shared_form_events from public,anon,authenticated,service_role;

create function public.shared_form_rows()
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
  where v.feedback_token_hash is not null and v.feedback_expires_at is not null;
$$;
revoke execute on function public.shared_form_rows() from public,anon,authenticated,service_role;

create function public.admin_shared_forms()
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
  if not public.is_admin() then raise exception 'Administrator required'; end if;
  select coalesce(jsonb_agg(to_jsonb(x) order by x.created_at desc),'[]'::jsonb) into result
  from (
    select r.kind,r.id,r.reference,r.recipient_name,r.recipient_phone,r.source,r.contact_id,r.contact_verified,r.contact_via,
      r.record_id,r.created_at,r.expires_at,coalesce(r.shared_at,e.shared_at) as shared_at,
      coalesce(r.opened_at,e.opened_at) as opened_at,r.submitted_at,e.followed_up_at,
      case when r.revoked then 'revoked' when r.submitted_at is not null then 'submitted'
           when r.stale then 'stale' when r.expires_at<=now() then 'expired'
           when coalesce(r.opened_at,e.opened_at) is not null then 'opened'
           when coalesce(r.shared_at,e.shared_at) is not null then 'sent' else 'prepared' end as status
    from public.shared_form_rows() r left join public.shared_form_events e
      on e.kind=r.kind and e.form_id=r.id and e.issued_at=r.created_at
  ) x;
  return result;
end;
$$;

create function public.admin_mark_shared_form(kind text,form_id uuid,action text)
returns void language plpgsql security definer set search_path='' as $$
declare row_info record;
begin
  if not public.is_admin() then raise exception 'Administrator required';end if;
  if action is null or action not in ('sent','follow_up') then raise exception 'Unknown tracking action';end if;
  select r.* into strict row_info from public.shared_form_rows() r where r.kind=$1 and r.id=$2;
  if action='sent' and (row_info.revoked or row_info.stale or row_info.expires_at<=now()) then
    raise exception 'This link is no longer valid. Prepare a new link before sharing.';
  end if;
  insert into public.shared_form_events as e(kind,form_id,issued_at,shared_at,followed_up_at)
    values($1,$2,row_info.created_at,case when action='sent' then now() end,case when action='follow_up' then now() end)
    on conflict on constraint shared_form_events_pkey do update set shared_at=coalesce(e.shared_at,excluded.shared_at),
      followed_up_at=coalesce(excluded.followed_up_at,e.followed_up_at);
end;
$$;

-- Only a matching current token can mark an actual customer open. Admin preview and
-- unknown/expired links do not generate telemetry. Service URL uses request ID,
-- not share-link ID; resolve its specific hash without exposing other links.
create function public.record_shared_form_open(kind text,form_id uuid,token text)
returns void language plpgsql security definer set search_path='' as $$
declare target uuid; issued timestamptz; secret bytea:=public.concierge_token_hash(token);
begin
  if secret is null or public.is_admin() or public.customer_kind()='locked' then return;end if;
  if kind='seeker_intake' then
    select l.id,l.created_at into target,issued from public.concierge_intake_links l
    where l.id=form_id and l.token_hash=secret and l.revoked_at is null and l.requirement_id is null and l.expires_at>now();
  elsif kind='owner_review' then
    select l.id,l.created_at into target,issued from public.concierge_listing_reviews l join public.properties p on p.id=l.property_id
    where l.id=form_id and l.token_hash=secret and l.revoked_at is null and l.expires_at>now()
      and p.status='draft' and p.deleted_at is null and l.content_hash=public.concierge_listing_hash(p) and l.media_hash=public.concierge_review_media_hash(p.id);
  elsif kind='service_tracking' then
    select l.id,l.created_at into target,issued from public.concierge_service_share_links l join public.concierge_service_requests r on r.id=l.request_id
    join public.concierge_contacts c on c.id=r.contact_id
    where l.request_id=form_id and l.token_hash=secret and l.revoked_at is null and l.expires_at>now() and c.verified_at is not null;
  elsif kind='visit_feedback' then
    select v.appointment_id,v.feedback_expires_at-interval '14 days' into target,issued
    from public.concierge_visit_selections v join public.appointments a on a.id=v.appointment_id
    where v.appointment_id=form_id and v.feedback_token_hash=secret and v.feedback_expires_at>now() and a.status='completed';
  end if;
  if target is null then return;end if;
  insert into public.shared_form_events as e(kind,form_id,issued_at,opened_at) values($1,target,issued,now())
    on conflict on constraint shared_form_events_pkey do update set opened_at=coalesce(e.opened_at,excluded.opened_at);
end;
$$;
revoke execute on function public.admin_shared_forms(),public.admin_mark_shared_form(text,uuid,text) from public,anon;
grant execute on function public.admin_shared_forms(),public.admin_mark_shared_form(text,uuid,text) to authenticated;
revoke execute on function public.record_shared_form_open(text,uuid,text) from public;
grant execute on function public.record_shared_form_open(text,uuid,text) to anon,authenticated;
commit;
