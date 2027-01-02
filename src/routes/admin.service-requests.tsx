import { AdminContactActions } from "@/components/admin/AdminContactActions";
import { createFileRoute, Outlet, useChildMatches, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Plus, Share2, Settings2 } from "lucide-react";
import { AdminShell } from "@/components/admin/AdminShell";
import { OwnerServices } from "@/components/OwnerServices";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/ui/status-badge";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
  SheetTrigger,
} from "@/components/ui/sheet";
import { ShareForm } from "@/components/admin/AdminQuickIntake";
import { ServiceRequestForm } from "@/components/concierge/ServiceRequestForm";
import { ServiceQueueToolbar, FilterTriggerContent } from "@/components/admin/ServiceQueueToolbar";
import { AppointmentCalendar } from "@/components/admin/AppointmentCalendar";
import { AppointmentDateFilter } from "@/components/admin/AppointmentDateFilter";
import { RecordPagination } from "@/components/admin/RecordPagination";
import { useRecordPreference, useRecordPage } from "@/lib/admin-record-filters";
import { useAdminRefreshTick } from "@/lib/use-admin-refresh";
import {
  buildServiceRequestIndex,
  filterServiceRequests,
  serviceIndexDefaults,
  type ServiceIndexEntry,
  type ServiceIndexFilter,
} from "@/components/admin/service-request-index";

export const Route = createFileRoute("/admin/service-requests")({
  component: ServiceRequestsRoute,
  validateSearch: (input): { create?: boolean } =>
    input["create"] === true ? { create: true } : {},
});
function ServiceRequestsRoute() {
  const children = useChildMatches();
  return children.length ? (
    <Outlet />
  ) : (
    <AdminShell>
      <ServiceRequests />
    </AdminShell>
  );
}
function ServiceRequests() {
  const { create = false } = Route.useSearch(),
    navigate = Route.useNavigate();
  const [view, setView] = useState<"list" | "calendar">("list"),
    [sharing, setSharing] = useState(false),
    [settings, setSettings] = useState(false),
    [filterOpen, setFilterOpen] = useState(false);
  const [query, setQuery] = useRecordPreference("service-requests:query", "");
  const [savedFilters, setSavedFilters] = useRecordPreference(
    "service-requests:filters",
    JSON.stringify(serviceIndexDefaults),
  );
  let filter: ServiceIndexFilter = { ...serviceIndexDefaults, query };
  try {
    filter = { ...filter, ...JSON.parse(savedFilters), query };
  } catch {
    /* Preferences can be unavailable. */
  }
  const [draft, setDraft] = useState<ServiceIndexFilter>(serviceIndexDefaults);
  const [data, setData] = useState<ReturnType<typeof buildServiceRequestIndex>>(),
    [failed, setFailed] = useState(false);
  const tick = useAdminRefreshTick(create || sharing || settings || filterOpen);
  useEffect(() => {
    let active = true;
    void Promise.all([
      supabase.rpc("admin_concierge_service_queue"),
      supabase.rpc("owner_service_records"),
      supabase.rpc("owner_service_catalogue"),
      supabase.rpc("admin_appointment_register"),
    ]).then(
      (results) => {
        if (!active) return;
        try {
          if (results.some((r) => r.error)) throw Error();
          setData(
            buildServiceRequestIndex(
              results[0].data,
              results[1].data,
              results[2].data,
              results[3].data,
            ),
          );
          setFailed(false);
        } catch {
          setFailed(true);
        }
      },
      () => {
        if (active) setFailed(true);
      },
    );
    return () => {
      active = false;
    };
  }, [tick]);
  const entries = data?.entries ?? [],
    visible = filterServiceRequests(entries, filter),
    page = useRecordPage(visible, 30, "service-requests");
  const filterCount =
    Number(filter.status !== "all") +
    Number(filter.kind !== "all") +
    Number(filter.period !== "all") +
    Number(filter.sort !== "newest");
  const statuses = [
    ...new Set(entries.flatMap((e) => e.lines.flatMap((x) => [x.status, x.appointmentStatus]))),
  ]
    .filter(Boolean)
    .sort();
  function setCreating(open: boolean) {
    void navigate({ search: open ? { create: true } : {} });
  }
  function applyFilters(next: ServiceIndexFilter) {
    setSavedFilters(JSON.stringify({ ...next, query: "" }));
    page.select(1);
    setFilterOpen(false);
  }
  return (
    <div className="space-y-5 min-w-0">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight text-primary sm:text-4xl">
            Service Requests
          </h1>
          <p className="mt-2 text-muted-foreground">
            Review requests, prepare quotes and coordinate services.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => setSettings(true)}>
            <Settings2 aria-hidden="true" />
            Settings
          </Button>
          <Button variant="outline" onClick={() => setSharing(true)}>
            <Share2 aria-hidden="true" />
            Share form
          </Button>
          <Button onClick={() => setCreating(true)}>
            <Plus aria-hidden="true" />
            New request
          </Button>
        </div>
      </header>
      <ServiceQueueToolbar
        view={view}
        onView={setView}
        query={query}
        onQuery={(x) => {
          setQuery(x);
          page.select(1);
        }}
        filterCount={filterCount}
        summary={
          filter.period === "attention"
            ? "Action required"
            : filter.period === "all"
              ? "All requests"
              : filter.period === "custom"
                ? "Custom appointment dates"
                : filter.period.charAt(0).toUpperCase() + filter.period.slice(1) + " appointments"
        }
        filters={
          <Sheet
            open={filterOpen}
            onOpenChange={(open) => {
              if (open) setDraft(filter);
              setFilterOpen(open);
            }}
          >
            <SheetTrigger asChild>
              <Button variant="outline">
                <FilterTriggerContent count={filterCount} />
              </Button>
            </SheetTrigger>
            <SheetContent side="right" className="w-full overflow-y-auto sm:max-w-md">
              <SheetHeader>
                <SheetTitle>Filter service requests</SheetTitle>
                <SheetDescription>
                  Find requests by status, type and appointment timing.
                </SheetDescription>
              </SheetHeader>
              <form
                className="mt-5 space-y-4"
                onSubmit={(e) => {
                  e.preventDefault();
                  applyFilters(draft);
                }}
              >
                <label className="block space-y-1 text-sm">
                  Status
                  <select
                    className="block h-11 w-full rounded-md border bg-background px-3"
                    value={draft.status}
                    onChange={(e) => setDraft({ ...draft, status: e.target.value })}
                  >
                    <option value="all">All statuses</option>
                    {[...new Set([...statuses, draft.status].filter((x) => x !== "all"))].map(
                      (s) => (
                        <option key={s} value={s}>
                          {s.replaceAll("_", " ")}
                        </option>
                      ),
                    )}
                  </select>
                </label>
                <label className="block space-y-1 text-sm">
                  Request type
                  <select
                    className="block h-11 w-full rounded-md border bg-background px-3"
                    value={draft.kind}
                    onChange={(e) => setDraft({ ...draft, kind: e.target.value })}
                  >
                    <option value="all">All types</option>
                    <option value="current">Shared service requests</option>
                    <option value="earlier">Earlier requests</option>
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
                    onChange={(e) => setDraft({ ...draft, sort: e.target.value })}
                  >
                    <option value="newest">Newest requests</option>
                    <option value="updated">Recently updated</option>
                    <option value="schedule">Appointment time</option>
                  </select>
                </label>
                <div className="flex flex-wrap gap-2">
                  <Button type="submit">Apply filters</Button>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setDraft(serviceIndexDefaults)}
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
        <p role="alert" className="text-sm text-destructive">
          Could not refresh service requests.{" "}
          {data ? "Showing the last loaded records." : "Refresh to try again."}
        </p>
      )}
      {view === "calendar" ? (
        <AppointmentCalendar
          kind="assistance"
          serviceParents={data?.parentByAppointment ?? {}}
          refreshTick={tick}
        />
      ) : !data && !failed ? (
        <p role="status">Loading service requests.</p>
      ) : (
        data && (
          <>
            <p className="text-sm text-muted-foreground">
              {visible.length} {visible.length === 1 ? "request" : "requests"}
            </p>
            {!visible.length ? (
              <div className="rounded-xl border border-dashed p-8 text-center">
                <p className="font-medium text-primary">
                  {entries.length ? "No requests match these filters" : "No service requests yet"}
                </p>
                <p className="mt-1 text-sm text-muted-foreground">
                  {entries.length
                    ? "Clear filters or try a different search."
                    : "New service enquiries will appear here."}
                </p>
                {entries.length > 0 && (
                  <Button
                    className="mt-3"
                    variant="outline"
                    onClick={() => {
                      setQuery("");
                      applyFilters(serviceIndexDefaults);
                    }}
                  >
                    Clear filters
                  </Button>
                )}
              </div>
            ) : (
              <ul className="grid gap-3 lg:grid-cols-2">
                {page.items.map((entry) => (
                  <li key={entry.kind + entry.id}>
                    <RequestCard entry={entry} />
                  </li>
                ))}
              </ul>
            )}
            <RecordPagination page={page.page} pages={page.pages} select={page.select} />
          </>
        )
      )}
      <Sheet open={create} onOpenChange={setCreating}>
        <SheetContent side="right" className="w-full overflow-y-auto sm:max-w-xl">
          <SheetHeader>
            <SheetTitle>New service request</SheetTitle>
            <SheetDescription>
              Record the customer's details and requested services.
            </SheetDescription>
          </SheetHeader>
          <div className="mt-5">
            <ServiceRequestForm
              staff
              onSaved={(id) =>
                void navigate({
                  to: "/admin/service-requests/$requestId",
                  params: { requestId: id },
                })
              }
            />
          </div>
        </SheetContent>
      </Sheet>
      <Sheet open={sharing} onOpenChange={setSharing}>
        <SheetContent side="right" className="w-full overflow-y-auto sm:max-w-md">
          <SheetHeader>
            <SheetTitle>Share service request form</SheetTitle>
            <SheetDescription>
              Prepare a tracked form for a customer to complete themselves.
            </SheetDescription>
          </SheetHeader>
          <div className="mt-5">
            <ShareForm path="/request-service" embedded />
          </div>
        </SheetContent>
      </Sheet>
      <Sheet open={settings} onOpenChange={setSettings}>
        <SheetContent side="right" className="w-full overflow-y-auto sm:max-w-xl">
          <SheetHeader>
            <SheetTitle>Service settings</SheetTitle>
            <SheetDescription>
              Manage catalogue availability, indicative prices and Owner agreement configuration.
            </SheetDescription>
          </SheetHeader>
          <OwnerServices admin />
        </SheetContent>
      </Sheet>
    </div>
  );
}
function RequestCard({ entry }: { entry: ServiceIndexEntry }) {
  return (
    <article className="h-full rounded-xl border bg-card p-4 space-y-3">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-xs font-medium text-muted-foreground break-words">
            {entry.reference}
            {entry.kind === "current" && entry.source ? " · " + entry.source : ""}
          </p>
          <h2 className="font-semibold text-primary break-words">{entry.title}</h2>
          <p className="text-sm text-muted-foreground break-words">
            {[entry.kind === "earlier" ? entry.contact : "", entry.location]
              .filter(Boolean)
              .join(" · ")}
          </p>
        </div>
        {entry.kind === "earlier" ? (
          <span className="shrink-0 rounded-md bg-secondary px-2 py-1 text-xs">
            Earlier request
          </span>
        ) : (
          <span className="shrink-0 rounded-md bg-secondary px-2 py-1 text-xs">
            {entry.lines.length} {entry.lines.length === 1 ? "service" : "services"}
          </span>
        )}
      </div>
      {entry.lines.length > 0 && (
        <ul className="divide-y rounded-lg border bg-background px-3">
          {entry.lines.map((line) => (
            <li
              key={line.id}
              className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm"
            >
              <span className="min-w-0 flex-1 break-words">
                {line.title}
                {line.start && (
                  <span className="block text-xs text-muted-foreground">
                    {new Date(line.start).toLocaleString("en-IN", {
                      timeZone: "Asia/Kolkata",
                      dateStyle: "medium",
                      timeStyle: "short",
                    })}{" "}
                    IST
                  </span>
                )}
              </span>
              <StatusBadge
                status={
                  line.appointmentStatus === "scheduled" ||
                  line.appointmentStatus === "completed" ||
                  line.appointmentStatus === "cancelled"
                    ? line.appointmentStatus
                    : line.status
                }
              />
            </li>
          ))}
        </ul>
      )}
      <div className="flex flex-wrap items-center justify-between gap-2">
        {entry.phone && (
          <AdminContactActions
            phone={entry.phone}
            path="/request-service"
            message={
              "Hello! Nimra Properties has received your service request (" +
              entry.reference +
              "). We will review it and share your quotation shortly."
            }
          />
        )}
        <Button asChild size="sm" className="ml-auto">
          {entry.kind === "current" ? (
            <Link to="/admin/service-requests/$requestId" params={{ requestId: entry.id }}>
              Open request
            </Link>
          ) : (
            <Link
              to="/admin/service-appointments/$appointmentId"
              params={{ appointmentId: entry.id }}
            >
              Open request
            </Link>
          )}
        </Button>
      </div>
    </article>
  );
}
