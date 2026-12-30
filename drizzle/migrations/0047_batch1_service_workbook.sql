begin;

grant select (id,owner_id,property_id,service_code,status,quoted_fee_paise,created_at,updated_at)
  on public.owner_service_requests to service_role;
grant select (appointment_id,shoot_id,base_paise,travel_paise,offered_at,accepted_at,submitted_at,state,verified_at)
  on public.owner_photoshoot_charges to service_role;
grant select (id,appointment_id,requested_at,cancelled_at,policy,prior_slot)
  on public.managed_visit_rebookings to service_role;
grant select (acceptance_id,payment_acceptance_id,transferred_at)
  on public.managed_visit_payment_transfers to service_role;

create or replace function public.notify_appointment_event() returns trigger
language plpgsql security definer set search_path='' as $$
declare appointment_kind text;
begin
  if new.actor_role='admin' or new.action not in (
    'reschedule','cancel','confirm','withdraw_reschedule','decline',
    'tour_stop_confirmed','tour_stop_unavailable','photoshoot_quote_accepted'
  ) then return new;end if;
  select kind into appointment_kind from public.appointments where id=new.appointment_id;
  perform public.emit_admin_notification('appointment_event:'||new.id,'appointment_'||new.action,
    case when appointment_kind='visit' then 'visit' else 'shoot' end,new.appointment_id,
    case new.action when 'tour_stop_unavailable' then 'Owner unavailable for a tour stop'
      when 'tour_stop_confirmed' then 'Owner confirmed property access'
      when 'photoshoot_quote_accepted' then 'Owner accepted the photoshoot quote'
      else case when appointment_kind='visit' then 'Site visit updated' else 'Service appointment updated' end end,
    'A participant updated an appointment.');
  return new;
end;
$$;

create function public.admin_repeated_free_no_shows() returns jsonb
language sql stable security definer set search_path='' as $$
  select case when public.is_admin() then (
    select coalesce(jsonb_agg(jsonb_build_object('seeker',b.user_id,'name',b.full_name,'count',t.total)),'[]'::jsonb)
    from public.buyer_profiles b
    join (
      select r.buyer_id,count(*) as total
      from public.managed_visit_requests r
      join public.managed_visit_outcomes o on o.appointment_id=r.appointment_id
      where r.quote_status='priced' and r.quoted_fee_paise=0 and o.cancellation_source='no_show'
      group by r.buyer_id having count(*)>=2
    ) t on t.buyer_id=b.user_id
  ) end;
$$;
revoke execute on function public.admin_repeated_free_no_shows() from public,anon;
grant execute on function public.admin_repeated_free_no_shows() to authenticated;

commit;
