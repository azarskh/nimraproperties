begin;

create function public.admin_appointment_register() returns jsonb
language sql stable security definer set search_path='' as $$
  select case when public.is_admin() then coalesce(jsonb_agg(jsonb_build_object(
    'id',a.id,'kind',a.kind,'status',a.status,'title',coalesce(nullif(concat_ws(' · ',p.ref_code,p.title),''),service.title),
    'reference',coalesce(v.ref_code,s.ref_code), 'start',lower(a.slot),
    'property_id',p.id,'locality',p.locality,'seeker_id',a.buyer,
    'created_at',a.created_at,'updated_at',greatest(a.created_at,(select max(e.created_at) from public.appointment_events e where e.appointment_id=a.id)),
    'buyer',coalesce(b.full_name,v.name),'owner',coalesce(o.full_name,c.full_name,s.contact_name),
    'buyerConfirmed',a.buyer_confirmation,'sellerConfirmed',a.seller_confirmation,
    'payment',case when payment.state='awaiting_payment' and payment.deadline<=now() then 'expired'
      else coalesce(payment.state,s.payment_status) end,
    'stops',cardinality(managed.property_ids),'service_status',sr.status
  ) order by a.created_at desc,a.id),'[]'::jsonb) end
  from public.appointments a
  left join public.properties p on p.id=a.property_id
  left join public.seller_contacts c on c.id=p.seller_contact_id
  left join public.site_visits v on v.id=a.visit_id
  left join public.photo_shoots s on s.id=a.shoot_id
  left join public.buyer_profiles b on b.user_id=a.buyer
  left join public.seller_profiles o on o.user_id=a.seller
  left join public.managed_visit_requests managed on managed.appointment_id=a.id
  left join public.owner_service_requests sr on sr.id=a.id
  left join public.owner_services service on service.code=sr.service_code
  left join lateral (
    select pay.state,pay.deadline from public.managed_visit_payments pay
    join public.managed_visit_acceptances consent on consent.id=pay.acceptance_id
    where pay.appointment_id=a.id
    order by consent.accepted_at desc,consent.id desc limit 1
  ) payment on true
  where a.kind in ('visit','shoot','assistance');
$$;
revoke execute on function public.admin_appointment_register() from public,anon;
grant execute on function public.admin_appointment_register() to authenticated;

commit;
