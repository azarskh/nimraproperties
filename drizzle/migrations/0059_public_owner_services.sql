begin;

create function public.public_owner_services()
returns table (code text,title text,description text)
language sql stable security definer set search_path='' as $$
  select s.code,s.title,s.description from public.owner_services s
  where s.available and s.code<>'video'
  order by s.position,s.code;
$$;
revoke execute on function public.public_owner_services() from public;
grant execute on function public.public_owner_services() to anon,authenticated;

-- Keep historical walkthrough enquiries readable while preventing new paid walkthrough requests.
create or replace function public.request_owner_service(service text, property uuid, notes text) returns uuid
language plpgsql security definer set search_path='' as $$
declare id uuid;
begin
  if public.customer_kind() is distinct from 'seller' then raise exception 'Owner account required';end if;
  if service in ('photography','video')
    or not exists(select 1 from public.owner_services where code=service and available)
    or coalesce(length(trim(notes)),0) not between 5 and 2000
    or (property is not null and not exists(select 1 from public.properties where properties.id=property
      and seller_user_id=auth.uid() and deleted_at is null))
  then raise exception 'Choose an available service and enter the request details';end if;
  insert into public.appointments(kind,seller,property_id,preferences)
    values('assistance',auth.uid(),property,trim(notes)) returning appointments.id into id;
  insert into public.owner_service_requests(id,owner_id,property_id,service_code,request_notes)
    values(id,auth.uid(),property,service,trim(notes));
  return id;
end;
$$;

commit;
