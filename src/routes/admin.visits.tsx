import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { SlidersHorizontal } from "lucide-react";
import { RecordTable } from "@/components/ui/record-table";
import { useRecordPage } from "@/lib/admin-record-filters";
import { RecordPagination } from "@/components/admin/RecordPagination";
import { createFileRoute, Link, Outlet, useChildMatches } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { AdminShell } from "@/components/admin/AdminShell";
import { supabase } from "@/integrations/supabase/client";
import { VisitSettings } from "@/components/admin/VisitSettings";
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
  free_guided_visit?: boolean;
  service_status: string | null;
  buyerConfirmed: string | null;
  sellerConfirmed: string | null;
};
export const Route = createFileRoute("/admin/visits")({
  component: VisitsRoute,
  validateSearch: (
    input,
  ): {
    period?: string;
    from?: string;
    to?: string;
    query?: string;
    sort?: string;
    status?: string;
    type?: string;
    payment?: string;
  } => ({
    ...(typeof input["query"] === "string" && { query: input["query"].slice(0, 150) }),
    ...(typeof input["sort"] === "string" &&
      ["created", "updated", "schedule"].includes(input["sort"]) && { sort: input["sort"] }),
    ...(typeof input["status"] === "string" &&
      /^[a-z_]{1,32}$/.test(input["status"]) && { status: input["status"] }),
    ...(typeof input["type"] === "string" &&
      ["all", "individual", "tour"].includes(input["type"]) && { type: input["type"] }),
    ...(typeof input["payment"] === "string" &&
      /^[a-z_]{1,32}$/.test(input["payment"]) && { payment: input["payment"] }),
    period:
      typeof input["period"] === "string" &&
      ["attention", "today", "tomorrow", "upcoming", "past", "all", "custom"].includes(
        input["period"],
      )
        ? input["period"]
        : "attention",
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
  const {
    period = "attention",
    from = "",
    to = "",
    query = "",
    sort = "schedule",
    status = "all",
    type = "all",
    payment = "all",
  } = Route.useSearch();
  const navigate = Route.useNavigate();
  const [rows, set] = useState<Appointment[]>([]),
    [view, show] = useState("list"),
    [filterOpen, setFilterOpen] = useState(false),
    [draft, setDraft] = useState({ status: "all", type: "all", payment: "all" }),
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
        (period === "attention"
          ? !["scheduled", "completed", "cancelled", "no_show"].includes(row.status)
          : inAppointmentPeriod(row.start, period, from, to)) &&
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
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight text-primary sm:text-4xl">
            Site Visits
          </h1>
          <p className="mt-2 text-muted-foreground">
            Arrange access and confirm free guided visits and tours.
          </p>
        </div>
        <VisitSettings />
      </div>
      <div className="mt-6 flex flex-wrap items-center gap-2 rounded-xl border bg-card p-3">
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
        {view === "list" && (
          <>
            <Input
              className="w-full sm:max-w-xs"
              aria-label="Search appointments"
              placeholder="Search reference, locality or participant"
              value={query}
              onChange={(event) => {
                const value = event.target.value;
                void navigate({
                  replace: true,
                  search: (previous) => ({ ...previous, query: value }),
                });
              }}
            />

            <Sheet
              open={filterOpen}
              onOpenChange={(open) => {
                if (open) setDraft({ status, type, payment });
                setFilterOpen(open);
              }}
            >
              <SheetTrigger asChild>
                <Button variant="outline" className="shrink-0">
                  <SlidersHorizontal aria-hidden="true" /> Filters{" "}
                  {[status, type, payment].filter((value) => value !== "all").length || ""}
                </Button>
              </SheetTrigger>
              <SheetContent side="right" className="overflow-y-auto">
                <SheetHeader>
                  <SheetTitle>Filter site visits</SheetTitle>
                  <SheetDescription>
                    Find requests by status or visit type. Payments apply only to older bookings.
                  </SheetDescription>
                </SheetHeader>
                <form
                  className="mt-5 grid gap-3"
                  onSubmit={(event) => {
                    event.preventDefault();
                    void navigate({
                      replace: true,
                      search: (previous) => ({ ...previous, ...draft }),
                    });
                    setFilterOpen(false);
                  }}
                >
                  <select
                    aria-label="Visit status"
                    className="h-11 w-full rounded-md border bg-background px-3 pr-10"
                    value={draft.status}
                    onChange={(e) => setDraft({ ...draft, status: e.target.value })}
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

                  <select
                    aria-label="Visit type"
                    className="h-10 rounded border bg-background px-3 pr-9"
                    value={draft.type}
                    onChange={(event) => setDraft({ ...draft, type: event.target.value })}
                  >
                    <option value="all">All visit types</option>
                    <option value="individual">Individual visit</option>
                    <option value="tour">Property Tour</option>
                  </select>
                  {rows.some((row) => row.payment && !row.free_guided_visit) && (
                    <select
                      aria-label="Historical payment status"
                      className="h-10 rounded border bg-background px-3 pr-9"
                      value={draft.payment}
                      onChange={(event) => setDraft({ ...draft, payment: event.target.value })}
                    >
                      <option value="all">All historical payment statuses</option>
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
                  )}

                  <div className="flex flex-wrap gap-2 pt-2">
                    <Button type="submit">Apply filters</Button>
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => {
                        setDraft({ status: "all", type: "all", payment: "all" });
                      }}
                    >
                      Reset
                    </Button>
                  </div>
                </form>
              </SheetContent>
            </Sheet>

            <AppointmentDateFilter
              attention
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
            <select
              aria-label="Sort appointments"
              className="h-10 rounded-md border bg-background px-3 pr-9"
              value={sort}
              onChange={(event) => {
                const value = event.target.value;
                void navigate({
                  replace: true,
                  search: (previous) => ({ ...previous, sort: value }),
                });
              }}
            >
              <option value="created">Newest requests</option>
              <option value="updated">Recently updated</option>
              <option value="schedule">Appointment time</option>
            </select>
          </>
        )}
      </div>
      {[status, type, payment].some((value) => value !== "all") && view === "list" && (
        <div aria-label="Active visit filters" className="mt-3 flex flex-wrap gap-2 text-xs">
          {[
            ["status", status],
            ["type", type],
            ["payment", payment],
          ].map(([key, value]) =>
            value && value !== "all" ? (
              <button
                key={key}
                type="button"
                className="min-h-8 rounded-full bg-accent px-3 text-primary"
                onClick={() =>
                  void navigate({
                    replace: true,
                    search: (previous) => ({ ...previous, [key!]: "all" }),
                  })
                }
                aria-label={`Remove ${value.replaceAll("_", " ")} filter`}
              >
                {value.replaceAll("_", " ")} ×
              </button>
            ) : null,
          )}
        </div>
      )}
      {failed && (
        <p role="alert" className="mt-4 text-destructive">
          Could not load site visits. Refresh to try again.
        </p>
      )}
      {loading && <p className="mt-4 text-sm text-muted-foreground">Loading site visits…</p>}
      <p className="mt-3 text-sm text-muted-foreground">
        {visible.length} {visible.length === 1 ? "site visit" : "site visits"}
      </p>
      {view === "calendar" ? (
        <AppointmentCalendar kind="visit" />
      ) : (
        <div className="mt-6 overflow-x-auto rounded-xl border bg-card">
          <RecordTable
            labels={[
              "Visit",
              "Timing (IST)",
              "Seeker confirmation",
              "Owner confirmation",
              "Visit charge",
              "Status",
            ]}
          >
            <thead role="rowgroup" className="bg-secondary">
              <tr role="row">
                {[
                  "Property / request",
                  "Timing (IST)",
                  "Seeker confirmation",
                  "Owner confirmation",
                  "Visit charge",
                  "Status",
                ].map((h) => (
                  <th role="columnheader" className="p-3" key={h}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody role="rowgroup">
              {page.items.map((r) => (
                <tr role="row" key={r.id} className="border-t">
                  <td role="cell" className="p-3">
                    <div className="min-w-0">
                      <Link
                        className="text-primary underline"
                        to="/admin/visits/$visitId"
                        params={{ visitId: r.id }}
                        search={true}
                      >
                        {r.reference ? r.reference + " · " : ""}
                        {r.title || "Site visit request"}
                      </Link>
                      {!!r.stops && r.stops > 1 && <p>Property Tour · {r.stops} stops</p>}
                    </div>
                  </td>
                  <td role="cell" className="p-3">
                    <div className="min-w-0">
                      <div className="text-muted-foreground">
                        Requested{" "}
                        {new Date(r.created_at).toLocaleString("en-IN", {
                          timeZone: "Asia/Kolkata",
                        })}
                      </div>
                      {r.start
                        ? new Date(r.start).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })
                        : "Awaiting proposal"}
                    </div>
                  </td>
                  <td role="cell" className="p-3">
                    <div className="min-w-0">{r.buyerConfirmed || "Pending"}</div>
                  </td>
                  <td role="cell" className="p-3">
                    <div className="min-w-0">{r.sellerConfirmed || "Pending"}</div>
                  </td>
                  <td role="cell" className="p-3">
                    <div className="min-w-0">
                      {r.free_guided_visit ? (
                        <span className="font-medium text-primary">Free</span>
                      ) : r.payment ? (
                        <StatusBadge status={r.payment} />
                      ) : (
                        "—"
                      )}
                    </div>
                  </td>
                  <td role="cell" className="p-3">
                    <div className="min-w-0">
                      <StatusBadge status={r.status} />
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </RecordTable>
          {!visible.length && !loading && <p className="p-6">No visits match this filter.</p>}
        </div>
      )}
      {view === "list" && (
        <RecordPagination page={page.page} pages={page.pages} select={page.select} />
      )}
    </AdminShell>
  );
}
