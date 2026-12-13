-- Sellers may edit an application only after an administrator requests changes.
-- Resubmission returns it to the pending review queue.
drop policy if exists "seller applications own edit" on public.seller_applications;
create policy "seller applications own edit" on public.seller_applications for update to authenticated
  using (owner_user_id = auth.uid() and status = 'changes_requested' and property_id is null)
  with check (owner_user_id = auth.uid() and status = 'pending_review' and property_id is null);
