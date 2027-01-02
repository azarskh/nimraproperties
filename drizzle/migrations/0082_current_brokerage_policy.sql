begin;

-- New concierge deals use the current confirmed policy. Existing agreements and closed settlements remain unchanged.
create or replace function public.prepare_concierge_deal(
  requirement uuid, property uuid, consideration_paise bigint, version text, terms text, rental_offer uuid default null
) returns uuid language plpgsql security definer set search_path='' as $$
declare r public.concierge_requirements; p public.properties;
  kind text; owner_fee bigint; seeker_fee bigint; deal uuid;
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
    raise exception 'No rental discount applies to new deals';
  end if;
  owner_fee:=case when kind='resale' then round(consideration_paise::numeric*2/100)::bigint else 0 end;
  seeker_fee:=case when kind='resale' then owner_fee else consideration_paise end;
  insert into public.concierge_deals(requirement_id,property_id,owner_contact_id,property_reference,
    transaction_kind,final_value_paise,owner_fee_paise,seeker_fee_paise,rental_offer_id,
    discount_basis_points,agreement_version,agreement_text,created_by)
    values(requirement,property,p.seller_contact_id,p.ref_code,kind,consideration_paise,owner_fee,seeker_fee,
      null,0,trim(version),trim(terms),auth.uid()) returning id into deal;
  return deal;
end;
$$;


commit;
