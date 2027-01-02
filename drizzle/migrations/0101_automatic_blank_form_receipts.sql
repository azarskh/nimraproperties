begin;

-- A single matching routine supports the explicit Admin fallback and
-- automatic receipt association. Public callers need the invitation AND
-- the receipt's own proof (or authenticated ownership of the application).
create function public.bind_blank_form_receipt_internal(
  form_id uuid, invite_token text, receipt_id uuid, receipt_secret text,
  reference text, automatic boolean
) returns boolean language plpgsql security definer set search_path='' as $$
declare invite public.blank_form_invites; rid uuid; ref text; received timestamptz;
  invitation_hash bytea:=public.concierge_token_hash(invite_token);
  receipt_hash bytea:=public.concierge_token_hash(receipt_secret);
begin
  if automatic is null then return false;end if;
  if automatic then
    if invitation_hash is null or receipt_id is null or public.is_admin() or public.customer_kind()='locked'
      then return false;end if;
  elsif not public.is_admin() then return false;
  end if;
  select * into invite from public.blank_form_invites b where b.id=form_id for update;
  if not found then return false;end if;
  if automatic and (invite.revoked_at is not null or invite.expires_at<=now() or invite.token_hash<>invitation_hash)
    then return false;end if;

  if invite.kind='blank_seeker' then
    select r.id,r.reference,r.created_at into rid,ref,received
      from public.concierge_requirements r join public.concierge_contacts c on c.id=r.contact_id
      where r.created_at>=invite.created_at and c.phone=invite.recipient_phone and (
        (automatic and r.id=receipt_id and receipt_hash is not null and r.guest_secret_hash=receipt_hash)
        or (not automatic and upper(r.reference)=upper(trim($5))));
  elsif invite.kind='blank_service' then
    select r.id,r.reference,r.created_at into rid,ref,received
      from public.concierge_service_requests r join public.concierge_contacts c on c.id=r.contact_id
      where r.created_at>=invite.created_at and c.phone=invite.recipient_phone and (
        (automatic and r.id=receipt_id and receipt_hash is not null and r.token_hash=receipt_hash)
        or (not automatic and upper(r.reference)=upper(trim($5))));
  elsif invite.kind='blank_owner' then
    select a.id,a.ref_code,a.created_at into rid,ref,received from public.seller_applications a
      where a.created_at>=invite.created_at and public.concierge_phone(a.owner_phone)=invite.recipient_phone and (
        (automatic and a.id=receipt_id and auth.uid() is not null and public.customer_kind()='seller' and a.owner_user_id=auth.uid())
        or (not automatic and upper(a.ref_code)=upper(trim($5))));
  end if;
  if rid is null then return false;end if;
  if invite.record_id is not null then return invite.record_id=rid;end if;
  update public.blank_form_invites b set record_id=rid,reference=ref,responded_at=received,responded_by=auth.uid()
    where b.id=invite.id;
  return true;
exception when unique_violation then
  -- A receipt may belong to only one recipient invitation of this kind.
  return false;
end;
$$;
revoke execute on function public.bind_blank_form_receipt_internal(uuid,text,uuid,text,text,boolean) from public,anon,authenticated,service_role;

create function public.bind_blank_form_submission(form_id uuid,invite_token text,receipt_id uuid,receipt_secret text default null)
returns boolean language sql security definer set search_path='' as $$
  select public.bind_blank_form_receipt_internal(form_id,invite_token,receipt_id,receipt_secret,null,true)
$$;
revoke execute on function public.bind_blank_form_submission(uuid,text,uuid,text) from public;
grant execute on function public.bind_blank_form_submission(uuid,text,uuid,text) to anon,authenticated;

create or replace function public.admin_bind_blank_form_response(form_id uuid,reference text)
returns void language plpgsql security definer set search_path='' as $$
begin
  if not public.is_admin() then raise exception 'Administrator required';end if;
  if not public.bind_blank_form_receipt_internal(form_id,null,null,null,reference,false)
    then raise exception 'No matching new submission for this recipient and reference, or receipt already linked';end if;
end;
$$;
commit;
