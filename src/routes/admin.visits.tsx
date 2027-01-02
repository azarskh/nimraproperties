import { createFileRoute, Link, Outlet, useChildMatches } from "@tanstack/react-router";
import { AdminShell } from "@/components/admin/AdminShell";
import { Button } from "@/components/ui/button";
import { VisitSettings } from "@/components/admin/VisitSettings";
import { VisitOperationsWorkspace } from "@/components/admin/VisitOperations";

type Tab = "outcomes" | "schedule" | "calendar";
export const Route = createFileRoute("/admin/visits")({
  component: VisitsRoute,
  validateSearch: (
    input,
  ): {
    tab?: Tab;
    period?: string;
    from?: string;
    to?: string;
    query?: string;
    sort?: string;
    status?: string;
    type?: string;
    payment?: string;
  } => ({
    tab: input["tab"] === "schedule" || input["tab"] === "calendar" ? input["tab"] : "outcomes",
    ...(typeof input["query"] === "string" && { query: input["query"].slice(0, 150) }),
    ...(typeof input["sort"] === "string" &&
      ["created", "updated", "schedule"].includes(input["sort"]) && { sort: input["sort"] }),
    ...(typeof input["status"] === "string" &&
      /^[a-z_]{1,32}$/.test(input["status"]) && { status: input["status"] }),
    ...(typeof input["type"] === "string" &&
      ["all", "individual", "tour"].includes(input["type"]) && { type: input["type"] }),
    ...(typeof input["payment"] === "string" &&
      /^[a-z_]{1,32}$/.test(input["payment"]) && { payment: input["payment"] }),
    ...(typeof input["period"] === "string" &&
      ["attention", "today", "tomorrow", "upcoming", "past", "all", "custom"].includes(
        input["period"],
      ) && { period: input["period"] }),
    ...(typeof input["from"] === "string" &&
      /^\d{4}-\d{2}-\d{2}$/.test(input["from"]) && { from: input["from"] }),
    ...(typeof input["to"] === "string" &&
      /^\d{4}-\d{2}-\d{2}$/.test(input["to"]) && { to: input["to"] }),
  }),
});
function VisitsRoute() {
  const children = useChildMatches();
  return children.length ? <Outlet /> : <Visits />;
}
function Visits() {
  const filters = Route.useSearch();
  const { tab = "outcomes" } = filters;
  const navigate = Route.useNavigate();
  return (
    <AdminShell>
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight text-primary sm:text-4xl">
            Site visits
          </h1>
          <p className="mt-2 text-muted-foreground">
            Manage guided visits, follow-ups and seeker responses.
          </p>
        </div>
        <VisitSettings />
      </header>
      <nav
        aria-label="Site visit views"
        className="mt-6 flex flex-wrap items-center gap-2 border-b pb-3"
      >
        {(
          [
            ["outcomes", "Follow-ups & outcomes"],
            ["schedule", "Visit schedule"],
            ["calendar", "Calendar"],
          ] as const
        ).map(([value, label]) => (
          <Button asChild key={value} variant={tab === value ? "default" : "outline"}>
            <Link
              to="/admin/visits"
              search={{ ...filters, tab: value }}
              aria-current={tab === value ? "page" : undefined}
            >
              {label}
            </Link>
          </Button>
        ))}
      </nav>
      <VisitOperationsWorkspace
        mode={tab}
        query={filters.query ?? ""}
        period={
          filters.period === "today" || filters.period === "upcoming" ? filters.period : "all"
        }
        status={filters.status ?? "all"}
        onFilter={(update) => void navigate({ replace: true, search: { ...filters, ...update } })}
      />
    </AdminShell>
  );
}
