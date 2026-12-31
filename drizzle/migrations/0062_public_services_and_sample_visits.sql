begin;

create function public.public_service_catalogue()
returns table (code text, title text, description text, fee_paise integer)
language sql stable security definer set search_path='' as $$
  select s.code,s.title,s.description,s.fee_paise
  from public.owner_services s
  where s.available and s.code<>'video'
  order by s.position,s.code;
$$;
revoke execute on function public.public_service_catalogue() from public;
grant execute on function public.public_service_catalogue() to anon,authenticated;

create function public.reject_sample_visit_stop() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if exists(select 1 from public.properties where id=new.property_id and slug like 'demo-%') then
    raise exception 'One or more listings are unavailable' using errcode='23514';
  end if;
  return new;
end;
$$;
revoke execute on function public.reject_sample_visit_stop() from public,anon,authenticated;
create trigger reject_sample_visit_stop before insert or update of property_id on public.managed_visit_stops
  for each row execute function public.reject_sample_visit_stop();

commit;
