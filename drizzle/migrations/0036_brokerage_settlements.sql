begin;

create table public.brokerage_settlements (
  id uuid primary key default gen_random_uuid(),
  reference text not null unique default public.next_ref('TR'),
  property_id uuid not null references public.properties(id),
  property_reference text not null,
  owner_contact_id uuid not null references public.seller_contacts(id),
  seeker_id uuid not null references public.buyer_profiles(user_id),
  transaction_kind text not null check (transaction_kind in ('rental','resale')),
  final_value_paise bigint not null check (final_value_paise between 1 and 100000000000000),
  base_rent_paise bigint check (base_rent_paise between 1 and final_value_paise),
  owner_fee_paise bigint not null check (owner_fee_paise>=0),
  seeker_fee_paise bigint not null check (seeker_fee_paise>=0),
  adjustment_paise bigint not null check (adjustment_paise between 0 and seeker_fee_paise),
  excess_adjustment_paise bigint not null check (excess_adjustment_paise>=0),
  closed_at timestamptz not null,
  closed_by uuid not null references auth.users(id),
  terms_version text not null,
  accepted_terms text not null,
  notes text not null,
  unique(property_id,seeker_id,transaction_kind,closed_at)
);

create table public.brokerage_visit_adjustments (
  settlement_id uuid not null references public.brokerage_settlements(id),
  payment_acceptance_id uuid primary key references public.managed_visit_payments(acceptance_id),
  eligible_fee_paise bigint not null check (eligible_fee_paise>0),
  applied_paise bigint not null check (applied_paise between 0 and eligible_fee_paise)
);

create table public.brokerage_receipts (
  id uuid primary key default gen_random_uuid(),
  settlement_id uuid not null references public.brokerage_settlements(id),
  payer text not null check (payer in ('owner','seeker')),
  amount_paise bigint not null check (amount_paise>0),
  receipt_reference text not null unique,
  received_at timestamptz not null,
  recorded_by uuid not null references auth.users(id),
  recorded_at timestamptz not null default now()
);

alter table public.brokerage_settlements enable row level security;
alter table public.brokerage_visit_adjustments enable row level security;
alter table public.brokerage_receipts enable row level security;
revoke all on public.brokerage_settlements,public.brokerage_visit_adjustments,public.brokerage_receipts from public,anon,authenticated;
grant select on public.brokerage_settlements,public.brokerage_visit_adjustments,public.brokerage_receipts to authenticated;
create policy brokerage_staff_read on public.brokerage_settlements for select to authenticated using (public.is_admin());
create policy brokerage_adjustment_staff_read on public.brokerage_visit_adjustments for select to authenticated using (public.is_admin());
create policy brokerage_receipt_staff_read on public.brokerage_receipts for select to authenticated using (public.is_admin());

create function public.close_brokerage_settlement(
  property uuid, seeker uuid, kind text, value_paise bigint, base_rent bigint, closed timestamptz,
  accepted_booking uuid, eligible_payments uuid[], notes text
) returns uuid language plpgsql security definer set search_path='' as $$
declare
  listing public.properties;
  agreement public.managed_visit_acceptances;
  selected uuid[]:=coalesce(eligible_payments,'{}'::uuid[]);
  payment public.managed_visit_payments;
  chosen_count integer:=0;
  total bigint:=0;
  owner_fee bigint;
  seeker_fee bigint;
  available bigint;
  adjustment bigint;
  settlement uuid;
begin
  if not public.is_admin() then raise exception 'Administrator required';end if;
  if kind is null or kind not in ('rental','resale') or value_paise is null
    or value_paise not between 1 and 100000000000000 or closed is null or closed>now()
    or (kind='rental' and (base_rent is null or base_rent not between 1 and value_paise))
    or (kind='resale' and base_rent is not null)
    or array_position(selected,null) is not null
    or cardinality(selected)<>(select count(distinct x) from unnest(selected) as t(x))
    or coalesce(length(trim(notes)),0) not between 5 and 2000
  then raise exception 'Check settlement amounts, date and search notes';end if;

  select * into strict listing from public.properties where id=property for share;
  if (kind='rental' and listing.purpose not in ('rent','lease')) or
    (kind='resale' and listing.purpose<>'sell')
  then raise exception 'Settlement type does not match the listing';end if;
  select a.* into strict agreement from public.managed_visit_acceptances a
    join public.managed_visit_stops st on st.appointment_id=a.appointment_id
    where a.id=accepted_booking and a.buyer_id=seeker and st.property_id=property
      and a.accepted_at<=closed and a.invalidated_at is null;
  perform p.acceptance_id from public.managed_visit_payments p where p.acceptance_id=any(selected)
    order by p.acceptance_id for update;

  select count(*),coalesce(sum(p.amount_paise),0) into chosen_count,total
    from public.managed_visit_payments p
    join public.appointments a on a.id=p.appointment_id
    join public.managed_visit_acceptances terms on terms.id=p.acceptance_id
    where p.acceptance_id=any(selected) and terms.buyer_id=seeker and p.state='verified'
      and p.verified_at<=closed and a.status='completed'
      and not exists(select 1 from public.managed_visit_refunds f where f.payment_acceptance_id=p.acceptance_id)
      and not exists(select 1 from public.brokerage_visit_adjustments adj where adj.payment_acceptance_id=p.acceptance_id);
  if chosen_count<>cardinality(selected) then
    raise exception 'One or more visit payments are unrelated, refunded, unsettled, or already adjusted';
  end if;

  owner_fee:=case when kind='rental' then 0 else round(value_paise::numeric/100)::bigint end;
  seeker_fee:=case when kind='rental' then base_rent else owner_fee end;
  available:=least(total,seeker_fee);
  insert into public.brokerage_settlements(
    property_id,property_reference,owner_contact_id,seeker_id,transaction_kind,
    final_value_paise,base_rent_paise,owner_fee_paise,seeker_fee_paise,adjustment_paise,
    excess_adjustment_paise,closed_at,closed_by,terms_version,accepted_terms,notes
  ) values(
    property,listing.ref_code,listing.seller_contact_id,seeker,kind,value_paise,base_rent,
    owner_fee,seeker_fee,available,greatest(0,total-seeker_fee),closed,auth.uid(),
    agreement.terms_version,agreement.terms_text,trim(notes)
  ) returning id into settlement;
  for payment in select * from public.managed_visit_payments where acceptance_id=any(selected)
    order by verified_at,acceptance_id
  loop
    adjustment:=least(available,payment.amount_paise);
    insert into public.brokerage_visit_adjustments(settlement_id,payment_acceptance_id,eligible_fee_paise,applied_paise)
      values(settlement,payment.acceptance_id,payment.amount_paise,adjustment);
    available:=available-adjustment;
  end loop;
  return settlement;
end;
$$;

create function public.record_brokerage_receipt(
  settlement uuid, party text, paid_paise bigint, reference text, received timestamptz
) returns void language plpgsql security definer set search_path='' as $$
declare
  deal public.brokerage_settlements;
  remaining bigint;
  ref text:=upper(trim(reference));
begin
  if not public.is_admin() then raise exception 'Administrator required';end if;
  if party is null or party not in ('owner','seeker') or paid_paise is null or paid_paise<=0
    or coalesce(ref,'') !~ '^[A-Z0-9]{8,35}$' or received is null or received>now()
  then raise exception 'Record the actual received payment';end if;
  select * into strict deal from public.brokerage_settlements where id=settlement for update;
  remaining:=case when party='owner' then deal.owner_fee_paise else deal.seeker_fee_paise-deal.adjustment_paise end;
  remaining:=remaining-(select coalesce(sum(r.amount_paise),0) from public.brokerage_receipts r
    where r.settlement_id=settlement and r.payer=party);
  if paid_paise>remaining then raise exception 'Receipt exceeds the outstanding brokerage';end if;
  insert into public.brokerage_receipts(settlement_id,payer,amount_paise,receipt_reference,received_at,recorded_by)
    values(settlement,party,paid_paise,ref,received,auth.uid());
end;
$$;

revoke execute on function public.close_brokerage_settlement(uuid,uuid,text,bigint,bigint,timestamptz,uuid,uuid[],text),
  public.record_brokerage_receipt(uuid,text,bigint,text,timestamptz) from public,anon;
grant execute on function public.close_brokerage_settlement(uuid,uuid,text,bigint,bigint,timestamptz,uuid,uuid[],text),
  public.record_brokerage_receipt(uuid,text,bigint,text,timestamptz) to authenticated;

create function public.brokerage_settlement_context(appointment uuid) returns jsonb
language sql stable security definer set search_path='' as $$
  select jsonb_build_object(
    'seeker',r.buyer_id,'acceptance',agreement.id,
    'properties',coalesce((
      select jsonb_agg(jsonb_build_object('id',p.id,'title',p.title,'reference',p.ref_code,'purpose',p.purpose) order by st.position)
      from public.managed_visit_stops st join public.properties p on p.id=st.property_id
      where st.appointment_id=r.appointment_id),'[]'::jsonb),
    'payments',coalesce((
      select jsonb_agg(jsonb_build_object('id',p.acceptance_id,'reference',v.ref_code,
        'amount_paise',p.amount_paise,'verified_at',p.verified_at) order by p.verified_at)
      from public.managed_visit_payments p
      join public.managed_visit_acceptances a on a.id=p.acceptance_id
      join public.appointments ap on ap.id=p.appointment_id
      join public.site_visits v on v.id=ap.visit_id
      where a.buyer_id=r.buyer_id and p.state='verified' and ap.status='completed'
        and not exists(select 1 from public.managed_visit_refunds f where f.payment_acceptance_id=p.acceptance_id)
        and not exists(select 1 from public.brokerage_visit_adjustments adj where adj.payment_acceptance_id=p.acceptance_id)
    ),'[]'::jsonb),
    'settlements',coalesce((
      select jsonb_agg(jsonb_build_object('id',s.id,'reference',s.reference,'property_reference',s.property_reference,
        'owner_due',s.owner_fee_paise-(select coalesce(sum(amount_paise),0) from public.brokerage_receipts where settlement_id=s.id and payer='owner'),
        'seeker_due',s.seeker_fee_paise-s.adjustment_paise-(select coalesce(sum(amount_paise),0) from public.brokerage_receipts where settlement_id=s.id and payer='seeker'),
        'adjustment',s.adjustment_paise,'excess',s.excess_adjustment_paise) order by s.closed_at desc)
      from public.brokerage_settlements s
      where s.seeker_id=r.buyer_id and s.property_id=any(r.property_ids)
    ),'[]'::jsonb))
  from public.managed_visit_requests r
  join public.appointments ap on ap.id=r.appointment_id
  join public.managed_visit_acceptances agreement on agreement.appointment_id=r.appointment_id and agreement.invalidated_at is null
  where r.appointment_id=appointment and ap.status='completed' and public.is_admin();
$$;
revoke execute on function public.brokerage_settlement_context(uuid) from public,anon;
grant execute on function public.brokerage_settlement_context(uuid) to authenticated;

commit;
