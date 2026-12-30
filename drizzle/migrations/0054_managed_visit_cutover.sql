begin;

-- Apply only after the new production frontend can book both visits and tours.
-- The managed RPC continues to create requests for authorized callers.
revoke insert on public.site_visits from anon, authenticated;

commit;
