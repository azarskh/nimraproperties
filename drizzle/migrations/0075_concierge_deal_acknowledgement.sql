begin;

alter table public.customer_notifications drop constraint customer_notifications_entity_type_check;
alter table public.customer_notifications add constraint customer_notifications_entity_type_check
  check(entity_type in ('listing','enquiry','seeker_visit','owner_visit','photoshoot','service',
    'concierge_requirement','concierge_service','concierge_deal'));

create function public.concierge_deal_role(deal uuid) returns text
language sql stable security definer set search_path='' as $$
  select case
    when public.customer_kind()='buyer' and contact.account_id=auth.uid() then 'seeker'
    when public.customer_kind()='seller' and owner.auth_user_id=auth.uid() then 'owner'
  end
  from public.concierge_deals d join public.concierge_requirements r on r.id=d.requirement_id
  join public.concierge_contacts contact on contact.id=r.contact_id
  join public.seller_contacts owner on owner.id=d.owner_contact_id
  where d.id=deal
$$;

create function public.concierge_deal_terms(deal uuid) returns jsonb
language sql stable security definer set search_path='' as $$
  select jsonb_build_object('reference',d.reference,'property_reference',d.property_reference,
    'kind',d.transaction_kind,'value',d.final_value_paise,'fee',
    case when scope.party='seeker' then d.seeker_fee_paise else d.owner_fee_paise end,
    'version',d.agreement_version,'terms',d.agreement_text,'status',d.status,'role',scope.party,
    'accepted',exists(select 1 from public.concierge_deal_agreements a where a.deal_id=d.id and a.party=scope.party))
  from public.concierge_deals d cross join lateral (select public.concierge_deal_role(d.id) as party) scope
  where d.id=deal and scope.party is not null
$$;

create function public.accept_concierge_deal_terms(deal uuid, version text, accepted boolean)
returns void language plpgsql security definer set search_path='' as $$
declare d public.concierge_deals; party_role text;
begin
  if accepted is distinct from true then raise exception 'Review and accept the current terms';end if;
  select * into strict d from public.concierge_deals where id=deal for update;
  party_role:=public.concierge_deal_role(deal);
  if party_role is null or d.agreement_version is distinct from version or d.status not in ('awaiting_agreement','agreement_recorded')
  then raise exception 'Open the current agreement from your own account';end if;
  insert into public.concierge_deal_agreements(deal_id,party,evidence_reference,accepted_at,recorded_by)
    values(deal,party_role,'Authenticated version '||version,now(),auth.uid())
    on conflict on constraint concierge_deal_agreements_pkey do nothing;
  if found then
    perform public.emit_admin_notification('concierge-deal-agreement:'||d.id||':'||party_role,
      'concierge_deal_agreement','concierge_requirement',d.requirement_id,
      'A party accepted their deal terms','Review the recorded agreement before closing the deal.');
  end if;
  if (select count(*) from public.concierge_deal_agreements a where a.deal_id=deal)=2 then
    update public.concierge_deals set status='agreement_recorded',updated_at=now() where id=deal;
  end if;
end;
$$;

create function public.notify_concierge_deal_parties() returns trigger
language plpgsql security definer set search_path='' as $$
declare seeker uuid; owner_id uuid;
begin
  select c.account_id into seeker from public.concierge_requirements r
    join public.concierge_contacts c on c.id=r.contact_id where r.id=new.requirement_id;
  select auth_user_id into owner_id from public.seller_contacts where id=new.owner_contact_id;
  perform public.emit_customer_notification(seeker,'concierge-deal-terms:'||new.id,'concierge_deal',new.id,'Review your deal terms');
  perform public.emit_customer_notification(owner_id,'concierge-deal-terms:'||new.id,'concierge_deal',new.id,'Review your deal terms');
  return new;
end;
$$;
create trigger concierge_deal_parties_notification after insert on public.concierge_deals
  for each row execute function public.notify_concierge_deal_parties();

revoke execute on function public.concierge_deal_role(uuid),public.notify_concierge_deal_parties() from public,anon,authenticated;
revoke execute on function public.concierge_deal_terms(uuid),public.accept_concierge_deal_terms(uuid,text,boolean) from public,anon;
grant execute on function public.concierge_deal_terms(uuid),public.accept_concierge_deal_terms(uuid,text,boolean) to authenticated;
commit;
