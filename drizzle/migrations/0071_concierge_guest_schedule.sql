begin;

create function public.concierge_appointment_access(appointment uuid, token text, access_secret text)
returns boolean language sql stable security definer set search_path='' as $$
  select exists(select 1 from public.concierge_visit_selections v
    join public.concierge_requirements r on r.id=v.requirement_id
    join public.concierge_contacts c on c.id=r.contact_id
    where v.appointment_id=appointment and public.customer_kind()<>'locked' and (
      public.concierge_can_read(v.requirement_id,access_secret)
      or public.concierge_collection_access(v.collection_id,token,access_secret)
    ))
$$;

create function public.concierge_appointment_view(appointment uuid, token text default null, access_secret text default null)
returns jsonb language sql stable security definer set search_path='' as $$
  select jsonb_build_object('version',a.version,'status',a.status,
    'ready',public.managed_visit_access_ready(a.id),
    'can_respond',c.verified_at is not null or (a.buyer=auth.uid() and public.customer_kind()='buyer'),
    'confirmed',coalesce(a.buyer_confirmation in ('manual','account'),false),
    'starts_at',case when a.status in ('scheduled','completed') or public.managed_visit_access_ready(a.id) then lower(a.slot) end,
    'meeting_point',case when a.status in ('scheduled','completed') then cfg.origin_label end,
    'itinerary',case when a.status in ('scheduled','completed') or public.managed_visit_access_ready(a.id)
      then (select jsonb_agg(jsonb_build_object('title',s.listing_title,'time',lower(s.access_slot)) order by s.position)
        from public.managed_visit_stops s where s.appointment_id=a.id) else '[]'::jsonb end)
  from public.appointments a join public.concierge_visit_selections v on v.appointment_id=a.id
  join public.concierge_requirements r on r.id=v.requirement_id join public.concierge_contacts c on c.id=r.contact_id
  cross join public.visit_operations_settings cfg
  where a.id=appointment and cfg.id=1 and public.concierge_appointment_access(appointment,token,access_secret)
$$;

create function public.respond_concierge_appointment(appointment uuid, version uuid, operation text,
  token text, access_secret text, explanation text default null, keep_original boolean default null)
returns void language plpgsql security definer set search_path='' as $$
declare a public.appointments; guest_verified boolean; next_status text; retained tstzrange;
  original tstzrange; note text:=nullif(trim(explanation),'');
begin
  if not public.concierge_appointment_access(appointment,token,access_secret)
    or public.is_admin() or operation is null or operation not in ('confirm','reschedule','cancel')
  then raise exception 'Open your active visit before responding';end if;
  select * into strict a from public.appointments x where x.id=appointment and x.version=respond_concierge_appointment.version for update;
  if not public.concierge_appointment_access(appointment,token,access_secret) then raise exception 'Open the latest visit link';end if;
  if a.status in ('completed','cancelled','no_show') then raise exception 'This visit is closed';end if;
  if operation<>'confirm' and coalesce(length(note),0) not between 5 and 1000
  then raise exception 'Tell Nimra why the visit needs to change';end if;
  if operation='reschedule' and keep_original is null then raise exception 'Choose whether the original slot works';end if;
  if a.buyer=auth.uid() and public.customer_kind()='buyer' then
    perform public.calendar_action(jsonb_build_object('id',appointment,'version',version,'action',operation,
      'reason',case when operation='cancel' then 'Other' end,'note',note,
      'keep_original',case when keep_original then 'yes' else 'no' end));
    return;
  end if;
  select c.verified_at is not null into guest_verified from public.concierge_visit_selections s
    join public.concierge_requirements r on r.id=s.requirement_id
    join public.concierge_contacts c on c.id=r.contact_id where s.appointment_id=a.id;
  if guest_verified is distinct from true then raise exception 'Nimra must verify your contact before you change or confirm a schedule';end if;

  if operation='confirm' then
    if a.buyer_confirmation in ('account','manual') then return;end if;
    if a.status not in ('proposed','awaiting_confirmation') or not public.managed_visit_access_ready(a.id)
    then raise exception 'Nimra is still coordinating the schedule';end if;
    update public.appointments set buyer_confirmation='manual',status='awaiting_confirmation',version=gen_random_uuid()
      where id=a.id;
    next_status:='awaiting_confirmation';
  elsif operation='reschedule' then
    if a.status not in ('proposed','awaiting_confirmation','scheduled') then raise exception 'There is no proposed time to change';end if;
    original:=case when a.status='scheduled' then a.slot else coalesce(a.original_slot,a.slot) end;
    retained:=case when keep_original then
      case when a.status='scheduled' then a.slot else a.retained_slot end end;
    update public.appointments set status='reschedule_requested',version=gen_random_uuid(),
      original_slot=original,retained_slot=retained,buyer_confirmation=null,seller_confirmation=null,
      reschedule_count=reschedule_count+1,preferences=concat_ws(' · ',a.preferences,note)
      where id=a.id;
    update public.site_visits set status='rescheduled',confirmed_date=null,confirmed_time=null where id=a.visit_id;
    next_status:='reschedule_requested';
  else
    update public.appointments set status='cancelled',version=gen_random_uuid(),retained_slot=null,
      cancelled_at=now(),cancelled_by=auth.uid(),cancellation_reason='Other'
      where id=a.id;
    update public.site_visits set status='cancelled',confirmed_date=null,confirmed_time=null where id=a.visit_id;
    next_status:='cancelled';
  end if;
  insert into public.appointment_events(appointment_id,actor_id,actor_role,action,details)
    values(a.id,auth.uid(),'guest',operation,jsonb_build_object('from',a.status,'to',next_status,
      'source','verified_concierge_link','notes',note,'retained_slot',retained));
end;
$$;

create function public.admin_link_concierge_contact(contact uuid, account uuid, verification text)
returns void language plpgsql security definer set search_path='' as $$
declare existing public.concierge_contacts;
begin
  if not public.is_admin() or coalesce(length(trim(verification)),0) not between 10 and 500
  then raise exception 'Record identity and ownership verification before linking an account';end if;
  if not exists(select 1 from public.buyer_profiles b where b.user_id=account)
    and not exists(select 1 from public.seller_profiles s where s.user_id=account)
  then raise exception 'Use an existing Seeker or Owner account';end if;
  select * into strict existing from public.concierge_contacts where id=contact and verified_at is not null for update;
  if existing.account_id is not null and existing.account_id<>account then raise exception 'This contact already has a different account';end if;
  if existing.account_id=account then return;end if;
  if exists(select 1 from public.concierge_contacts c where c.account_id=account and c.id<>contact)
  then raise exception 'This account is already linked to a different verified record';end if;
  update public.concierge_contacts set account_id=account,updated_at=now() where id=contact;
  if exists(select 1 from public.buyer_profiles b where b.user_id=account) then
    update public.appointments a set buyer=account,version=gen_random_uuid() where a.buyer is null
      and exists(select 1 from public.concierge_visit_selections s join public.concierge_requirements r on r.id=s.requirement_id
        where s.appointment_id=a.id and r.contact_id=contact);
    update public.managed_visit_requests m set buyer_id=account where buyer_id is null
      and exists(select 1 from public.concierge_requirements r where r.id=m.concierge_requirement_id and r.contact_id=contact);
  end if;
  insert into public.activity_logs(actor_id,entity_type,entity_id,action,details)
    values(auth.uid(),'concierge_contact',contact,'account_linked',jsonb_build_object('account_id',account,'verification',trim(verification)));
end;
$$;

revoke execute on function public.concierge_appointment_access(uuid,text,text) from public,anon,authenticated;
revoke execute on function public.concierge_appointment_view(uuid,text,text),
  public.respond_concierge_appointment(uuid,uuid,text,text,text,text,boolean),public.admin_link_concierge_contact(uuid,uuid,text)
  from public,anon;
grant execute on function public.concierge_appointment_view(uuid,text,text),
  public.respond_concierge_appointment(uuid,uuid,text,text,text,text,boolean) to anon,authenticated;
grant execute on function public.admin_link_concierge_contact(uuid,uuid,text) to authenticated;

commit;
