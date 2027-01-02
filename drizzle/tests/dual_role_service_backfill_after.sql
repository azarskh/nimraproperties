do $backfill_after$
begin
 if (select count(*) from qa_service_backfill b join public.concierge_service_requests r on r.id=b.id where r.requester_role=b.expected)<>4 then
  raise exception 'Historical service context backfill incorrectly attributed role';end if;
 if not has_column_privilege('service_role','public.appointments','guided_group_id','select')
 or not has_column_privilege('service_role','public.concierge_service_requests','reference','select')
 or has_column_privilege('authenticated','public.concierge_service_requests','requester_role','select') then
  raise exception 'Workbook grant or private role data protection changed';end if;
end $backfill_after$;
