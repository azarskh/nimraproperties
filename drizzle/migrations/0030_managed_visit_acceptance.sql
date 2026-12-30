begin;

alter table public.visit_operations_settings
  add column seeker_terms_version text,
  add column seeker_terms text,
  add constraint visit_terms_configured_together check (
    (seeker_terms_version is null and seeker_terms is null)
    or (coalesce(length(trim(seeker_terms_version)),0) between 1 and 100
      and coalesce(length(trim(seeker_terms)),0) between 1 and 20000)
  );

create table public.managed_visit_acceptances (
  id uuid primary key default gen_random_uuid(),
  appointment_id uuid not null references public.managed_visit_requests(appointment_id),
  buyer_id uuid not null references public.buyer_profiles(user_id),
  proposal_slot tstzrange not null,
  proposal_version uuid not null,
  fee_paise integer not null check (fee_paise>=0),
  terms_version text not null,
  terms_text text not null,
  accepted_at timestamptz not null default now(),
  invalidated_at timestamptz
);
create unique index managed_visit_one_active_acceptance
  on public.managed_visit_acceptances(appointment_id) where invalidated_at is null;
alter table public.managed_visit_acceptances enable row level security;
revoke all on public.managed_visit_acceptances from public,anon,authenticated;
grant select on public.managed_visit_acceptances to authenticated;
create policy managed_acceptance_read on public.managed_visit_acceptances for select to authenticated
  using (public.is_admin() or (public.customer_kind()='buyer' and buyer_id=auth.uid()));

create function public.managed_visit_terms(appointment uuid) returns jsonb
language sql stable security definer set search_path='' as $$
  select jsonb_build_object('version',s.seeker_terms_version,'text',s.seeker_terms,
    'fee_paise',r.quoted_fee_paise,'proposal_version',a.version)
  from public.managed_visit_requests r
  join public.appointments a on a.id=r.appointment_id
  cross join public.visit_operations_settings s
  where r.appointment_id=appointment and s.id=1
    and s.seeker_terms_version is not null and s.seeker_terms is not null
    and a.status in ('proposed','awaiting_confirmation') and lower(a.slot)>now()
    and r.quote_status='priced'
    and (public.is_admin() or (public.customer_kind()='buyer' and r.buyer_id=auth.uid()));
$$;
revoke execute on function public.managed_visit_terms(uuid) from public,anon;
grant execute on function public.managed_visit_terms(uuid) to authenticated;

create function public.accept_managed_visit(
  appointment uuid, proposal_version uuid, acknowledged_version text, acknowledged_fee_paise integer
) returns uuid language plpgsql security definer set search_path='' as $$
declare
  booking public.managed_visit_requests;
  proposal public.appointments;
  settings public.visit_operations_settings;
  prior public.managed_visit_acceptances;
  acceptance uuid;
begin
  if public.customer_kind() is distinct from 'buyer' then raise exception 'Seeker account required';end if;
  select * into strict settings from public.visit_operations_settings where id=1 for share;
  select * into strict booking from public.managed_visit_requests
    where appointment_id=appointment and buyer_id=auth.uid();
  select * into strict proposal from public.appointments where id=appointment for update;
  if proposal.status not in ('proposed','awaiting_confirmation') or proposal.slot is null
    or lower(proposal.slot)<=now() or booking.quote_status<>'priced'
  then raise exception 'No actionable priced proposal';end if;
  if exists(select 1 from public.managed_visit_stops st
    join public.properties p on p.id=st.property_id
    where st.appointment_id=appointment and (p.status<>'published' or p.deleted_at is not null))
  then raise exception 'An itinerary property is no longer available';end if;
  select * into prior from public.managed_visit_acceptances
    where appointment_id=appointment and invalidated_at is null;
  if found then
    if prior.proposal_version=proposal_version
      and prior.terms_version is not distinct from acknowledged_version
      and prior.fee_paise is not distinct from acknowledged_fee_paise
    then return prior.id;end if;
    raise exception 'Booking already accepted under different terms';
  end if;
  if proposal.version is distinct from proposal_version
    or settings.seeker_terms_version is null or settings.seeker_terms is null
    or settings.seeker_terms_version is distinct from acknowledged_version
    or booking.quoted_fee_paise is distinct from acknowledged_fee_paise
  then raise exception 'Refresh and review the current proposal and terms';end if;

  insert into public.managed_visit_acceptances(appointment_id,buyer_id,proposal_slot,proposal_version,fee_paise,terms_version,terms_text)
  values(appointment,auth.uid(),proposal.slot,proposal.version,booking.quoted_fee_paise,settings.seeker_terms_version,settings.seeker_terms)
  returning id into acceptance;
  perform public.calendar_action(jsonb_build_object('action','confirm','id',appointment,'version',proposal.version));
  return acceptance;
end;
$$;
revoke execute on function public.accept_managed_visit(uuid,uuid,text,integer) from public,anon;
grant execute on function public.accept_managed_visit(uuid,uuid,text,integer) to authenticated;

create or replace function public.guard_managed_visit_scheduling() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if not exists(select 1 from public.managed_visit_requests where appointment_id=new.id) then return new;end if;
  if new.buyer_confirmation in ('manual','account')
    and new.buyer_confirmation is distinct from old.buyer_confirmation
    and not exists(select 1 from public.managed_visit_acceptances
      where appointment_id=new.id and invalidated_at is null and proposal_slot=new.slot)
  then raise exception 'Seeker must accept the current proposal and terms';end if;
  if new.status='scheduled' and old.status is distinct from new.status and
    exists(select 1 from public.managed_visit_requests
      where appointment_id=new.id and cardinality(property_ids)>1)
  then raise exception 'Each tour stop requires access coordination before scheduling';end if;
  if new.status='scheduled' and old.status is distinct from new.status and
    not exists(select 1 from public.managed_visit_acceptances
      where appointment_id=new.id and invalidated_at is null
        and proposal_slot=new.slot and fee_paise=0)
  then raise exception 'Managed booking acceptance or verified payment is required';end if;
  if new.status in ('cancelled','reschedule_requested')
    or new.slot is distinct from old.slot
    or (new.status='proposed' and old.version is distinct from new.version)
  then
    update public.managed_visit_acceptances set invalidated_at=now()
    where appointment_id=new.id and invalidated_at is null;
  end if;
  return new;
end;
$$;

commit;
