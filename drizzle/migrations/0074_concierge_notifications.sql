begin;

alter table public.customer_notifications drop constraint customer_notifications_entity_type_check;
alter table public.customer_notifications add constraint customer_notifications_entity_type_check
  check(entity_type in ('listing','enquiry','seeker_visit','owner_visit','photoshoot','service',
    'concierge_requirement','concierge_service'));

create function public.notify_concierge_events() returns trigger
language plpgsql security definer set search_path='' as $$
declare record_id uuid; recipient uuid; label text;
begin
  case tg_table_name
    when 'concierge_requirements' then
      perform public.emit_admin_notification('concierge-requirement:'||new.id,'concierge_intake',
        'concierge_requirement',new.id,'New Seeker requirement','Review its criteria and prepare matches.');
    when 'concierge_collections' then
      select c.account_id into recipient from public.concierge_requirements r
        join public.concierge_contacts c on c.id=r.contact_id where r.id=new.requirement_id;
      perform public.emit_customer_notification(recipient,'concierge-collection:'||new.id,
        'concierge_requirement',new.requirement_id,'Your curated properties are ready');
    when 'concierge_visit_feedback' then
      if tg_op='INSERT' or (new.response,new.comment) is distinct from (old.response,old.comment) then
        perform public.emit_admin_notification('concierge-feedback:'||new.id||':'||new.updated_at,
          'concierge_feedback','concierge_requirement',new.requirement_id,
          'New feedback on a guided visit','Review the response before following up.');
      end if;
    when 'concierge_listing_reviews' then
      if new.status is distinct from old.status then
        perform public.emit_admin_notification('concierge-listing-review:'||new.id||':'||new.status,
          'concierge_owner_review','property',new.property_id,
          case when new.status='approved' then 'Owner approved the listing draft' else 'Owner requested listing corrections' end,
          'Open the private listing workspace.');
      end if;
    when 'concierge_service_requests' then
      perform public.emit_admin_notification('concierge-service:'||new.id,'concierge_service_intake',
        'concierge_service',new.id,'New service request','Review and prepare itemized quotes.');
    when 'concierge_service_quotes' then
      select s.concierge_request_id,c.account_id into record_id,recipient from public.owner_service_requests s
        join public.concierge_service_requests r on r.id=s.concierge_request_id
        join public.concierge_contacts c on c.id=r.contact_id where s.id=new.line_id;
      if tg_op='INSERT' then
        perform public.emit_customer_notification(recipient,'concierge-service-quote:'||new.id,
          'concierge_service',record_id,'Nimra prepared a service quote');
      elsif new.status is distinct from old.status and new.status in ('accepted','changes_requested','declined') then
        perform public.emit_admin_notification('concierge-service-response:'||new.id||':'||new.status,
          'concierge_service_response','concierge_service',record_id,'A service quote has a response',
          'Open the service request to see the next action.');
      end if;
    when 'concierge_service_receipts' then
      select s.concierge_request_id,c.account_id into record_id,recipient from public.concierge_service_quotes q
        join public.owner_service_requests s on s.id=q.line_id
        join public.concierge_service_requests r on r.id=s.concierge_request_id
        join public.concierge_contacts c on c.id=r.contact_id where q.id=new.quote_id;
      if tg_op='INSERT' then
        perform public.emit_admin_notification('concierge-service-receipt:'||new.id,
          'concierge_service_receipt','concierge_service',record_id,'Service receipt awaiting verification',
          'Check that the correct funds were received.');
      elsif new.state is distinct from old.state then
        label:=case when new.state='verified' then 'Your service payment was verified' else 'Your service receipt needs a correction' end;
        perform public.emit_customer_notification(recipient,'concierge-service-receipt:'||new.id||':'||new.state,
          'concierge_service',record_id,label);
      end if;
    when 'concierge_deals' then
      if new.status is distinct from old.status and new.status in ('closed','lost') then
        select c.account_id into recipient from public.concierge_requirements r
          join public.concierge_contacts c on c.id=r.contact_id where r.id=new.requirement_id;
        perform public.emit_customer_notification(recipient,'concierge-deal:'||new.id||':'||new.status,
          'concierge_requirement',new.requirement_id,'Nimra updated your property requirement');
      end if;
  end case;
  return new;
end;
$$;
revoke execute on function public.notify_concierge_events() from public,anon,authenticated;
create trigger concierge_intake_notification after insert on public.concierge_requirements
  for each row execute function public.notify_concierge_events();
create trigger concierge_collection_notification after insert on public.concierge_collections
  for each row execute function public.notify_concierge_events();
create trigger concierge_feedback_notification after insert or update on public.concierge_visit_feedback
  for each row execute function public.notify_concierge_events();
create trigger concierge_listing_notification after update of status on public.concierge_listing_reviews
  for each row execute function public.notify_concierge_events();
create trigger concierge_service_notification after insert on public.concierge_service_requests
  for each row execute function public.notify_concierge_events();
create trigger concierge_service_quote_notification after insert or update of status on public.concierge_service_quotes
  for each row execute function public.notify_concierge_events();
create trigger concierge_service_receipt_notification after insert or update of state on public.concierge_service_receipts
  for each row execute function public.notify_concierge_events();
create trigger concierge_deal_notification after update of status on public.concierge_deals
  for each row execute function public.notify_concierge_events();
commit;
