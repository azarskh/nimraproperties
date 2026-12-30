begin;

create or replace function public.managed_visit_cancellation_status(appointment uuid) returns jsonb
language sql stable security definer set search_path='' as $$
  select jsonb_build_object(
    'travel_started_at',o.travel_started_at,'cancelled_at',o.cancelled_at,'outcome',o.policy_outcome,
    'complimentary_rebooking_used',exists(
      select 1 from public.managed_visit_rebookings q where q.appointment_id=r.appointment_id
        and q.policy='complimentary_reschedule'),
    'can_rebook',coalesce(a.status='cancelled' and o.cancelled_at is not null
      and o.policy_outcome in ('refund_or_reschedule','complimentary_reschedule')
      and not (o.policy_outcome='complimentary_reschedule' and exists(
        select 1 from public.managed_visit_rebookings q where q.appointment_id=r.appointment_id
          and q.policy='complimentary_reschedule'))
      and not exists(select 1 from public.managed_visit_stops st join public.properties p on p.id=st.property_id
        where st.appointment_id=r.appointment_id and (p.status<>'published' or p.deleted_at is not null))
      and not exists(select 1 from public.managed_visit_payments p
        left join public.managed_visit_refunds f on f.payment_acceptance_id=p.acceptance_id
        where p.appointment_id=r.appointment_id
          and (p.state in ('late_review','pending_verification') or f.status='completed')),false),
    'refunds',coalesce((select jsonb_agg(jsonb_build_object(
      'acceptance',f.payment_acceptance_id,'amount_paise',f.amount_paise,'status',f.status,
      'completed_at',f.completed_at))
      from public.managed_visit_refunds f join public.managed_visit_payments p
        on p.acceptance_id=f.payment_acceptance_id where p.appointment_id=r.appointment_id),'[]'::jsonb))
  from public.managed_visit_requests r
  join public.appointments a on a.id=r.appointment_id
  left join public.managed_visit_outcomes o on o.appointment_id=r.appointment_id
  where r.appointment_id=appointment
    and (public.is_admin() or (public.customer_kind()='buyer' and r.buyer_id=auth.uid()));
$$;

commit;
