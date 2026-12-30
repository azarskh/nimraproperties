begin;

create function public.seeker_enquiry_history()
returns table(id uuid, reference text, property_ref text, title text, kind text, status text, message text, created_at timestamptz)
language sql stable security definer set search_path='' as $$
  select e.id,e.ref_code,e.property_ref,p.title,e.kind,e.status,e.message,e.created_at
  from public.enquiries e
  left join public.properties p on p.id=e.property_id and p.status='published' and p.deleted_at is null
  where e.buyer_id=auth.uid() and public.customer_kind()='buyer'
  order by e.created_at desc,e.id desc;
$$;
revoke execute on function public.seeker_enquiry_history() from public,anon;
grant execute on function public.seeker_enquiry_history() to authenticated;

commit;
