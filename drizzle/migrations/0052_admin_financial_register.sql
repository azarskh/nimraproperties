begin;

create view public.admin_financial_ledger as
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
      union all
      select s.id,'settlement_'||s.transaction_kind,s.reference,null::uuid,
        s.owner_fee_paise+s.seeker_fee_paise-s.adjustment_paise,0::bigint,
        case when s.owner_fee_paise+s.seeker_fee_paise-s.adjustment_paise >
          (select coalesce(sum(r.amount_paise),0) from public.brokerage_receipts r where r.settlement_id=s.id)
          then 'outstanding' else 'settled' end,
        null::timestamptz,null::timestamptz,s.closed_at,null::text,null::text
      from public.brokerage_settlements s
  )
  select l.id,l.category,l.reference,l.appointment_id,l.expected,l.status,l.method,l.receipt_reference,
    case when l.status in ('verified','late_review') or (l.category='visit_refund' and l.status='completed')
      then l.received else 0 end as recognised,
    coalesce(l.submitted_at,l.verified_at,l.received_at) as recorded_at,
    coalesce(b.full_name,v.name,photo.contact_name,owner.full_name,offline.payer_name) as customer,
    p.ref_code as property_reference,p.title as property_title,p.locality,refund.reason as refund_reason
  from ledger l
  left join public.appointments a on a.id=l.appointment_id
  left join public.brokerage_settlements s on (l.category like 'brokerage_%' or l.category like 'settlement_%') and s.reference=l.reference
  left join public.properties p on p.id=coalesce(a.property_id,s.property_id)
  left join public.buyer_profiles b on b.user_id=coalesce(a.buyer,s.seeker_id)
  left join public.site_visits v on v.id=a.visit_id
  left join public.photo_shoots photo on photo.id=a.shoot_id
  left join public.seller_profiles owner on owner.user_id=a.seller
  left join public.payments offline on offline.id=l.id
  left join public.managed_visit_refunds refund on l.category='visit_refund' and refund.payment_acceptance_id=l.id;

revoke all on public.admin_financial_ledger from public,anon,authenticated;

create function public.admin_financial_page(criteria jsonb, start_at integer default 0, page_size integer default 30)
returns jsonb language sql stable security definer set search_path='' as $$
  select case when public.is_admin() then (
    with filtered as (
      select l.* from public.admin_financial_ledger l
      where (nullif(criteria->>'category','') is null or l.category=criteria->>'category')
        and (nullif(criteria->>'status','') is null or l.status=criteria->>'status')
        and (nullif(criteria->>'method','') is null or l.method=criteria->>'method')
        and (nullif(criteria->>'from','') is null or (l.recorded_at at time zone 'Asia/Kolkata')::date >= (criteria->>'from')::date)
        and (nullif(criteria->>'to','') is null or (l.recorded_at at time zone 'Asia/Kolkata')::date <= (criteria->>'to')::date)
        and (nullif(criteria->>'min','') is null or l.expected >= (criteria->>'min')::numeric)
        and (nullif(criteria->>'max','') is null or l.expected <= (criteria->>'max')::numeric)
        and strpos(lower(concat_ws(' ',l.reference,l.receipt_reference,l.method,l.customer,l.property_reference,l.property_title,l.locality,replace(l.refund_reason,'_',' '))),
          lower(coalesce(trim(criteria->>'query'),'')))>0
    ), page as (
      select *, row_number() over (order by
        case when criteria->>'oldest'='true' then recorded_at end asc nulls last,
        case when criteria->>'oldest' is distinct from 'true' then recorded_at end desc nulls last,
        category,id) as sequence
      from filtered
    )
    select jsonb_build_object(
      'count',(select count(*) from filtered),
      'rows',coalesce((select jsonb_agg(to_jsonb(x)-'sequence' order by x.sequence)
        from page x where x.sequence>greatest(0,start_at)
          and x.sequence<=greatest(0,start_at)::bigint+least(100,greatest(1,page_size))), '[]'::jsonb),
      'categories',(select coalesce(jsonb_agg(distinct category),'[]'::jsonb) from public.admin_financial_ledger),
      'methods',coalesce((select jsonb_agg(distinct method) from public.admin_financial_ledger where method is not null),'[]'::jsonb),
      'statuses',coalesce((select jsonb_agg(distinct status) from public.admin_financial_ledger),'[]'::jsonb))
  ) end;
$$;
revoke execute on function public.admin_financial_page(jsonb,integer,integer) from public,anon;
grant execute on function public.admin_financial_page(jsonb,integer,integer) to authenticated;

commit;
