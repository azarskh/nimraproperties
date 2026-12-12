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
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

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
  const [counts, setCounts] = useState<Counts | null>(null);
  const [recent, setRecent] = useState<Tables<"seller_applications">[]>([]);
  const [error, setError] = useState(false);
  const [selected, setSelected] = useState<Tables<"seller_applications"> | null>(null);
  useEffect(() => {
    let active = true;
    void (async () => {
      const [summary, apps] = await Promise.all([
        supabase.rpc("admin_seller_counts"),
        supabase
          .from("seller_applications")
          .select("*")
          .order("created_at", { ascending: false })
          .limit(6),
      ]);
      if (!active) return;
      if (summary.error || apps.error) {
        setError(true);
        return;
      }
      setCounts(summary.data?.[0] ?? null);
      setRecent(apps.data ?? []);
    })();
    return () => {
      active = false;
    };
  }, []);
  const metrics = [
    { label: "Seller accounts", value: counts?.seller_count ?? "—", icon: Users },
    { label: "Properties", value: counts?.listing_count ?? "—", icon: Building2 },
    { label: "Awaiting review", value: counts?.pending_count ?? "—", icon: ClipboardCheck },
    { label: "Buyer enquiries", value: counts?.enquiry_count ?? "—", icon: MessageSquare },
    { label: "Buyer interests", value: counts?.interest_count ?? "—", icon: HandCoins },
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
      {error && (
        <p
          role="alert"
          className="mt-5 rounded-lg border border-destructive/30 bg-destructive/5 p-4 text-sm"
        >
          Admin data could not be loaded. Confirm the database migration is applied and this account
          has admin access.
        </p>
      )}
      <section className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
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
                  <div>
                    <p className="font-medium text-primary">{a.title}</p>
                    <p className="text-xs text-muted-foreground">
                      {a.owner_name} · {a.locality ?? "Pune"} · {a.ref_code ?? "Submission"}
                    </p>
                  </div>
                  <span className="w-fit rounded-full bg-secondary px-2.5 py-1 text-xs">
                    {a.status.replaceAll("_", " ")}
                  </span>
                  <Button type="button" size="sm" variant="outline" onClick={() => setSelected(a)}>
                    View details
                  </Button>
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
      <Dialog
        open={!!selected}
        onOpenChange={(open) => {
          if (!open) setSelected(null);
        }}
      >
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
          {selected && (
            <>
              <DialogHeader>
                <DialogTitle>{selected.title}</DialogTitle>
                <DialogDescription>
                  {selected.ref_code ?? "Property submission"} · {selected.owner_name} ·{" "}
                  {selected.status.replaceAll("_", " ")}
                </DialogDescription>
              </DialogHeader>
              <AdminApplicationDetails application={selected} />
            </>
          )}
        </DialogContent>
      </Dialog>
    </AdminShell>
  );
}

function AdminApplicationDetails({ application }: { application: Tables<"seller_applications"> }) {
  const details =
    application.details && typeof application.details === "object"
      ? (application.details as Record<string, unknown>)
      : {};
  const photos = Array.isArray(application.photo_paths)
    ? application.photo_paths.filter((path): path is string => typeof path === "string")
    : [];
  const fields: [string, unknown][] = [
    ["Seller email", application.owner_email],
    ["Seller phone", application.owner_phone],
    ["Category", application.category],
    ["Purpose", application.purpose],
    ["Property type", application.property_type],
    ["Locality", `${application.locality ?? ""}${application.city ? `, ${application.city}` : ""}`],
    [
      "Expected price",
      application.expected_price == null
        ? null
        : `₹${Number(application.expected_price).toLocaleString("en-IN")}`,
    ],
    ["Carpet area", details["carpet_area"] ? `${details["carpet_area"]} sq ft` : null],
    ["Bedrooms / configuration", details["bhk"]],
    ["Property address", details["address"]],
    ["Description", details["description"]],
  ];
  return (
    <div className="space-y-4">
      {photos.length ? (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {photos.map((path) => (
            <img
              key={path}
              src={supabase.storage.from("property-photos").getPublicUrl(path).data.publicUrl}
              alt={`Uploaded property photo for ${application.title}`}
              className="aspect-[4/3] w-full rounded-lg object-cover"
              loading="lazy"
            />
          ))}
        </div>
      ) : (
        <p className="rounded-lg bg-secondary p-4 text-sm text-muted-foreground">
          No photos were included with this submission.
        </p>
      )}
      <dl className="grid gap-3 sm:grid-cols-2">
        {fields.map(([label, value]) => (
          <div key={label} className="rounded-lg bg-secondary/60 p-3">
            <dt className="text-xs text-muted-foreground">{label}</dt>
            <dd className="mt-1 break-words text-sm">
              {value == null || value === "" ? "Not provided" : String(value)}
            </dd>
          </div>
        ))}
      </dl>
      {application.admin_notes && (
        <div className="rounded-lg border border-gold/40 bg-gold-soft/40 p-3 text-sm">
          <p className="font-medium">Admin review note</p>
          <p className="mt-1">{application.admin_notes}</p>
        </div>
      )}
    </div>
  );
}

