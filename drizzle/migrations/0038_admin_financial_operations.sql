begin;

create function public.admin_financial_operations() returns jsonb
language sql stable security definer set search_path='' as $$
  select case when public.is_admin() then (
    with ledger as (
      select p.acceptance_id as id,'visit'::text as category,coalesce(v.ref_code,'Visit') as reference,
        p.appointment_id,p.amount_paise::bigint as expected,p.amount_paise::bigint as received,
        p.state as status,p.received_at as received_at,p.verified_at,p.submitted_at as submitted_at,
        p.method,p.receipt_reference
      from public.managed_visit_payments p
      join public.appointments a on a.id=p.appointment_id left join public.site_visits v on v.id=a.visit_id
      union all
      select p.id,p.purpose,coalesce(p.ref_code,'Payment'),a.id,
        round(p.amount*100)::bigint,round(p.amount*100)::bigint,p.status,
        p.paid_on::timestamp at time zone 'Asia/Kolkata',p.verified_at,p.created_at,p.method,p.reference_no
      from public.payments p
      left join public.appointments a on a.shoot_id=p.photo_shoot_id
      union all
      select b.id,'brokerage_'||s.transaction_kind,s.reference,null::uuid,b.amount_paise,b.amount_paise,
        'verified',b.received_at,b.recorded_at,b.recorded_at,'offline',b.receipt_reference
      from public.brokerage_receipts b join public.brokerage_settlements s on s.id=b.settlement_id
      union all
      select r.payment_acceptance_id,'visit_refund',coalesce(v.ref_code,'Refund'),p.appointment_id,
        r.amount_paise::bigint,-r.amount_paise::bigint,r.status,r.completed_at,r.completed_at,
        r.requested_at,'upi',r.transaction_reference
      from public.managed_visit_refunds r join public.managed_visit_payments p
        on p.acceptance_id=r.payment_acceptance_id
      join public.appointments a on a.id=p.appointment_id left join public.site_visits v on v.id=a.visit_id
    ), amounts as (
      select *,case when status in ('verified','late_review') or (category='visit_refund' and status='completed')
        then received else 0 end as recognised
      from ledger
    ), orders as (
      select id,owner_fee_paise+seeker_fee_paise-adjustment_paise
        - (select coalesce(sum(r.amount_paise),0) from public.brokerage_receipts r where r.settlement_id=s.id) as due
      from public.brokerage_settlements s
    )
    select jsonb_build_object(
      'collected',coalesce((select sum(recognised) from amounts),0),
      'monthly',coalesce((select sum(recognised) from amounts where date_trunc('month',received_at at time zone 'Asia/Kolkata')=date_trunc('month',now() at time zone 'Asia/Kolkata')),0),
      'pending_verification',(select count(*) from amounts where status='pending_verification'),
      'pending_refunds',(select count(*) from amounts where category='visit_refund' and status='pending'),
      'outstanding_brokerage',coalesce((select sum(due) from orders),0),
      'completed_transactions',(select count(*) from orders),
      'rows',coalesce((select jsonb_agg(to_jsonb(x) order by x.recorded_at desc nulls last) from (
        select id,category,reference,appointment_id,expected,status,recognised,
          coalesce(submitted_at,verified_at,received_at) as recorded_at,method,receipt_reference
        from amounts order by coalesce(submitted_at,verified_at,received_at) desc nulls last,id limit 300
      ) x),'[]'::jsonb),
      'categories',coalesce((select jsonb_agg(to_jsonb(x) order by x.category)
        from (select category,sum(recognised) as collected from amounts group by category) x),'[]'::jsonb))
  ) else null end;
$$;
revoke execute on function public.admin_financial_operations() from public,anon;
grant execute on function public.admin_financial_operations() to authenticated;

create function public.admin_operational_holds() returns jsonb
language sql stable security definer set search_path='' as $$
  select case when public.is_admin() then coalesce(jsonb_agg(jsonb_build_object(
    'appointment',r.appointment_id,'until',r.provisional_until)),'[]'::jsonb) end
  from public.operational_calendar_reservations r
  where r.provisional_until>now();
$$;
revoke execute on function public.admin_operational_holds() from public,anon;
grant execute on function public.admin_operational_holds() to authenticated;

commit;
