import { AdminContactActions } from "@/components/admin/AdminContactActions";
import { createFileRoute, Link, Outlet, useChildMatches } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { AdminShell } from "@/components/admin/AdminShell";
import { RequirementForm } from "@/components/concierge/RequirementForm";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { supabase } from "@/integrations/supabase/client";
import { conciergeStatuses, requirementSummary } from "@/lib/concierge";
import type { z } from "zod";

export const Route = createFileRoute("/admin/requirements")({
  component: RequirementsRoute,
  validateSearch: (input): { create?: boolean } =>
    input["create"] === true ? { create: true } : {},
});

function RequirementsRoute() {
  const children = useChildMatches();
  return children.length ? <Outlet /> : <Requirements />;
}

function Requirements() {
  return (
    <AdminShell>
      <RequirementQueue />
    </AdminShell>
  );
}

function RequirementQueue() {
  const navigate = Route.useNavigate();
  const { create = false } = Route.useSearch();
  const [adding, setAdding] = useState(create);
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("");
  const [items, setItems] = useState<z.infer<typeof requirementSummary>[]>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let mounted = true;
    void supabase.rpc("admin_concierge_queue").then(
      ({ data, error }) => {
        if (!mounted) return;
        const result = requirementSummary.array().safeParse(data);
        setFailed(!!error || !result.success);
        if (result.success) setItems(result.data);
      },
      () => {
        if (mounted) setFailed(true);
      },
    );
    return () => {
      mounted = false;
    };
  }, []);
  const eligible = items?.filter(
    (item) =>
      (!status || item.status === status) &&
      [item.reference, item.full_name, item.phone, item.source].some((value) =>
        value.toLowerCase().includes(query.trim().toLowerCase()),
      ),
  );
  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-3xl font-semibold text-primary">Seeker requirements</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Review incoming requests and prepare collections.
          </p>
        </div>
        <Button onClick={() => setAdding(!adding)} variant={adding ? "outline" : "default"}>
          {adding ? "Close form" : "New Seeker requirement"}
        </Button>
      </header>
      <div className="flex flex-wrap gap-3 text-sm">
        {["matching", "awaiting_selection", "follow_up"].map((key) => (
          <button
            type="button"
            key={key}
            aria-pressed={status === key}
            onClick={() => setStatus(status === key ? "" : key)}
            className="min-h-10 rounded-lg border px-3 text-primary aria-pressed:bg-secondary"
          >
            {conciergeStatuses[key]}{" "}
            {items ? items.filter((item) => item.status === key).length : "—"}
          </button>
        ))}
      </div>
      {adding && (
        <section className="rounded-xl border bg-card p-5">
          <RequirementForm
            staff
            onSubmitted={({ id }) => {
              void navigate({
                to: "/admin/requirements/$requirementId",
                params: { requirementId: id },
              });
            }}
          />
        </section>
      )}
      <div className="flex flex-wrap gap-3">
        <Input
          aria-label="Search recent requirements"
          placeholder="Search by reference, name, number or source"
          className="w-full sm:max-w-sm"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        <select
          aria-label="Filter by status"
          value={status}
          onChange={(event) => setStatus(event.target.value)}
          className="rounded-md border bg-background px-3"
        >
          <option value="">All statuses</option>
          {Object.entries(conciergeStatuses).map(([key, label]) => (
            <option key={key} value={key}>
              {label}
            </option>
          ))}
        </select>
      </div>
      {failed ? (
        <p role="alert">Requirements could not load. Refresh to try again.</p>
      ) : !eligible ? (
        <p role="status">Loading requirements…</p>
      ) : eligible.length === 0 ? (
        <p>No recent requirements match this filter.</p>
      ) : (
        <ul className="divide-y rounded-xl border bg-card">
          {eligible.map((item) => (
            <li className="grid gap-1 p-4 sm:grid-cols-3 sm:gap-3" key={item.id}>
              <Link
                to="/admin/requirements/$requirementId"
                params={{ requirementId: item.id }}
                className="font-semibold text-primary underline"
              >
                {item.reference} · {item.full_name}
              </Link>
              <span className="text-sm">
                {conciergeStatuses[item.status]} · <span className="capitalize">{item.source}</span>
              </span>
              <time className="text-sm text-muted-foreground" dateTime={item.created_at}>
                {new Date(item.created_at).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })}{" "}
                IST
              </time>
              <AdminContactActions
                phone={item.phone}
                path="/property-help"
                message={`Hello! Nimra Properties received your property requirement (${item.reference}). We will shortlist suitable properties and share an update shortly.`}
              />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
