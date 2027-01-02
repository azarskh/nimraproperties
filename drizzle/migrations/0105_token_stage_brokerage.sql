begin;
-- Legacy agreements remain close-stage. Only newly prepared deals use the token-stage terms.
alter table public.concierge_deals add column brokerage_stage text not null default 'closure' check(brokerage_stage in ('closure','token')),
 add column token_confirmed_at timestamptz, add column token_evidence_reference text, add column token_confirmed_by uuid references auth.users(id),
 add column post_closure_cancelled_at timestamptz,add column post_closure_cancellation_reason text,add column post_closure_cancelled_by uuid references auth.users(id),
 add check((post_closure_cancelled_at is null)=(post_closure_cancellation_reason is null) and (post_closure_cancelled_at is null)=(post_closure_cancelled_by is null)),
 add check ((token_confirmed_at is null)=(token_evidence_reference is null) and (token_confirmed_at is null)=(token_confirmed_by is null));
create table public.concierge_token_brokerage_receipts(
 id uuid primary key default gen_random_uuid(), deal_id uuid not null references public.concierge_deals(id),
 payer text not null check(payer in ('owner','seeker')),amount_paise bigint not null check(amount_paise>0),
 receipt_reference text not null unique,received_at timestamptz not null,recorded_by uuid not null references auth.users(id),recorded_at timestamptz not null default now()
);
create table public.concierge_token_refund_reviews(
 deal_id uuid not null references public.concierge_deals(id),party text not null check(party in ('owner','seeker')),
 reason_category text not null check(reason_category in ('customer_cancelled','nimra_fault','other_party_fault','title_financing_documentation','statutory_exception','other')),
 reason text not null,review_evidence text not null, paid_paise bigint not null check(paid_paise>0),retain_paise bigint not null check(retain_paise>=0),
 approved_refund_paise bigint not null check(approved_refund_paise>=0),reviewed_by uuid not null references auth.users(id),reviewed_at timestamptz not null default now(),
 refund_reference text unique,refunded_at timestamptz,refund_recorded_by uuid references auth.users(id),
 primary key(deal_id,party),check(paid_paise=retain_paise+approved_refund_paise),check((refund_reference is null)=(refunded_at is null) and (refund_reference is null)=(refund_recorded_by is null))
);
alter table public.concierge_token_brokerage_receipts enable row level security;
alter table public.concierge_token_refund_reviews enable row level security;
revoke all on public.concierge_token_brokerage_receipts,public.concierge_token_refund_reviews from public,anon,authenticated,service_role;
-- Server-side immutable policy snapshot on each newly prepared agreement; exact custom terms remain visible.
create or replace function public.prepare_concierge_deal(requirement uuid,property uuid,consideration_paise bigint,version text,terms text,rental_offer uuid default null) returns uuid
language plpgsql security definer set search_path='' as $$
declare r public.concierge_requirements;p public.properties;kind text;owner_fee bigint;seeker_fee bigint;deal uuid;policy text;
begin
 if not public.is_admin() then raise exception 'Administrator required';end if;
 if consideration_paise is null or consideration_paise not between 1 and 100000000000000 or coalesce(length(trim(version)),0) not between 1 and 100 or coalesce(length(trim(terms)),0) not between 10 and 17000 then raise exception 'Enter actual transaction terms and agreement version';end if;
 select * into strict r from public.concierge_requirements where id=requirement and status<>'closed' for update;
 select * into strict p from public.properties where id=property and deleted_at is null and seller_contact_id is not null and slug not like 'demo-%' and status in ('published','rented','sold') for share;
 if p.purpose is distinct from r.criteria->>'purpose' then raise exception 'Transaction type must match the requirement';end if;
 kind:=case when p.purpose='sell' then 'resale' else 'rental' end;
 if rental_offer is not null then raise exception 'No rental discount applies to new deals';end if;
 owner_fee:=case when kind='resale' then round(consideration_paise::numeric*2/100)::bigint else 0 end;
 seeker_fee:=case when kind='resale' then owner_fee else consideration_paise end;
 policy:=E'\n\nNimra brokerage policy (token-stage, 2027-01-02-v2): Brokerage becomes due at the token stage only after the deal is agreed in writing and the separate token arrangement is documented. The token is a direct payment between the parties; Nimra does not hold or guarantee it. Every fee-bearing party must pay the full verified brokerage at the token stage before successful transaction closure. For sales, Owner and Seeker each pay 2% of the agreed sale price. For rentals, only the Seeker pays one month of agreed base rent; Owner pays zero. For post-payment cancellation attributable to the paying customer, the normal proposed retention is 0.30% of the agreed sale price per paying party (full 2% payment: refund 1.70% of agreed price) or one-third of the rental brokerage (refund two-thirds). Retention is subject to individual review and may be reduced or waived; no deduction occurs automatically. Nimra or other-party fault, failed title, financing or documentation, statutory rights and other exceptions require separate review; applicable law and reasonable, documented retention take priority. No refund is promised until the review and actual payment are recorded. For brokerage, this stated policy governs over conflicting custom notes.';
 insert into public.concierge_deals(requirement_id,property_id,owner_contact_id,property_reference,transaction_kind,final_value_paise,owner_fee_paise,seeker_fee_paise,rental_offer_id,discount_basis_points,agreement_version,agreement_text,created_by,brokerage_stage)
 values(requirement,property,p.seller_contact_id,p.ref_code,kind,consideration_paise,owner_fee,seeker_fee,null,0,trim(version),trim(terms)||policy,auth.uid(),'token') returning id into deal;return deal;
end;$$;
create function public.record_concierge_deal_token(deal uuid,evidence text,confirmed timestamptz) returns void
language plpgsql security definer set search_path='' as $$
declare d public.concierge_deals;
begin if public.is_admin() is distinct from true then raise exception 'Administrator required';end if;
 select * into strict d from public.concierge_deals where id=deal for update;
 if d.brokerage_stage<>'token' or d.status<>'agreement_recorded' or d.token_confirmed_at is not null or confirmed is null or confirmed>now() or coalesce(length(trim(evidence)),0) not between 8 and 400 or exists(select 1 from public.concierge_deal_agreements a where a.deal_id=deal and a.accepted_at>confirmed) then raise exception 'Record both written agreements and actual separate token reference and date';end if;
 update public.concierge_deals set token_confirmed_at=confirmed,token_evidence_reference=trim(evidence),token_confirmed_by=auth.uid(),updated_at=now() where id=deal;
end;$$;
create function public.record_concierge_token_brokerage(deal uuid,party text,paid_paise bigint,reference text,received timestamptz) returns void
language plpgsql security definer set search_path='' as $$
declare d public.concierge_deals;remaining bigint; ref text:=upper(trim(reference));
begin if public.is_admin() is distinct from true then raise exception 'Administrator required';end if;
 select * into strict d from public.concierge_deals where id=deal for update;
 if d.brokerage_stage<>'token' or d.status<>'agreement_recorded' or d.token_confirmed_at is null or party not in ('owner','seeker') or paid_paise is null or paid_paise<=0 or ref is null or ref !~ '^[A-Z0-9]{8,35}$' or received is null or received<d.token_confirmed_at or received>now() then raise exception 'Record the actual verified brokerage receipt after token confirmation';end if;
 remaining:=case when party='owner' then d.owner_fee_paise else d.seeker_fee_paise end;
 remaining:=remaining-(select coalesce(sum(r.amount_paise),0) from public.concierge_token_brokerage_receipts r where r.deal_id=deal and r.payer=party);
 if paid_paise>remaining or exists(select 1 from public.brokerage_receipts where receipt_reference=ref) then raise exception 'Receipt exceeds outstanding brokerage or is already used';end if;
 insert into public.concierge_token_brokerage_receipts(deal_id,payer,amount_paise,receipt_reference,received_at,recorded_by) values(deal,party,paid_paise,ref,received,auth.uid());
end;$$;
create function public.review_concierge_token_refund(deal uuid,party text,category text,reason text,evidence text,retain_paise bigint) returns void
language plpgsql security definer set search_path='' as $$
declare d public.concierge_deals;paid bigint;cap bigint;
begin if public.is_admin() is distinct from true then raise exception 'Administrator required';end if;
 select * into strict d from public.concierge_deals where id=deal for update;
 if d.brokerage_stage<>'token' or (d.status<>'lost' and d.post_closure_cancelled_at is null) or party not in ('owner','seeker') or category not in ('customer_cancelled','nimra_fault','other_party_fault','title_financing_documentation','statutory_exception','other') or coalesce(length(trim(reason)),0) not between 5 and 2000 or coalesce(length(trim(evidence)),0) not between 8 and 400 or retain_paise is null or retain_paise<0 then raise exception 'Review actual cancellation circumstances and supporting evidence';end if;
 if d.post_closure_cancelled_at is not null then
   select coalesce(sum(r.amount_paise),0) into paid from public.brokerage_settlements b join public.brokerage_receipts r on r.settlement_id=b.id where b.concierge_deal_id=deal and r.payer=party;
 else select coalesce(sum(r.amount_paise),0) into paid from public.concierge_token_brokerage_receipts r where r.deal_id=deal and r.payer=party;end if;
 cap:=case when category<>'customer_cancelled' then 0 when d.transaction_kind='resale' then floor(d.final_value_paise::numeric*30/10000)::bigint when party='seeker' then floor(d.seeker_fee_paise::numeric/3)::bigint else 0 end;
 if paid<=0 or retain_paise>least(paid,cap) then raise exception 'Retention exceeds reviewed policy cap; exceptions permit no automatic retention';end if;
 insert into public.concierge_token_refund_reviews(deal_id,party,reason_category,reason,review_evidence,paid_paise,retain_paise,approved_refund_paise,reviewed_by) values(deal,party,category,trim(reason),trim(evidence),paid,retain_paise,paid-retain_paise,auth.uid());
end;$$;
create function public.record_concierge_token_refund(deal uuid,party text,reference text,refunded timestamptz) returns void
language plpgsql security definer set search_path='' as $$
declare review public.concierge_token_refund_reviews; ref text:=upper(trim(reference));
begin if public.is_admin() is distinct from true then raise exception 'Administrator required';end if;
 select * into strict review from public.concierge_token_refund_reviews r where r.deal_id=deal and r.party=record_concierge_token_refund.party for update;
 if review.approved_refund_paise<=0 or review.refunded_at is not null or ref is null or ref !~ '^[A-Z0-9]{8,35}$' or refunded is null or refunded<review.reviewed_at or refunded>now() then raise exception 'Record actual approved refund reference and date after it was paid';end if;
 update public.concierge_token_refund_reviews r set refund_reference=ref,refunded_at=refunded,refund_recorded_by=auth.uid() where r.deal_id=deal and r.party=record_concierge_token_refund.party;
end;$$;

create or replace function public.resolve_concierge_deal(
  deal uuid, outcome text, closed timestamptz, notes text
) returns uuid language plpgsql security definer set search_path='' as $$
declare d public.concierge_deals; buyer_account uuid; settlement uuid;
begin
  if not public.is_admin() then raise exception 'Administrator required';end if;
  if outcome is null or outcome not in ('closed','lost') or coalesce(length(trim(notes)),0) not between 5 and 2000
  then raise exception 'Record the transaction outcome and a note';end if;
  select * into strict d from public.concierge_deals where id=deal for update;
  if d.status='closed' and outcome='closed' then
    select id into strict settlement from public.brokerage_settlements where concierge_deal_id=deal;
    return settlement;
  end if;
  if d.status in ('closed','lost') then raise exception 'This deal is already resolved';end if;
  if outcome='lost' then
    if not exists(select 1 from public.concierge_deals other where other.requirement_id=d.requirement_id and other.status='closed') then
      update public.concierge_requirements set status='matching',updated_at=now()
        where id=d.requirement_id and status in ('follow_up','matching');
    end if;
  else
    perform 1 from public.concierge_requirements where id=d.requirement_id and status<>'closed' for update;
    if not found then raise exception 'This requirement already has a successful deal';end if;
    if d.status<>'agreement_recorded' or closed is null or closed>now() or (d.brokerage_stage='token' and (d.token_confirmed_at is null or d.token_confirmed_at>closed))
      or exists(select 1 from public.concierge_deal_agreements a where a.deal_id=deal and a.accepted_at>closed)
    then raise exception 'Record both acceptances before closing a successful deal';end if;
    if d.brokerage_stage='token' and ((select coalesce(sum(r.amount_paise),0) from public.concierge_token_brokerage_receipts r where r.deal_id=d.id and r.payer='owner')<>d.owner_fee_paise or (select coalesce(sum(r.amount_paise),0) from public.concierge_token_brokerage_receipts r where r.deal_id=d.id and r.payer='seeker')<>d.seeker_fee_paise) then raise exception 'All fee-bearing parties must have fully verified brokerage payments before successful closure';end if;
    select b.user_id into buyer_account from public.concierge_requirements r join public.concierge_contacts c on c.id=r.contact_id
      left join public.buyer_profiles b on b.user_id=c.account_id where r.id=d.requirement_id;
    insert into public.brokerage_settlements(property_id,property_reference,owner_contact_id,seeker_id,
      transaction_kind,final_value_paise,base_rent_paise,owner_fee_paise,seeker_fee_paise,
      adjustment_paise,excess_adjustment_paise,closed_at,closed_by,terms_version,accepted_terms,notes,concierge_deal_id)
      values(d.property_id,d.property_reference,d.owner_contact_id,buyer_account,d.transaction_kind,d.final_value_paise,
        case when d.transaction_kind='rental' then d.final_value_paise end,d.owner_fee_paise,d.seeker_fee_paise,
        0,0,closed,auth.uid(),d.agreement_version,d.agreement_text,trim(notes),d.id)
      returning id into settlement;
    if d.brokerage_stage='token' then
      if exists(select 1 from public.concierge_token_brokerage_receipts r where r.deal_id=d.id and r.received_at>closed) then raise exception 'Closing date cannot precede recorded brokerage receipts';end if;
      insert into public.brokerage_receipts(settlement_id,payer,amount_paise,receipt_reference,received_at,recorded_by,recorded_at) select settlement,r.payer,r.amount_paise,r.receipt_reference,r.received_at,r.recorded_by,r.recorded_at from public.concierge_token_brokerage_receipts r where r.deal_id=d.id;
    end if;
    update public.concierge_requirements set status='closed',updated_at=now() where id=d.requirement_id;
    update public.concierge_collections set revoked_at=now() where requirement_id=d.requirement_id and revoked_at is null;
  end if;
  update public.concierge_deals set status=outcome,updated_at=now() where id=deal;
  insert into public.activity_logs(actor_id,entity_type,entity_id,entity_ref,action,details)
    values(auth.uid(),'concierge_deal',deal,d.reference,outcome,jsonb_build_object('notes',trim(notes)));
  return settlement;
end;
$$;
-- Only the relevant party sees the financial summary; admin sees both parties but no implicit payout.
create function public.concierge_deal_party_finance(deal uuid,party text) returns jsonb
language sql stable security definer set search_path='' as $$
 select jsonb_build_object('party',concierge_deal_party_finance.party,'fee',case when concierge_deal_party_finance.party='owner' then d.owner_fee_paise else d.seeker_fee_paise end,
 'paid',coalesce((select sum(r.amount_paise) from public.brokerage_settlements b join public.brokerage_receipts r on r.settlement_id=b.id where b.concierge_deal_id=d.id and d.status='closed' and r.payer=concierge_deal_party_finance.party),(select sum(r.amount_paise) from public.concierge_token_brokerage_receipts r where r.deal_id=d.id and r.payer=concierge_deal_party_finance.party),0),
 'retention_cap',case when d.transaction_kind='resale' then floor(d.final_value_paise::numeric*30/10000)::bigint when concierge_deal_party_finance.party='seeker' then floor(d.seeker_fee_paise::numeric/3)::bigint else 0 end,
 'review',case when f.deal_id is not null then jsonb_build_object('retain',f.retain_paise,'refund',f.approved_refund_paise,'refunded_at',f.refunded_at,'category',f.reason_category) end)
 from public.concierge_deals d left join public.concierge_token_refund_reviews f on f.deal_id=d.id and f.party=concierge_deal_party_finance.party where d.id=deal and d.brokerage_stage='token';
$$;
revoke execute on function public.concierge_deal_party_finance(uuid,text) from public,anon,authenticated,service_role;
create or replace function public.concierge_deal_terms(deal uuid) returns jsonb
language sql stable security definer set search_path='' as $$
 select jsonb_build_object('reference',d.reference,'property_reference',d.property_reference,'kind',d.transaction_kind,'value',d.final_value_paise,'fee',case when scope.party='seeker' then d.seeker_fee_paise else d.owner_fee_paise end,
 'version',d.agreement_version,'terms',d.agreement_text,'status',case when d.post_closure_cancelled_at is not null then 'cancelled_after_closure' else d.status end,'role',scope.party,'accepted',exists(select 1 from public.concierge_deal_agreements a where a.deal_id=d.id and a.party=scope.party),
 'brokerage_stage',d.brokerage_stage,'token_confirmed_at',d.token_confirmed_at,'finance',public.concierge_deal_party_finance(d.id,scope.party))
 from public.concierge_deals d cross join lateral (select public.concierge_deal_role(d.id) as party) scope where d.id=deal and scope.party is not null;
$$;
create or replace function public.admin_concierge_deals(requirement uuid) returns jsonb
language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(to_jsonb(q) order by q.created_at desc),'[]'::jsonb)
 from (select d.id,d.reference,case when d.post_closure_cancelled_at is not null then 'cancelled_after_closure' else d.status end status,d.post_closure_cancelled_at,d.property_reference,d.transaction_kind,d.final_value_paise,d.seeker_fee_paise,d.owner_fee_paise,d.agreement_version,d.created_at,
 d.brokerage_stage,d.token_confirmed_at,d.token_evidence_reference,
 case when (select count(*) from public.concierge_deal_agreements a where a.deal_id=d.id)=2 then jsonb_build_object('name',c.full_name,'phone',c.phone,'email',c.email) end seeker_contact,
 case when (select count(*) from public.concierge_deal_agreements a where a.deal_id=d.id)=2 and public.owner_contact_active(o.id) then jsonb_build_object('name',o.full_name,'phone',coalesce(o.whatsapp,o.phone),'email',o.email) end owner_contact,
 public.concierge_deal_party_finance(d.id,'owner') owner_finance,public.concierge_deal_party_finance(d.id,'seeker') seeker_finance,
 coalesce((select jsonb_agg(a.party) from public.concierge_deal_agreements a where a.deal_id=d.id),'[]'::jsonb) as parties from public.concierge_deals d join public.concierge_requirements r on r.id=d.requirement_id join public.concierge_contacts c on c.id=r.contact_id join public.seller_contacts o on o.id=d.owner_contact_id where d.requirement_id=requirement and public.is_admin()) q;
$$;
revoke execute on function public.record_concierge_deal_token(uuid,text,timestamptz),public.record_concierge_token_brokerage(uuid,text,bigint,text,timestamptz),public.review_concierge_token_refund(uuid,text,text,text,text,bigint),public.record_concierge_token_refund(uuid,text,text,timestamptz) from public,anon,authenticated;
grant execute on function public.record_concierge_deal_token(uuid,text,timestamptz),public.record_concierge_token_brokerage(uuid,text,bigint,text,timestamptz),public.review_concierge_token_refund(uuid,text,text,text,text,bigint),public.record_concierge_token_refund(uuid,text,text,timestamptz) to authenticated;
-- Record a later cancellation without changing the closed deal or erasing its settlement.
create function public.admin_cancel_closed_concierge_deal(deal uuid,cancelled timestamptz,reason text) returns void
language plpgsql security definer set search_path='' as $$
declare d public.concierge_deals; settlement public.brokerage_settlements;
begin
 if public.is_admin() is distinct from true then raise exception 'Administrator required';end if;
 select * into strict d from public.concierge_deals where id=deal for update;
 select * into strict settlement from public.brokerage_settlements where concierge_deal_id=d.id for update;
 if d.brokerage_stage<>'token' or d.status<>'closed' or d.post_closure_cancelled_at is not null or cancelled is null or cancelled<settlement.closed_at or cancelled>now() or coalesce(length(trim(reason)),0) not between 5 and 2000 then raise exception 'Record an actual later cancellation of a closed token-stage deal';end if;
 if exists(select 1 from public.brokerage_receipts r where r.settlement_id=settlement.id and r.received_at>cancelled) then raise exception 'Cancellation cannot precede a recorded brokerage receipt';end if;
 update public.concierge_deals set post_closure_cancelled_at=cancelled,post_closure_cancellation_reason=trim(reason),post_closure_cancelled_by=auth.uid(),updated_at=now() where id=deal;
 insert into public.activity_logs(actor_id,entity_type,entity_id,entity_ref,action,details) values(auth.uid(),'concierge_deal',deal,d.reference,'cancelled_after_closure',jsonb_build_object('cancelled_at',cancelled,'reason',trim(reason)));
end;$$;
revoke execute on function public.admin_cancel_closed_concierge_deal(uuid,timestamptz,text) from public,anon,authenticated;
grant execute on function public.admin_cancel_closed_concierge_deal(uuid,timestamptz,text) to authenticated;
create function public.guard_cancelled_brokerage_receipt() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if exists(select 1 from public.brokerage_settlements b join public.concierge_deals d on d.id=b.concierge_deal_id where b.id=new.settlement_id and d.post_closure_cancelled_at is not null) then raise exception 'Deal was cancelled after closure; do not record further brokerage payments';end if;
 return new;
end;$$;
revoke execute on function public.guard_cancelled_brokerage_receipt() from public,anon,authenticated;
create trigger guard_cancelled_brokerage_receipt before insert on public.brokerage_receipts for each row execute function public.guard_cancelled_brokerage_receipt();
-- Workbook export uses closure and separate cancellation state, not duplicated token receipts.
grant select(brokerage_stage,token_confirmed_at,post_closure_cancelled_at) on public.concierge_deals to service_role;
grant select(concierge_deal_id) on public.brokerage_settlements to service_role;
grant select(id,deal_id,payer,amount_paise) on public.concierge_token_brokerage_receipts to service_role;
grant select(deal_id,party,approved_refund_paise,refunded_at) on public.concierge_token_refund_reviews to service_role;

create or replace function public.my_visit_brokerage() returns jsonb
language sql stable security definer set search_path='' as $$
 select case when public.customer_kind()='buyer' then coalesce(jsonb_agg(jsonb_build_object('reference',s.reference,'property_reference',s.property_reference,'kind',s.transaction_kind,'closed_at',s.closed_at,'fee',s.seeker_fee_paise,'visit_adjustment',s.adjustment_paise,'paid',(select coalesce(sum(r.amount_paise),0) from public.brokerage_receipts r where r.settlement_id=s.id and r.payer='seeker'),'cancelled_after_closure_at',d.post_closure_cancelled_at,'refund_reviewed',f.deal_id is not null,'refund_due',coalesce(f.approved_refund_paise,0),'refund_paid',case when f.refunded_at is not null then f.approved_refund_paise else 0 end) order by s.closed_at desc),'[]'::jsonb) end
 from public.brokerage_settlements s left join public.concierge_deals d on d.id=s.concierge_deal_id left join public.concierge_token_refund_reviews f on f.deal_id=d.id and f.party='seeker' where s.seeker_id=auth.uid();
$$;

create or replace function public.brokerage_settlement_context(appointment uuid) returns jsonb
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
        and not exists(select 1 from public.managed_visit_refunds f where f.payment_acceptance_id=p.acceptance_id and f.status<>'carried_forward')
        and not exists(select 1 from public.brokerage_visit_adjustments adj where adj.payment_acceptance_id=p.acceptance_id)
    ),'[]'::jsonb),
    'settlements',coalesce((
      select jsonb_agg(jsonb_build_object('id',s.id,'reference',s.reference,'property_reference',s.property_reference,'cancelled_after_closure_at',(select d.post_closure_cancelled_at from public.concierge_deals d where d.id=s.concierge_deal_id),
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
commit;
