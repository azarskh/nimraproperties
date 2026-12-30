begin;

grant select (appointment_id,quote_status,quoted_fee_paise,created_at)
  on public.managed_visit_requests to service_role;
grant select (appointment_id,position,property_reference,listing_title,locality,access_status,access_slot)
  on public.managed_visit_stops to service_role;
grant select (acceptance_id,appointment_id,amount_paise,deadline,state,submitted_at,received_at,verified_at)
  on public.managed_visit_payments to service_role;
grant select (payment_acceptance_id,amount_paise,reason,status,requested_at,completed_at)
  on public.managed_visit_refunds to service_role;
grant select (appointment_id,cancelled_at,cancellation_source,cancellation_reason,policy_outcome,travel_started_at)
  on public.managed_visit_outcomes to service_role;
grant select (id,reference,property_reference,seeker_id,transaction_kind,final_value_paise,base_rent_paise,
  owner_fee_paise,seeker_fee_paise,adjustment_paise,excess_adjustment_paise,closed_at)
  on public.brokerage_settlements to service_role;
grant select (id,settlement_id,payer,amount_paise,received_at,recorded_at)
  on public.brokerage_receipts to service_role;
grant select (payment_acceptance_id,settlement_id,eligible_fee_paise,applied_paise)
  on public.brokerage_visit_adjustments to service_role;

commit;
