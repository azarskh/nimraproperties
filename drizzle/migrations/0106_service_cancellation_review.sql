begin;
-- The new cancellation policy applies only to quotations with recorded v2 acceptance.
create table public.concierge_service_cancellation_reviews (
 line_id uuid primary key references public.owner_service_requests(id),
 requested_at timestamptz not null default clock_timestamp(),
 requested_by uuid, initiator text not null check(initiator in ('customer','nimra')),
 reason text not null check(length(reason) between 5 and 1000),
 scheduled_start timestamptz, eligible_full_refund boolean not null,
 state text not null default 'pending' check(state in ('pending','approved','declined')),
 decision_note text, reviewed_by uuid, reviewed_at timestamptz,
 refund_due_paise integer check(refund_due_paise>=0)
);
alter table public.concierge_service_cancellation_reviews enable row level security;
revoke all on public.concierge_service_cancellation_reviews from public,anon,authenticated,service_role;

create function public.service_cancellation_policy_applies(line uuid) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.concierge_service_quotes q join public.nimra_terms_acceptances t on t.record_kind='service_quote' and t.record_id=q.id and t.action='service_quote_accept'
 where q.line_id=line and q.status='accepted' and t.version='2027-01-02-v2')
$$;
revoke execute on function public.service_cancellation_policy_applies(uuid) from public,anon,authenticated;

create function public.request_service_cancellation(line uuid, token text, reason text, nimra_initiated boolean default false) returns void
language plpgsql security definer set search_path='' as $$
declare a public.appointments; req uuid; verified boolean;
begin
 select s.concierge_request_id, c.verified_at is not null into req,verified from public.owner_service_requests s
 join public.concierge_service_requests r on r.id=s.concierge_request_id join public.concierge_contacts c on c.id=r.contact_id where s.id=line;
 if req is null or not public.concierge_service_access(req,token) or (not public.is_admin() and (not verified or nimra_initiated))
 or not public.service_cancellation_policy_applies(line) or length(trim(coalesce(reason,''))) not between 5 and 1000
 then raise exception 'Valid current service cancellation request required';end if;
 select * into strict a from public.appointments x where x.id=line for update;
 if a.status in ('cancelled','completed','no_show') then raise exception 'Contact Nimra for a review of the completed or closed service';end if;
 insert into public.concierge_service_cancellation_reviews(line_id,requested_by,initiator,reason,scheduled_start,eligible_full_refund)
 values(line,auth.uid(),case when nimra_initiated then 'nimra' else 'customer' end,trim(reason),
 case when a.status='scheduled' then lower(a.slot) end,
 nimra_initiated or a.status<>'scheduled' or coalesce(lower(a.slot)>=now()+interval '24 hours',true))
 on conflict(line_id) do update set state='pending',initiator='nimra',eligible_full_refund=true,reason=excluded.reason,requested_at=excluded.requested_at,requested_by=excluded.requested_by,reviewed_at=null,reviewed_by=null,decision_note=null,refund_due_paise=null
 where nimra_initiated and public.concierge_service_cancellation_reviews.state='declined';
end;
$$;
create function public.admin_review_service_cancellation(line uuid, approve boolean, full_refund boolean, note text) returns void
language plpgsql security definer set search_path='' as $$
declare r public.concierge_service_cancellation_reviews; paid integer;
begin
 if not public.is_admin() or approve is null or full_refund is null or length(trim(coalesce(note,''))) not between 5 and 1000 then raise exception 'Record the documented cancellation decision';end if;
 perform 1 from public.appointments a where a.id=line and a.status not in ('completed','no_show','cancelled') for update;
 if not found then raise exception 'Review a closed service as a dispute without changing its completion history';end if;
 select * into strict r from public.concierge_service_cancellation_reviews x where x.line_id=line for update;
 if r.state<>'pending' then raise exception 'Cancellation already reviewed';end if;
 if r.eligible_full_refund and (not approve or not full_refund) then raise exception 'Eligible cancellations must allow a full refund';end if;
 if approve and not full_refund then raise exception 'A late cancellation requires a fair review; approve an exception with full refund or decline voluntary cancellation';end if;
 if approve and exists(select 1 from public.concierge_service_quotes q join public.concierge_service_receipts v on v.quote_id=q.id and v.state='pending' where q.line_id=line and q.status='accepted') then raise exception 'Verify or reject pending payment evidence before calculating the eligible refund';end if;
 select coalesce(sum(v.amount_paise),0)::integer into paid from public.concierge_service_quotes q join public.concierge_service_receipts v on v.quote_id=q.id and v.state='verified'
 join public.payments p on p.id=v.payment_id and p.status='verified' where q.line_id=line and q.status='accepted';
 update public.concierge_service_cancellation_reviews set state=case when approve then 'approved' else 'declined' end,decision_note=trim(note),
 reviewed_by=auth.uid(),reviewed_at=now(),refund_due_paise=case when approve and full_refund then paid else 0 end where line_id=line;
 insert into public.appointment_events(appointment_id,actor_id,actor_role,action,details)
 values(line,auth.uid(),'admin','service_cancellation_reviewed',jsonb_build_object('approved',approve,'refund_due_paise',case when approve then paid else 0 end));
end;
$$;
-- Generic appointment controls cannot bypass the recorded policy. Existing legacy agreements are untouched.
create function public.guard_service_cancellation_review() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if new.status='cancelled' and old.status<>'cancelled' and public.service_cancellation_policy_applies(new.id)
 and not exists(select 1 from public.concierge_service_cancellation_reviews r where r.line_id=new.id and r.state='approved')
 then raise exception 'Review the service cancellation and refund decision first';end if;
 if new.status<>old.status and new.status in ('proposed','scheduled','completed','no_show') and exists(select 1 from public.concierge_service_cancellation_reviews r where r.line_id=new.id and r.state='approved') then raise exception 'Close the approved cancellation before any further service scheduling';end if;
 return new;
end;
$$;
create trigger service_cancellation_review_guard before update of status on public.appointments for each row execute function public.guard_service_cancellation_review();

-- Do not accept new proof after a cancellation has been approved; historical verified receipts remain readable.
create function public.guard_cancelled_service_payment() returns trigger
language plpgsql security definer set search_path='' as $$
declare a public.appointments;
begin
 select a0.* into strict a from public.appointments a0 join public.concierge_service_quotes q on q.line_id=a0.id where q.id=new.quote_id for update of a0;
 if a.status='cancelled' or exists(select 1 from public.concierge_service_cancellation_reviews r where r.line_id=a.id and r.state='approved') then
  raise exception 'Payment cannot be submitted for a cancelled service';
 end if;
 return new;
end;
$$;
create trigger cancelled_service_payment_guard before insert on public.concierge_service_receipts for each row execute function public.guard_cancelled_service_payment();

-- Actual externally completed refunds are recorded separately from the original verified payment.
create table public.concierge_service_refunds (
 id uuid primary key default gen_random_uuid(),
 line_id uuid not null unique references public.concierge_service_cancellation_reviews(line_id),
 amount_paise integer not null check(amount_paise>0),
 reference text not null unique check(reference ~ '^[A-Z0-9-]{6,50}$'),
 refunded_on date not null,
 verified_by uuid not null references auth.users(id),
 verified_at timestamptz not null default clock_timestamp(),
 note text not null check(length(note) between 5 and 1000)
);
alter table public.concierge_service_refunds enable row level security;
revoke all on public.concierge_service_refunds from public,anon,authenticated,service_role;

create function public.admin_record_service_refund(line uuid, amount_paise integer, transfer_reference text, transferred_on date, verified boolean, note text) returns uuid
language plpgsql security definer set search_path='' as $$
declare r public.concierge_service_cancellation_reviews; actual public.concierge_service_refunds; normalized text:=upper(trim(transfer_reference));
begin
 if not public.is_admin() or verified is distinct from true or normalized is null or normalized !~ '^[A-Z0-9-]{6,50}$' or transferred_on is null
 or transferred_on>(now() at time zone 'Asia/Kolkata')::date or length(trim(coalesce(note,''))) not between 5 and 1000
 then raise exception 'Verify the actual refund transfer, amount, reference and date';end if;
 select * into strict r from public.concierge_service_cancellation_reviews x where x.line_id=line for update;
 if r.state<>'approved' or coalesce(r.refund_due_paise,0)<=0 or r.refund_due_paise is distinct from amount_paise
 or transferred_on<(r.requested_at at time zone 'Asia/Kolkata')::date
 then raise exception 'Refund must match an approved amount and actual transfer date';end if;
 select * into actual from public.concierge_service_refunds x where x.line_id=line;
 if found then raise exception 'This service refund has already been recorded';end if;
 insert into public.concierge_service_refunds(line_id,amount_paise,reference,refunded_on,verified_by,note)
 values(line,amount_paise,normalized,transferred_on,auth.uid(),trim(note)) returning * into actual;
 insert into public.appointment_events(appointment_id,actor_id,actor_role,action,details)
 values(line,auth.uid(),'admin','service_refund_verified',jsonb_build_object('refund_id',actual.id,'amount_paise',actual.amount_paise));
 return actual.id;
end;
$$;
revoke execute on function public.admin_record_service_refund(uuid,integer,text,date,boolean,text) from public,anon;
grant execute on function public.admin_record_service_refund(uuid,integer,text,date,boolean,text) to authenticated;

create function public.service_cancellation_status(line uuid, token text default null) returns jsonb
language sql stable security definer set search_path='' as $$
 select jsonb_build_object('applies',public.service_cancellation_policy_applies(line),
 'review',case when x.line_id is not null then jsonb_build_object('state',x.state,'eligible_full_refund',x.eligible_full_refund,'refund_due_paise',x.refund_due_paise,'decision_note',x.decision_note,'requested_at',x.requested_at,'reason',x.reason,'initiator',x.initiator,'refund',case when f.id is not null then jsonb_build_object('id',f.id,'amount_paise',f.amount_paise,'reference',f.reference,'refunded_on',f.refunded_on,'verified_at',f.verified_at) end) end)
 from public.owner_service_requests s left join public.concierge_service_cancellation_reviews x on x.line_id=s.id left join public.concierge_service_refunds f on f.line_id=s.id
 where s.id=line and public.concierge_service_access(s.concierge_request_id,token)
$$;
revoke execute on function public.request_service_cancellation(uuid,text,text,boolean),public.service_cancellation_status(uuid,text),public.admin_review_service_cancellation(uuid,boolean,boolean,text) from public;
grant execute on function public.request_service_cancellation(uuid,text,text,boolean),public.service_cancellation_status(uuid,text) to anon,authenticated;
grant execute on function public.admin_review_service_cancellation(uuid,boolean,boolean,text) to authenticated;
commit;
