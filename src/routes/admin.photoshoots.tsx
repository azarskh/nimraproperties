import { useRecordPreference } from "@/lib/admin-record-filters";
import { PhotoshootCard } from "@/components/admin/QueueCards";
import { useRecordPage } from "@/lib/admin-record-filters";
import { RecordPagination } from "@/components/admin/RecordPagination";
import { createFileRoute, Link, Outlet, useChildMatches } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { AdminShell } from "@/components/admin/AdminShell";
import { supabase } from "@/integrations/supabase/client";
import { AppointmentCalendar } from "@/components/admin/AppointmentCalendar";
import { inAppointmentPeriod } from "@/lib/appointment-dates";
import { AppointmentDateFilter } from "@/components/admin/AppointmentDateFilter";
import { Settings2 } from "lucide-react";
import { ServiceQueueToolbar, FilterTriggerContent } from "@/components/admin/ServiceQueueToolbar";
import { useAdminRefreshTick } from "@/lib/use-admin-refresh";

import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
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
  service_status: string | null;
  payment: string | null;
};
export const Route = createFileRoute("/admin/photoshoots")({
  component: PhotoshootsRoute,
  validateSearch: (input): { period?: string; from?: string; to?: string; create?: boolean } => ({
    ...(input["create"] === true ? { create: true } : {}),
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
function PhotoshootsRoute() {
  const children = useChildMatches();
  return children.length ? <Outlet /> : <Photoshoots />;
}

function Photoshoots() {
  const { period = "attention", from = "", to = "" } = Route.useSearch();
  const navigate = Route.useNavigate();
  const [rows, set] = useState<Appointment[]>([]),
    [view, show] = useState<"list" | "calendar">("list"),
    [query, setQuery] = useRecordPreference("photoshoots:query", ""),
    [sort, setSort] = useRecordPreference("photoshoots:sort", "schedule"),
    [status, setStatus] = useRecordPreference("photoshoots:status", "all"),
    [payment, setPayment] = useRecordPreference("photoshoots:payment", "all"),
    [filterOpen, setFilterOpen] = useState(false),
    [draft, setDraft] = useState({
      status: "all",
      payment: "all",
      sort: "schedule",
      period: "attention",
      from: "",
      to: "",
    }),
    [loading, setLoading] = useState(true),
    [failed, setFailed] = useState(false);
  const tick = useAdminRefreshTick(filterOpen);
  useEffect(() => {
    let active = true;
    void supabase.rpc("admin_appointment_register").then(
      ({ data, error }) => {
        if (!active) return;
        setLoading(false);
        setFailed(!!error);
        if (!error) set(((data as Appointment[]) ?? []).filter((r) => r.kind === "shoot"));
      },
      () => {
        if (active) {
          setLoading(false);
          setFailed(true);
        }
      },
    );
    return () => {
      active = false;
    };
  }, [tick]);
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
    (row) =>
      (status === "all" || row.status === status) &&
      (payment === "all" ||
        (payment === "unpaid" ? row.payment === "unpaid" : row.payment === "paid")),
  );
  const page = useRecordPage(visible, 30, "photoshoots");
  return (
    <AdminShell>
      <div className="space-y-5 min-w-0">
        <header className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h1 className="text-3xl font-semibold tracking-tight text-primary sm:text-4xl">
              Professional Photoshoots
            </h1>
            <p className="mt-2 text-muted-foreground">
              Review photography appointments and verify offline payments.
            </p>
          </div>
          <Button asChild variant="outline">
            <Link to="/admin/availability">
              <Settings2 aria-hidden="true" />
              Availability settings
            </Link>
          </Button>
        </header>
        <ServiceQueueToolbar
          view={view}
          onView={show}
          query={query}
          onQuery={(x) => {
            setQuery(x);
            page.select(1);
          }}
          filterCount={
            Number(status !== "all") +
            Number(payment !== "all") +
            Number(period !== "attention") +
            Number(sort !== "schedule")
          }
          summary={
            period === "attention"
              ? "Action required"
              : period === "all"
                ? "All requests"
                : period === "custom"
                  ? "Custom appointment dates"
                  : period.charAt(0).toUpperCase() + period.slice(1) + " appointments"
          }
          filters={
            <Sheet
              open={filterOpen}
              onOpenChange={(open) => {
                if (open) setDraft({ status, payment, period, from, to, sort });
                setFilterOpen(open);
              }}
            >
              <SheetTrigger asChild>
                <Button variant="outline">
                  <FilterTriggerContent
                    count={
                      Number(status !== "all") +
                      Number(payment !== "all") +
                      Number(period !== "attention") +
                      Number(sort !== "schedule")
                    }
                  />
                </Button>
              </SheetTrigger>
              <SheetContent side="right" className="w-full overflow-y-auto sm:max-w-md">
                <SheetHeader>
                  <SheetTitle>Filter photoshoots</SheetTitle>
                  <SheetDescription>
                    Find appointments by timing, request status and payment status.
                  </SheetDescription>
                </SheetHeader>
                <form
                  className="mt-5 space-y-4"
                  onSubmit={(event) => {
                    event.preventDefault();
                    setStatus(draft.status);
                    setPayment(draft.payment);
                    setSort(draft.sort);
                    page.select(1);
                    void navigate({
                      search: (previous) => ({
                        ...previous,
                        period: draft.period,
                        from: draft.from,
                        to: draft.to,
                      }),
                    });
                    setFilterOpen(false);
                  }}
                >
                  <label className="block space-y-1 text-sm">
                    Request status
                    <select
                      className="block h-11 w-full rounded-md border bg-background px-3"
                      value={draft.status}
                      onChange={(event) => setDraft({ ...draft, status: event.target.value })}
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
                      ].map((value) => (
                        <option key={value} value={value}>
                          {value.replaceAll("_", " ")}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="block space-y-1 text-sm">
                    Payment status
                    <select
                      className="block h-11 w-full rounded-md border bg-background px-3"
                      value={draft.payment}
                      onChange={(event) => setDraft({ ...draft, payment: event.target.value })}
                    >
                      <option value="all">All payments</option>
                      <option value="unpaid">Unpaid</option>
                      <option value="paid">Paid</option>
                    </select>
                  </label>
                  <div className="space-y-1 text-sm">
                    <p>Appointment timing</p>
                    <AppointmentDateFilter
                      attention
                      value={draft.period}
                      from={draft.from}
                      to={draft.to}
                      onValue={(period) => setDraft({ ...draft, period })}
                      onFrom={(from) => setDraft({ ...draft, from })}
                      onTo={(to) => setDraft({ ...draft, to })}
                    />
                  </div>
                  <label className="block space-y-1 text-sm">
                    Sort by
                    <select
                      className="block h-11 w-full rounded-md border bg-background px-3"
                      value={draft.sort}
                      onChange={(event) => setDraft({ ...draft, sort: event.target.value })}
                    >
                      <option value="created">Newest requests</option>
                      <option value="updated">Recently updated</option>
                      <option value="schedule">Appointment time</option>
                    </select>
                  </label>
                  <div className="flex flex-wrap gap-2">
                    <Button type="submit">Apply filters</Button>
                    <Button
                      variant="outline"
                      type="button"
                      onClick={() =>
                        setDraft({
                          status: "all",
                          payment: "all",
                          sort: "schedule",
                          period: "attention",
                          from: "",
                          to: "",
                        })
                      }
                    >
                      Reset
                    </Button>
                  </div>
                </form>
              </SheetContent>
            </Sheet>
          }
        />
        {failed && (
          <p role="alert" className="mt-4 text-destructive">
            Could not refresh photoshoot requests. Refresh to try again.
          </p>
        )}
        {loading && <p className="mt-4 text-sm text-muted-foreground">Loading service requests…</p>}
        {view === "list" && !loading && (
          <p className="text-sm text-muted-foreground">
            {visible.length} {visible.length === 1 ? "request" : "requests"}
          </p>
        )}
        {view === "calendar" ? (
          <AppointmentCalendar kind="shoot" refreshTick={tick} />
        ) : (
          <div className="grid gap-3 lg:grid-cols-2">
            {page.items.map((r) => (
              <PhotoshootCard key={r.id} item={r} />
            ))}
            {!visible.length && !loading && !failed && (
              <div className="col-span-full rounded-xl border border-dashed p-8 text-center">
                <p className="font-medium text-primary">
                  {rows.length
                    ? "No photoshoots match these filters"
                    : "No photoshoot requests yet"}
                </p>
                <p className="mt-1 text-sm text-muted-foreground">
                  {rows.length
                    ? "Try a different date range or remove filters."
                    : "New photography appointments will appear here."}
                </p>
                {rows.length > 0 && (
                  <Button
                    className="mt-3"
                    variant="outline"
                    onClick={() => {
                      setQuery("");
                      setStatus("all");
                      setPayment("all");
                      setSort("schedule");
                      page.select(1);
                      void navigate({
                        search: (previous) => ({ ...previous, period: "all", from: "", to: "" }),
                      });
                    }}
                  >
                    Clear filters
                  </Button>
                )}
              </div>
            )}
          </div>
        )}
        {view === "list" && (
          <RecordPagination page={page.page} pages={page.pages} select={page.select} />
        )}
      </div>
    </AdminShell>
  );
}
