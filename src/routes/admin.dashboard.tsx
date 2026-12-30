import { FinancialOperations } from "@/components/admin/FinancialOperations";
import { ListingUpdates } from "@/components/admin/ListingUpdates";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import {
  ArrowRight,
  Building2,
  ClipboardCheck,
  HandCoins,
  MessageSquare,
  Users,
} from "lucide-react";
import { AdminShell } from "@/components/admin/AdminShell";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";
import { notificationPath } from "@/lib/admin-notifications";

export const Route = createFileRoute("/admin/dashboard")({
  head: () => ({ meta: [{ title: "Admin dashboard | Nimra Properties" }] }),
  component: AdminDashboard,
});

type Counts = {
  seller_count: number;
  listing_count: number;
  pending_count: number;
  enquiry_count: number;
  interest_count: number;
};

function AdminDashboard() {
  const [operations, setOperations] = useState<{
    buyers: number;
    published: number;
    visits: number;
    shoots: number;
    revisions: number;
    newLeads: number;
    unpaidShoots: number;
    today: { id: string; kind: string; title: string; start: string }[];
    upcoming: { id: string; kind: string; title: string; start: string }[];
  } | null>(null);
  const [counts, setCounts] = useState<Counts | null>(null);
  const [recent, setRecent] = useState<Tables<"seller_applications">[]>([]);
  const [notifications, setNotifications] = useState<Tables<"admin_notifications">[]>([]);
  const [error, setError] = useState(false);
  useEffect(() => {
    let active = true;
    void (async () => {
      const [summary, apps, buyers, published, calendar, revisions, leads, unpaid, activity] =
        await Promise.all([
          supabase.rpc("admin_seller_counts"),
          supabase
            .from("seller_applications")
            .select("*")
            .order("created_at", { ascending: false })
            .limit(6),
          supabase.from("buyer_profiles").select("user_id", { count: "exact", head: true }),
          supabase
            .from("properties")
            .select("id", { count: "exact", head: true })
            .eq("status", "published"),
          supabase.rpc("calendar_items"),
          supabase.rpc("pending_revisions"),
          supabase
            .from("enquiries")
            .select("id", { count: "exact", head: true })
            .eq("status", "new"),
          supabase
            .from("photo_shoots")
            .select("id", { count: "exact", head: true })
            .eq("payment_status", "unpaid"),
          supabase
            .from("admin_notifications")
            .select("*")
            .order("created_at", { ascending: false })
            .limit(5),
        ]);
      if (!active) return;
      if (summary.error || apps.error) {
        setError(true);
        return;
      }
      setCounts(summary.data?.[0] ?? null);
      setRecent(apps.data ?? []);
      setNotifications(activity.data ?? []);
      const events = (calendar.data ?? []) as unknown as {
        id: string;
        kind: string;
        status: string;
        title: string;
        start: string | null;
      }[];
      const clock = new Date();
      const day = (time: Date) => time.toLocaleDateString("sv-SE", { timeZone: "Asia/Kolkata" });
      const scheduled = events
        .filter(
          (event): event is typeof event & { start: string } =>
            event.status === "scheduled" &&
            Boolean(event.start) &&
            ["visit", "shoot"].includes(event.kind),
        )
        .sort((left, right) => Date.parse(left.start) - Date.parse(right.start));
      setOperations({
        buyers: buyers.count ?? 0,
        published: published.count ?? 0,
        visits: events.filter((e) => e.kind === "visit" && e.status === "requested").length,
        shoots: events.filter((e) => e.kind === "shoot" && e.status === "requested").length,
        revisions: Array.isArray(revisions.data) ? revisions.data.length : 0,
        newLeads: leads.count ?? 0,
        unpaidShoots: unpaid.count ?? 0,
        today: scheduled.filter((event) => day(new Date(event.start)) === day(clock)),
        upcoming: scheduled
          .filter(
            (event) => new Date(event.start) > clock && day(new Date(event.start)) !== day(clock),
          )
          .slice(0, 5),
      });
    })();
    return () => {
      active = false;
    };
  }, []);
  const metrics = [
    { label: "Seller contacts", value: counts?.seller_count ?? "—", icon: Users },
    { label: "Properties", value: counts?.listing_count ?? "—", icon: Building2 },
    { label: "Awaiting review", value: counts?.pending_count ?? "—", icon: ClipboardCheck },
    { label: "Re-review", value: operations?.revisions ?? "—", icon: ClipboardCheck },
    { label: "Buyer enquiries", value: counts?.enquiry_count ?? "—", icon: MessageSquare },
    { label: "Buyer interests", value: counts?.interest_count ?? "—", icon: HandCoins },
    { label: "Registered buyers", value: operations?.buyers ?? "—", icon: Users },
    { label: "Published", value: operations?.published ?? "—", icon: Building2 },
    { label: "Visit requests", value: operations?.visits ?? "—", icon: ClipboardCheck },
    { label: "Photoshoot requests", value: operations?.shoots ?? "—", icon: ClipboardCheck },
    { label: "New leads", value: operations?.newLeads ?? "—", icon: MessageSquare },
    { label: "Unpaid photoshoots", value: operations?.unpaidShoots ?? "—", icon: HandCoins },
  ];
  const actions = [
    ["Review applications", "/admin/applications", "Check new seller submissions"],
    ["View seller accounts", "/admin/sellers", "Find a seller and their properties"],
    ["Manage properties", "/admin/properties", "Publish or update listings"],
    ["Add a property", "/admin/properties/new", "Create a Nimra-managed listing"],
  ] as const;
  return (
    <AdminShell>
      <div>
        <p className="text-xs font-semibold uppercase tracking-widest text-gold">Operations</p>
        <h1 className="mt-1 text-3xl font-semibold text-primary">Admin overview</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Review seller listings, manage properties, and follow buyer interest.
        </p>
      </div>
      <div className="mt-4">
        <FinancialOperations />
      </div>
      <section className="mt-5 rounded-xl border bg-card p-4">
        <h2 className="text-lg font-semibold text-primary">Today’s schedule (IST)</h2>
        {operations?.today.length ? (
          <ul className="mt-2 divide-y">
            {operations.today.map((event) => (
              <li key={event.id} className="py-2">
                <Link
                  to={
                    event.kind === "visit"
                      ? "/admin/visits/$visitId"
                      : "/admin/photoshoots/$shootId"
                  }
                  params={event.kind === "visit" ? { visitId: event.id } : { shootId: event.id }}
                  className="text-primary underline"
                >
                  {new Date(event.start).toLocaleTimeString("en-IN", {
                    timeZone: "Asia/Kolkata",
                    hour: "numeric",
                    minute: "2-digit",
                  })}
                  {" · "}
                  {event.kind === "visit" ? "Site visit" : "Photoshoot"}
                  {" · "}
                  {event.title}
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-2 text-sm text-muted-foreground">
            {operations ? "No confirmed appointments today." : "Loading today’s appointments…"}
          </p>
        )}
      </section>
      <ListingUpdates compact />
      <section className="mt-6 rounded-xl border bg-card p-5">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-lg font-semibold text-primary">Requires attention</h2>
          <Link to="/admin/notifications" className="text-sm text-primary underline">
            All notifications
          </Link>
        </div>
        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Link to="/admin/properties" className="rounded-lg border p-3 hover:bg-secondary">
            <strong className="block text-2xl">{counts?.pending_count ?? "—"}</strong>
            <span className="text-sm">Applications awaiting review</span>
          </Link>
          <Link to="/admin/properties" className="rounded-lg border p-3 hover:bg-secondary">
            <strong className="block text-2xl">{operations?.revisions ?? "—"}</strong>
            <span className="text-sm">Property updates for re-review</span>
          </Link>
          <Link to="/admin/enquiries" className="rounded-lg border p-3 hover:bg-secondary">
            <strong className="block text-2xl">{operations?.newLeads ?? "—"}</strong>
            <span className="text-sm">New enquiries and interests</span>
          </Link>
          <Link to="/admin/visits" className="rounded-lg border p-3 hover:bg-secondary">
            <strong className="block text-2xl">{operations?.visits ?? "—"}</strong>
            <span className="text-sm">Visit requests</span>
          </Link>
        </div>
      </section>
      {error && (
        <p
          role="alert"
          className="mt-5 rounded-lg border border-destructive/30 bg-destructive/5 p-4 text-sm"
        >
          Admin data could not be loaded. Confirm the database migration is applied and this account
          has admin access.
        </p>
      )}
      <section className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
        {metrics.map(({ label, value, icon: Icon }) => (
          <article key={label} className="rounded-xl border bg-card p-4">
            <div className="flex items-center justify-between">
              <p className="text-sm text-muted-foreground">{label}</p>
              <Icon className="h-4 w-4 text-primary" />
            </div>
            <p className="mt-3 text-3xl font-semibold text-primary">{value}</p>
          </article>
        ))}
      </section>
      <section className="mt-7 rounded-xl border bg-card p-5">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold text-primary">Upcoming appointments</h2>
          <Link to="/admin/visits" className="text-sm text-primary underline">
            Open calendar
          </Link>
        </div>
        {operations?.upcoming.length ? (
          operations.upcoming.map((a) => (
            <Link
              key={a.id}
              to={a.kind === "visit" ? "/admin/visits/$visitId" : "/admin/photoshoots/$shootId"}
              params={a.kind === "visit" ? { visitId: a.id } : { shootId: a.id }}
              className="mt-3 block border-t pt-3 text-sm text-primary underline"
            >
              {a.kind === "visit" ? "Site visit" : "Photoshoot"} · {a.title} ·{" "}
              {new Date(a.start).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })}
            </Link>
          ))
        ) : (
          <p className="mt-3 text-sm text-muted-foreground">No upcoming confirmed appointments.</p>
        )}
      </section>
      <section className="mt-7 rounded-xl border bg-card p-5">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-lg font-semibold text-primary">Recent activity</h2>
          <Link to="/admin/notifications" className="text-sm text-primary underline">
            View all
          </Link>
        </div>
        {notifications.length ? (
          <ul className="mt-3 divide-y">
            {notifications.map((item) => (
              <li
                key={item.id}
                className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm"
              >
                <a
                  href={notificationPath(item)}
                  className="font-medium text-primary hover:underline"
                >
                  {item.title}
                </a>
                <span className="text-xs text-muted-foreground">
                  {new Date(item.created_at).toLocaleString("en-IN")}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-3 text-sm text-muted-foreground">No recent notifications.</p>
        )}
      </section>
      <div className="mt-7 grid gap-5 lg:grid-cols-[1.5fr_1fr]">
        <section className="rounded-xl border bg-card p-5">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h2 className="text-lg font-semibold text-primary">Recent seller submissions</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                Property applications that need review.
              </p>
            </div>
            <Link
              to="/admin/applications"
              className="flex shrink-0 items-center gap-1 text-sm font-medium text-primary"
            >
              Review <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
          {recent.length ? (
            <div className="mt-4 divide-y">
              {recent.map((a) => (
                <div
                  key={a.id}
                  className="flex flex-col justify-between gap-2 py-3 sm:flex-row sm:items-center"
                >
                  <div className="min-w-0">
                    <Link
                      to="/admin/applications/$applicationId"
                      params={{ applicationId: a.id }}
                      className="font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      {a.title}
                    </Link>
                    <p className="text-xs text-muted-foreground">
                      {a.owner_name} · {a.locality ?? "Pune"} · {a.ref_code ?? "Submission"}
                    </p>
                  </div>
                  <span className="w-fit rounded-full bg-secondary px-2.5 py-1 text-xs">
                    {a.status.replaceAll("_", " ")}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <div className="mt-6 rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">
              No seller submissions yet.
            </div>
          )}
        </section>
        <section className="rounded-xl border bg-card p-5">
          <h2 className="text-lg font-semibold text-primary">Quick actions</h2>
          <div className="mt-4 grid gap-3">
            {actions.map(([label, to, detail]) => (
              <Link
                key={to}
                to={to}
                className="flex items-center justify-between rounded-lg border p-3 hover:bg-secondary"
              >
                <span>
                  <span className="block text-sm font-medium">{label}</span>
                  <span className="text-xs text-muted-foreground">{detail}</span>
                </span>
                <ArrowRight className="h-4 w-4 text-primary" />
              </Link>
            ))}
          </div>
        </section>
      </div>
    </AdminShell>
  );
}
