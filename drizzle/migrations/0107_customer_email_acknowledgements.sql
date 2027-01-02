begin;
-- A manual customer reply is separate from the original online consent and is not inferred from a draft.
create table public.nimra_email_acknowledgements(
 id uuid primary key default gen_random_uuid(),
 acceptance_id uuid not null references public.nimra_terms_acceptances(id),
 received_at timestamptz not null,
 confirmation_subject text not null check(length(confirmation_subject) between 1 and 160),
 evidence_reference text not null check(length(evidence_reference) between 1 and 300),
 recorded_by uuid not null,
 recorded_at timestamptz not null default clock_timestamp(),
 unique(acceptance_id,evidence_reference)
);
alter table public.nimra_email_acknowledgements enable row level security;
revoke all on public.nimra_email_acknowledgements from public,anon,authenticated,service_role;
create function public.admin_record_nimra_email_acknowledgement(acceptance uuid,received timestamptz,subject text,evidence text,explicit_reply boolean) returns uuid
language plpgsql security definer set search_path='' as $$
declare original public.nimra_terms_acceptances; result uuid; current_match boolean;
begin
 if public.is_admin() is distinct from true or auth.uid() is null then raise exception 'Administrator required' using errcode='42501';end if;
 if explicit_reply is distinct from true or received is null or received>clock_timestamp()+interval '5 minutes' or coalesce(length(trim(subject)),0) not between 1 and 160 or coalesce(length(trim(evidence)),0) not between 1 and 300 then
  raise exception 'Enter the actual customer reply date, confirmation subject and email reference after receiving the reply';
 end if;
 select * into strict original from public.nimra_terms_acceptances where id=acceptance;
 if received<original.accepted_at then raise exception 'Reply cannot precede its recorded acceptance';end if;
 if original.record_kind in ('property','property_application','owner_review') then
  select (e->>'subject_matches_current_owner')::boolean into current_match from jsonb_array_elements(public.admin_nimra_terms(original.record_kind,original.record_id)) e where (e->>'id')::uuid=original.id;
  if current_match is distinct from true then raise exception 'The consent does not match the current Owner';end if;
 end if;
 insert into public.nimra_email_acknowledgements(acceptance_id,received_at,confirmation_subject,evidence_reference,recorded_by)
 values(original.id,received,trim(subject),trim(evidence),auth.uid()) on conflict(acceptance_id,evidence_reference) do nothing returning id into result;
 if result is null then raise exception 'This reply reference is already recorded';end if;
 return result;
end;$$;
create function public.admin_nimra_email_acknowledgements(acceptances uuid[]) returns jsonb
language sql stable security definer set search_path='' as $$
 select case when public.is_admin() and cardinality(acceptances)<=100 then coalesce((select jsonb_agg(to_jsonb(e) order by e.received_at desc) from public.nimra_email_acknowledgements e where e.acceptance_id=any(acceptances)),'[]'::jsonb) else '[]'::jsonb end;
$$;
revoke execute on function public.admin_record_nimra_email_acknowledgement(uuid,timestamptz,text,text,boolean),public.admin_nimra_email_acknowledgements(uuid[]) from public,anon,service_role;
grant execute on function public.admin_record_nimra_email_acknowledgement(uuid,timestamptz,text,text,boolean),public.admin_nimra_email_acknowledgements(uuid[]) to authenticated;
commit;
