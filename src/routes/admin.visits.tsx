import { useRecordPage } from "@/lib/admin-record-filters";
import { RecordPagination } from "@/components/admin/RecordPagination";
import { createFileRoute, Link, Outlet, useChildMatches } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { AdminShell } from "@/components/admin/AdminShell";
import { supabase } from "@/integrations/supabase/client";
import { VisitOperatingPolicy } from "@/components/admin/VisitOperatingPolicy";
import { VisitCheckoutSettings } from "@/components/admin/VisitCheckoutSettings";
import { AppointmentCalendar } from "@/components/admin/AppointmentCalendar";
import { inAppointmentPeriod } from "@/lib/appointment-dates";
import { AppointmentDateFilter } from "@/components/admin/AppointmentDateFilter";
import { Input } from "@/components/ui/input";
import { StatusBadge } from "@/components/ui/status-badge";
type Appointment = {
  id: string;
  kind: string;
  status: string;
  title: string;
  start: string | null;
  reference: string | null;
  created_at: string;
  updated_at: string;
  owner: string | null;
  locality: string | null;
  buyer: string | null;
  stops: number | null;
  payment: string | null;
  service_status: string | null;
  buyerConfirmed: string | null;
  sellerConfirmed: string | null;
};
export const Route = createFileRoute("/admin/visits")({
  component: VisitsRoute,
  validateSearch: (input): { period?: string; from?: string; to?: string } => ({
    period:
      typeof input["period"] === "string" &&
      ["today", "tomorrow", "upcoming", "past", "all", "custom"].includes(input["period"])
        ? input["period"]
        : "today",
    from:
      typeof input["from"] === "string" && /^\d{4}-\d{2}-\d{2}$/.test(input["from"])
        ? input["from"]
        : "",
    to:
      typeof input["to"] === "string" && /^\d{4}-\d{2}-\d{2}$/.test(input["to"]) ? input["to"] : "",
  }),
});
function VisitsRoute() {
  const children = useChildMatches();
  return children.length ? <Outlet /> : <Visits />;
}

function Visits() {
  const { period = "today", from = "", to = "" } = Route.useSearch();
  const navigate = Route.useNavigate();
  const [rows, set] = useState<Appointment[]>([]),
    [view, show] = useState("list"),
    [query, setQuery] = useState(""),
    [sort, setSort] = useState("schedule"),
    [status, filter] = useState("all"),
    [type, setType] = useState("all"),
    [payment, setPayment] = useState("all"),
    [loading, setLoading] = useState(true),
    [failed, setFailed] = useState(false);
  useEffect(() => {
    void supabase.rpc("admin_appointment_register").then(({ data, error }) => {
      setLoading(false);
      setFailed(!!error);
      if (!error) set(((data as Appointment[]) ?? []).filter((r) => r.kind === "visit"));
    });
  }, []);
  const selected = rows
    .filter(
      (row) =>
        inAppointmentPeriod(row.start, period, from, to) &&
        [row.title, row.reference, row.owner, row.buyer, row.locality].some((value) =>
          (value ?? "").toLowerCase().includes(query.trim().toLowerCase()),
        ),
    )
    .sort((left, right) => {
      if (sort === "updated") return Date.parse(right.updated_at) - Date.parse(left.updated_at);
      if (sort === "schedule") return (left.start ?? "9999").localeCompare(right.start ?? "9999");
      return Date.parse(right.created_at) - Date.parse(left.created_at);
    });
  const visible = selected.filter(
    (r) =>
      (status === "all" || r.status === status) &&
      (type === "all" || (r.stops ?? 1) > 1 === (type === "tour")) &&
      (payment === "all" || r.payment === payment),
  );
  const page = useRecordPage(visible);
  return (
    <AdminShell>
      <h1 className="text-3xl font-semibold text-primary">Site Visits</h1>
      <p className="mt-2 text-muted-foreground">
        Review requests, confirmations and scheduled visits.
      </p>
      <Link
        to="/admin/availability"
        className="mt-3 inline-block text-sm font-medium text-primary underline"
      >
        Manage admin availability
      </Link>
      <div className="mt-5 flex flex-wrap gap-3">
        <VisitCheckoutSettings />
        <VisitOperatingPolicy />
        <button
          className={`rounded-md border px-4 py-2 ${view === "list" ? "bg-primary text-primary-foreground" : ""}`}
          aria-pressed={view === "list"}
          onClick={() => show("list")}
        >
          List
        </button>
        <button
          className={`rounded-md border px-4 py-2 ${view === "calendar" ? "bg-primary text-primary-foreground" : ""}`}
          aria-pressed={view === "calendar"}
          onClick={() => show("calendar")}
        >
          Calendar
        </button>
        <select
          aria-label="Visit status"
          className="h-10 rounded-md border bg-background px-3 pr-10"
          value={status}
          onChange={(e) => filter(e.target.value)}
        >
          <option value="all">All statuses</option>
          {[
            "requested",
            "proposed",
            "awaiting_confirmation",
            "scheduled",
            "reschedule_requested",
            "completed",
            "cancelled",
            "no_show",
          ].map((s) => (
            <option key={s} value={s}>
              {s.replaceAll("_", " ")}
            </option>
          ))}
        </select>
        {view === "list" && (
          <>
            <select
              aria-label="Visit type"
              className="h-10 rounded border bg-background px-3 pr-9"
              value={type}
              onChange={(event) => setType(event.target.value)}
            >
              <option value="all">All visit types</option>
              <option value="individual">Individual visit</option>
              <option value="tour">Property Tour</option>
            </select>
            <select
              aria-label="Payment status"
              className="h-10 rounded border bg-background px-3 pr-9"
              value={payment}
              onChange={(event) => setPayment(event.target.value)}
            >
              <option value="all">All payment statuses</option>
              {[
                "awaiting_payment",
                "pending_verification",
                "verified",
                "late_review",
                "expired",
                "rejected",
              ].map((value) => (
                <option key={value} value={value}>
                  {value.replaceAll("_", " ")}
                </option>
              ))}
            </select>
            <AppointmentDateFilter
              value={period}
              from={from}
              to={to}
              onValue={(value) =>
                void navigate({ search: (previous) => ({ ...previous, period: value }) })
              }
              onFrom={(value) =>
                void navigate({ search: (previous) => ({ ...previous, from: value }) })
              }
              onTo={(value) =>
                void navigate({ search: (previous) => ({ ...previous, to: value }) })
              }
            />
            <Input
              className="w-full sm:max-w-xs"
              aria-label="Search appointments"
              placeholder="Search reference, locality or participant"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
            <select
              aria-label="Sort appointments"
              className="h-10 rounded-md border bg-background px-3 pr-9"
              value={sort}
              onChange={(event) => setSort(event.target.value)}
            >
              <option value="created">Newest requests</option>
              <option value="updated">Recently updated</option>
              <option value="schedule">Appointment time</option>
            </select>
          </>
        )}
      </div>
      {failed && (
        <p role="alert" className="mt-4 text-destructive">
          Could not load site visits. Refresh to try again.
        </p>
      )}
      {loading && <p className="mt-4 text-sm text-muted-foreground">Loading site visits…</p>}
      <p className="mt-3 text-sm text-muted-foreground">{visible.length} site visits</p>
      {view === "calendar" ? (
        <AppointmentCalendar kind="visit" />
      ) : (
        <div className="mt-6 overflow-x-auto rounded-xl border bg-card">
          <table className="w-full min-w-[600px] text-left text-sm">
            <thead className="bg-secondary">
              <tr>
                {[
                  "Property / request",
                  "Timing (IST)",
                  "Seeker confirmation",
                  "Owner confirmation",
                  "Payment",
                  "Status",
                ].map((h) => (
                  <th className="p-3" key={h}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {page.items.map((r) => (
                <tr key={r.id} className="border-t">
                  <td className="p-3">
                    <Link
                      className="text-primary underline"
                      to="/admin/visits/$visitId"
                      params={{ visitId: r.id }}
                      search={(previous) => previous}
                    >
                      {r.reference ? r.reference + " · " : ""}
                      {r.title || "Site visit request"}
                    </Link>
                    {!!r.stops && r.stops > 1 && <p>Property Tour · {r.stops} stops</p>}
                  </td>
                  <td className="p-3">
                    <div className="text-muted-foreground">
                      Requested{" "}
                      {new Date(r.created_at).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })}
                    </div>
                    {r.start
                      ? new Date(r.start).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })
                      : "Awaiting proposal"}
                  </td>
                  <td className="p-3">{r.buyerConfirmed || "Pending"}</td>
                  <td className="p-3">{r.sellerConfirmed || "Pending"}</td>
                  <td className="p-3">{r.payment ? <StatusBadge status={r.payment} /> : "—"}</td>
                  <td className="p-3">
                    <StatusBadge status={r.status} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!visible.length && !loading && <p className="p-6">No visits match this filter.</p>}
        </div>
      )}
      {view === "list" && (
        <RecordPagination page={page.page} pages={page.pages} select={page.select} />
      )}
    </AdminShell>
  );
}
