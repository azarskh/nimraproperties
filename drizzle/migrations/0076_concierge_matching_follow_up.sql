begin;

-- A no-match follow-up keeps the requirement open and does not manufacture a collection.
create function public.admin_mark_concierge_follow_up(requirement uuid) returns void
language plpgsql security definer set search_path='' as $$
declare current_status text; recipient uuid;
begin
  if not coalesce(public.is_admin(),false) then
    raise exception 'Administrator required' using errcode='42501';
  end if;

  select r.status,c.account_id into current_status,recipient
    from public.concierge_requirements r
    join public.concierge_contacts c on c.id=r.contact_id
    where r.id=requirement for update of r;
  if current_status='follow_up' then return; end if;
  if current_status is distinct from 'matching' then
    raise exception 'This requirement is not waiting for matches' using errcode='22023';
  end if;

  update public.concierge_requirements r
    set status='follow_up', updated_at=now() where r.id=requirement;
  perform public.emit_customer_notification(recipient,
    'concierge-no-match-follow-up:'||requirement,'concierge_requirement',requirement,
    'Nimra is still looking for matching properties');
end;
$$;

revoke all on function public.admin_mark_concierge_follow_up(uuid) from public,anon,authenticated;
grant execute on function public.admin_mark_concierge_follow_up(uuid) to authenticated;

-- Admin intake can leave an asking price pending on a private draft.
create function public.require_asking_price_on_draft_publication() returns trigger
language plpgsql set search_path='' as $$
begin
  if old.status='draft' and new.status='published' and coalesce(new.price,0)<=0 then
    raise exception 'Set an asking price before publishing the draft' using errcode='22023';
  end if;
  return new;
end;
$$;
create trigger require_asking_price_on_draft_publication
before update of status on public.properties
for each row execute function public.require_asking_price_on_draft_publication();

commit;
