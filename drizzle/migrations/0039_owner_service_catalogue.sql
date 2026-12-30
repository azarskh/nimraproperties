begin;

create table public.owner_services (
  code text primary key,
  title text not null,
  description text not null,
  available boolean not null default true,
  fee_paise integer check (fee_paise>=0),
  position smallint not null,
  updated_at timestamptz not null default now()
);
insert into public.owner_services(code,title,description,position) values
  ('photography','Professional photography','Arrange a Nimra property photoshoot.',1),
  ('painting','Painting','Request a painting quotation for your property.',2),
  ('cleaning','Cleaning','Request property cleaning before listing or handover.',3),
  ('plumbing','Plumbing','Enquire about plumbing work at your property.',4),
  ('electrical','Electrical repairs','Enquire about electrical repairs at your property.',5),
  ('moving','Packers and movers','Request help with packing and moving.',6),
  ('maintenance','Property maintenance','Discuss ongoing maintenance for your property.',7),
  ('remote_management','Remote property management','Discuss NRI or remote property care.',8),
  ('rental_agreement','Rental agreement assistance','Ask Nimra about rental agreement preparation.',9),
  ('service_agreement','Service agreement assistance','Ask about documenting a service agreement.',10),
  ('promotion','Premium property promotion','Enquire about optional featured property promotion.',11),
  ('video','Professional video walkthrough','Request a quotation for a property walkthrough video.',12);

create table public.owner_service_requests (
  id uuid primary key references public.appointments(id),
  owner_id uuid not null references public.seller_profiles(user_id),
  property_id uuid references public.properties(id),
  service_code text not null references public.owner_services(code),
  request_notes text not null,
  status text not null default 'new' check (status in ('new','contacted','quoted','closed','cancelled')),
  quoted_fee_paise integer check (quoted_fee_paise>=0),
  response_notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id)
);
alter table public.owner_services enable row level security;
alter table public.owner_service_requests enable row level security;
revoke all on public.owner_services,public.owner_service_requests from public,anon,authenticated;
grant select on public.owner_services,public.owner_service_requests to authenticated;
create policy owner_catalogue_read on public.owner_services for select to authenticated
  using(public.is_admin() or (public.customer_kind()='seller' and available));
create policy owner_service_request_read on public.owner_service_requests for select to authenticated
  using(public.is_admin() or (public.customer_kind()='seller' and owner_id=auth.uid()));

create function public.request_owner_service(service text, property uuid, notes text) returns uuid
language plpgsql security definer set search_path='' as $$
declare id uuid;
begin
  if public.customer_kind() is distinct from 'seller' then raise exception 'Owner account required';end if;
  if service='photography' or not exists(select 1 from public.owner_services where code=service and available)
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

create function public.manage_owner_service_request(
  request uuid, next_status text, price_paise integer, response text
) returns void language plpgsql security definer set search_path='' as $$
declare old_status text;
begin
  if not public.is_admin() then raise exception 'Administrator required';end if;
  if next_status is null or next_status not in ('contacted','quoted','closed','cancelled')
    or price_paise<0 or (next_status='quoted' and price_paise is null)
    or coalesce(length(trim(response)),0) not between 5 and 2000
  then raise exception 'Enter a status and a response for the owner';end if;
  select status into strict old_status from public.owner_service_requests where id=request for update;
  if old_status in ('closed','cancelled') then raise exception 'This service request is closed';end if;
  update public.owner_service_requests set status=next_status,quoted_fee_paise=price_paise,
    response_notes=trim(response),updated_at=now(),updated_by=auth.uid() where id=request;
  insert into public.appointment_events(appointment_id,actor_id,actor_role,action,details)
    values(request,auth.uid(),'admin','service_request_updated',jsonb_build_object('status',next_status));
end;
$$;

create function public.manage_owner_service(
  service text, enabled boolean, description text, price_paise integer
) returns void language plpgsql security definer set search_path='' as $$
begin
  if not public.is_admin() then raise exception 'Administrator required';end if;
  if enabled is null or coalesce(length(trim(description)),0) not between 5 and 1200 or price_paise<0
  then raise exception 'Check availability, description and price';end if;
  update public.owner_services set available=enabled,description=trim(manage_owner_service.description),
    fee_paise=price_paise,updated_at=now() where code=service;
  if not found then raise exception 'Service not found';end if;
end;
$$;

revoke execute on function public.request_owner_service(text,uuid,text),
  public.manage_owner_service_request(uuid,text,integer,text),
  public.manage_owner_service(text,boolean,text,integer) from public,anon;
grant execute on function public.request_owner_service(text,uuid,text),
  public.manage_owner_service_request(uuid,text,integer,text),
  public.manage_owner_service(text,boolean,text,integer) to authenticated;

create function public.owner_service_catalogue() returns jsonb
language sql stable security invoker set search_path='' as $$
  select coalesce(jsonb_agg(to_jsonb(s) order by s.position),'[]'::jsonb) from public.owner_services s;
$$;

create function public.owner_service_records(appointment uuid default null) returns jsonb
language sql stable security invoker set search_path='' as $$
  select coalesce(jsonb_agg(to_jsonb(r) order by r.created_at desc),'[]'::jsonb)
  from public.owner_service_requests r where appointment is null or r.id=appointment;
$$;
revoke execute on function public.owner_service_catalogue(),public.owner_service_records(uuid) from public,anon;
grant execute on function public.owner_service_catalogue(),public.owner_service_records(uuid) to authenticated;

commit;
