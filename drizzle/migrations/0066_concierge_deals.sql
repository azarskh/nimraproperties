begin;

create table public.concierge_rental_offers (
  id uuid primary key default gen_random_uuid(),
  label text not null check(length(trim(label)) between 5 and 120),
  discount_basis_points integer not null check(discount_basis_points between 1 and 10000),
  starts_at timestamptz not null,
  ends_at timestamptz not null check(ends_at>starts_at),
  max_settlements integer not null check(max_settlements>0),
  enabled boolean not null default false
);

create table public.concierge_deals (
  id uuid primary key default gen_random_uuid(),
  reference text not null unique default public.next_ref('DL'),
  requirement_id uuid not null references public.concierge_requirements(id),
  property_id uuid not null references public.properties(id),
  owner_contact_id uuid not null references public.seller_contacts(id),
  property_reference text not null,
  transaction_kind text not null check(transaction_kind in ('rental','resale')),
  final_value_paise bigint not null check(final_value_paise between 1 and 100000000000000),
  owner_fee_paise bigint not null check(owner_fee_paise>=0),
  seeker_fee_paise bigint not null check(seeker_fee_paise>=0),
  rental_offer_id uuid references public.concierge_rental_offers(id),
  discount_basis_points integer not null default 0,
  agreement_version text not null check(length(trim(agreement_version)) between 1 and 100),
  agreement_text text not null check(length(trim(agreement_text)) between 10 and 20000),
  status text not null default 'awaiting_agreement'
    check(status in ('awaiting_agreement','agreement_recorded','closed','lost')),
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index concierge_deal_active_pair on public.concierge_deals(requirement_id,property_id) where status<>'lost';

create table public.concierge_deal_agreements (
  deal_id uuid not null references public.concierge_deals(id),
  party text not null check(party in ('seeker','owner')),
  evidence_reference text not null check(length(trim(evidence_reference)) between 8 and 400),
  accepted_at timestamptz not null,
  recorded_at timestamptz not null default now(),
  recorded_by uuid not null references auth.users(id),
  primary key(deal_id,party)
);

alter table public.concierge_rental_offers enable row level security;
alter table public.concierge_deals enable row level security;
alter table public.concierge_deal_agreements enable row level security;
revoke all on public.concierge_rental_offers,public.concierge_deals,public.concierge_deal_agreements from public,anon,authenticated;
grant select on public.concierge_rental_offers to authenticated;
create policy concierge_offer_staff_read on public.concierge_rental_offers for select to authenticated using (public.is_admin());
grant select(id,reference,requirement_id,property_id,property_reference,transaction_kind,final_value_paise,
  owner_fee_paise,seeker_fee_paise,status,created_at,updated_at) on public.concierge_deals to service_role;

alter table public.brokerage_settlements
  alter column seeker_id drop not null,
  add column concierge_deal_id uuid unique references public.concierge_deals(id),
  add constraint brokerage_settlement_seeker_or_deal check(seeker_id is not null or concierge_deal_id is not null);

create function public.save_concierge_rental_offer(
  offer uuid, label text, discount_basis_points integer, starts_at timestamptz, ends_at timestamptz,
  max_settlements integer, enabled boolean
) returns uuid language plpgsql security definer set search_path='' as $$
declare saved uuid;
begin
  if not public.is_admin() then raise exception 'Administrator required';end if;
  if offer is null then
    insert into public.concierge_rental_offers(label,discount_basis_points,starts_at,ends_at,max_settlements,enabled)
      values(trim(label),discount_basis_points,starts_at,ends_at,max_settlements,enabled) returning id into saved;
  else
    -- Existing deal terms and eligibility reservations remain intact.
    perform 1 from public.concierge_rental_offers r where r.id=offer for update;
    if exists(select 1 from public.concierge_deals d where d.rental_offer_id=offer) then
      update public.concierge_rental_offers r set enabled=save_concierge_rental_offer.enabled where r.id=offer returning id into saved;
    else
      update public.concierge_rental_offers r
        set label=trim(save_concierge_rental_offer.label), discount_basis_points=save_concierge_rental_offer.discount_basis_points,
          starts_at=save_concierge_rental_offer.starts_at,ends_at=save_concierge_rental_offer.ends_at,
          max_settlements=save_concierge_rental_offer.max_settlements,enabled=save_concierge_rental_offer.enabled
        where r.id=offer returning id into saved;
    end if;
  end if;
  if saved is null then raise exception 'Offer unavailable';end if;
  return saved;
end;
$$;

create function public.prepare_concierge_deal(
  requirement uuid, property uuid, consideration_paise bigint, version text, terms text, rental_offer uuid default null
) returns uuid language plpgsql security definer set search_path='' as $$
declare r public.concierge_requirements; p public.properties; offer public.concierge_rental_offers;
  kind text; owner_fee bigint; seeker_fee bigint; discount integer:=0; deal uuid;
begin
  if not public.is_admin() then raise exception 'Administrator required';end if;
  if consideration_paise is null or consideration_paise not between 1 and 100000000000000
    or coalesce(length(trim(version)),0) not between 1 and 100 or coalesce(length(trim(terms)),0) not between 10 and 20000
  then raise exception 'Enter actual transaction terms and the applicable agreement version';end if;
  select * into strict r from public.concierge_requirements where id=requirement and status<>'closed' for update;
  select * into strict p from public.properties where id=property and deleted_at is null
    and seller_contact_id is not null and slug not like 'demo-%'
    and status in ('published','rented','sold') for share;
  if p.purpose is distinct from r.criteria->>'purpose' then raise exception 'Transaction type must match the requirement';end if;
  kind:=case when p.purpose='sell' then 'resale' else 'rental' end;
  if rental_offer is not null then
    if kind<>'rental' then raise exception 'Rental offer applies only to rental agreements';end if;
    select * into strict offer from public.concierge_rental_offers t
      where t.id=rental_offer and t.enabled and t.starts_at<=now() and t.ends_at>now() for update;
    if (select count(*) from public.concierge_deals d where d.rental_offer_id=offer.id and d.status<>'lost')>=offer.max_settlements
    then raise exception 'This rental offer has no remaining places';end if;
    discount:=offer.discount_basis_points;
  end if;
  owner_fee:=case when kind='resale' then round(consideration_paise::numeric/100)::bigint else 0 end;
  seeker_fee:=case when kind='resale' then owner_fee
    else round(consideration_paise::numeric*(10000-discount)/10000)::bigint end;
  insert into public.concierge_deals(requirement_id,property_id,owner_contact_id,property_reference,
    transaction_kind,final_value_paise,owner_fee_paise,seeker_fee_paise,rental_offer_id,
    discount_basis_points,agreement_version,agreement_text,created_by)
    values(requirement,property,p.seller_contact_id,p.ref_code,kind,consideration_paise,owner_fee,seeker_fee,
      rental_offer,discount,trim(version),trim(terms),auth.uid()) returning id into deal;
  return deal;
end;
$$;

create function public.record_concierge_deal_agreement(deal uuid, party text, evidence text, accepted_at timestamptz)
returns void language plpgsql security definer set search_path='' as $$
declare d public.concierge_deals;
begin
  if not public.is_admin() then raise exception 'Administrator required';end if;
  if party is null or party not in ('owner','seeker') or accepted_at is null or accepted_at>now()
    or coalesce(length(trim(evidence)),0) not between 8 and 400
  then raise exception 'Record verifiable acceptance evidence and date';end if;
  select * into strict d from public.concierge_deals x where x.id=deal for update;
  if d.status not in ('awaiting_agreement','agreement_recorded') then raise exception 'Agreement is closed';end if;
  if party='seeker' and not exists(select 1 from public.concierge_requirements r
    join public.concierge_contacts c on c.id=r.contact_id where r.id=d.requirement_id
      and (c.verified_at is not null or c.account_id is not null))
  then raise exception 'Verify the Seeker before recording acceptance';end if;
  insert into public.concierge_deal_agreements(deal_id,party,evidence_reference,accepted_at,recorded_by)
    values(deal,party,trim(evidence),accepted_at,auth.uid()) on conflict on constraint concierge_deal_agreements_pkey do nothing;
  if not found and not exists(select 1 from public.concierge_deal_agreements a
    where a.deal_id=deal and a.party=record_concierge_deal_agreement.party and a.evidence_reference=trim(evidence)
      and a.accepted_at=record_concierge_deal_agreement.accepted_at)
  then raise exception 'Acceptance is already recorded. Changes require a new agreement';end if;
  if (select count(*) from public.concierge_deal_agreements a where a.deal_id=deal)=2 then
    update public.concierge_deals set status='agreement_recorded',updated_at=now() where id=deal;
  end if;
end;
$$;

create function public.resolve_concierge_deal(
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
    if d.status<>'agreement_recorded' or closed is null or closed>now()
      or exists(select 1 from public.concierge_deal_agreements a where a.deal_id=deal and a.accepted_at>closed)
    then raise exception 'Record both acceptances before closing a successful deal';end if;
    select b.user_id into buyer_account from public.concierge_requirements r join public.concierge_contacts c on c.id=r.contact_id
      left join public.buyer_profiles b on b.user_id=c.account_id where r.id=d.requirement_id;
    insert into public.brokerage_settlements(property_id,property_reference,owner_contact_id,seeker_id,
      transaction_kind,final_value_paise,base_rent_paise,owner_fee_paise,seeker_fee_paise,
      adjustment_paise,excess_adjustment_paise,closed_at,closed_by,terms_version,accepted_terms,notes,concierge_deal_id)
      values(d.property_id,d.property_reference,d.owner_contact_id,buyer_account,d.transaction_kind,d.final_value_paise,
        case when d.transaction_kind='rental' then d.final_value_paise end,d.owner_fee_paise,d.seeker_fee_paise,
        0,0,closed,auth.uid(),d.agreement_version,d.agreement_text,trim(notes),d.id)
      returning id into settlement;
    update public.concierge_requirements set status='closed',updated_at=now() where id=d.requirement_id;
    update public.concierge_collections set revoked_at=now() where requirement_id=d.requirement_id and revoked_at is null;
  end if;
  update public.concierge_deals set status=outcome,updated_at=now() where id=deal;
  insert into public.activity_logs(actor_id,entity_type,entity_id,entity_ref,action,details)
    values(auth.uid(),'concierge_deal',deal,d.reference,outcome,jsonb_build_object('notes',trim(notes)));
  return settlement;
end;
$$;

create function public.admin_concierge_deals(requirement uuid)
returns jsonb language sql stable security definer set search_path='' as $$
  select coalesce(jsonb_agg(to_jsonb(q) order by q.created_at desc),'[]'::jsonb)
  from (select d.id,d.reference,d.status,d.property_reference,d.transaction_kind,d.final_value_paise,
    d.seeker_fee_paise,d.owner_fee_paise,d.agreement_version,d.created_at,
    coalesce((select jsonb_agg(a.party) from public.concierge_deal_agreements a where a.deal_id=d.id),'[]'::jsonb) as parties
    from public.concierge_deals d where d.requirement_id=requirement and public.is_admin()) q
$$;

revoke execute on function public.save_concierge_rental_offer(uuid,text,integer,timestamptz,timestamptz,integer,boolean),
  public.prepare_concierge_deal(uuid,uuid,bigint,text,text,uuid),public.record_concierge_deal_agreement(uuid,text,text,timestamptz),
  public.resolve_concierge_deal(uuid,text,timestamptz,text),public.admin_concierge_deals(uuid) from public,anon;
grant execute on function public.save_concierge_rental_offer(uuid,text,integer,timestamptz,timestamptz,integer,boolean),
  public.prepare_concierge_deal(uuid,uuid,bigint,text,text,uuid),public.record_concierge_deal_agreement(uuid,text,text,timestamptz),
  public.resolve_concierge_deal(uuid,text,timestamptz,text),public.admin_concierge_deals(uuid) to authenticated;
commit;
