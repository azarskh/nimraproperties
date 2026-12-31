begin;

create or replace function public.close_brokerage_settlement(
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
      and not exists(select 1 from public.managed_visit_refunds f where f.payment_acceptance_id=p.acceptance_id and f.status<>'carried_forward')
      and not exists(select 1 from public.brokerage_visit_adjustments adj where adj.payment_acceptance_id=p.acceptance_id);
  if chosen_count<>cardinality(selected) then
    raise exception 'One or more visit payments are unrelated, refunded, unsettled, or already adjusted';
  end if;

  owner_fee:=case when kind='rental' then 0 else round(value_paise::numeric/100)::bigint end;
  -- The discount applies to new settlements. Accepted visit fees, the signed
  -- terms snapshot and previously closed settlements remain untouched.
  seeker_fee:=case when kind='rental' then round(base_rent::numeric*0.90)::bigint else owner_fee end;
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

commit;
