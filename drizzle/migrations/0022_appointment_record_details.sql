begin;

create or replace function public.calendar_items()
returns jsonb language sql stable security definer set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', a.id,
    'version', a.version,
    'kind', a.kind,
    'status', a.status,
    'title', concat_ws(' · ', p.ref_code, p.title),
    'reference', coalesce(v.ref_code, s.ref_code),
    'property', case when p.id is not null then jsonb_build_object(
      'reference', p.ref_code, 'title', p.title, 'locality', p.locality
    ) end,
    'start', lower(a.slot),
    'finish', upper(a.slot),
    'reservation', lower(case when a.status = 'scheduled' then a.slot else a.retained_slot end),
    'buyerConfirmed', a.buyer_confirmation,
    'sellerConfirmed', a.seller_confirmation,
    'payment', s.payment_status,
    'serviceCharge', s.charge,
    'requestedDate', case when public.is_admin() or a.buyer = auth.uid() then v.requested_date end,
    'requestedTime', case when public.is_admin() or a.buyer = auth.uid() then v.requested_time end,
    'preferences', case when public.is_admin() or a.buyer = auth.uid() or a.kind <> 'visit'
      then a.preferences end,
    'history', case when public.is_admin() then (
      select coalesce(jsonb_agg(jsonb_build_object(
        'action', ev.action, 'at', ev.created_at, 'actor', ev.actor_role, 'details', ev.details::text
      ) order by ev.created_at), '[]')
      from public.appointment_events ev where ev.appointment_id = a.id
    ) end,
    'admin', case when public.is_admin() then jsonb_build_object(
      'notes', a.notes,
      'availability', p.visit_availability,
      'contact', concat_ws(' · ', v.name, v.phone,
        coalesce(sp.full_name, s.contact_name, p.owner_name), coalesce(sp.phone, s.contact_phone, p.owner_phone)),
      'buyer', case when a.kind = 'visit' then jsonb_build_object(
        'id', bp.user_id, 'name', coalesce(v.name, bp.full_name),
        'phone', coalesce(v.phone, bp.phone), 'email', coalesce(nullif(v.email, ''), bp.email)
      ) end,
      'seller', case when a.kind <> 'blocked' then jsonb_build_object(
        'id', coalesce(sc.id, pc.id),
        'name', coalesce(nullif(sp.full_name, ''), sc.full_name, s.contact_name, pc.full_name, p.owner_name),
        'phone', coalesce(nullif(sp.phone, ''), sc.phone, s.contact_phone, pc.phone, p.owner_phone),
        'email', coalesce(nullif(sp.email, ''), sc.email, pc.email, p.owner_email)
      ) end
    ) end
  ) order by lower(a.slot) nulls first, a.created_at), '[]'::jsonb)
  from public.appointments a
  left join public.properties p on p.id = a.property_id
  left join public.site_visits v on v.id = a.visit_id
  left join public.photo_shoots s on s.id = a.shoot_id
  left join public.buyer_profiles bp on bp.user_id = a.buyer
  left join public.seller_profiles sp on sp.user_id = a.seller
  left join public.seller_contacts sc on sc.auth_user_id = a.seller
  left join public.seller_contacts pc on pc.id = p.seller_contact_id
  where public.is_admin()
     or (public.customer_kind() = 'buyer' and a.buyer = auth.uid())
     or (public.customer_kind() = 'seller' and a.seller = auth.uid());
$$;

revoke execute on function public.calendar_items() from public, anon;
grant execute on function public.calendar_items() to authenticated;

commit;
