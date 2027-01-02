import { Link } from "@tanstack/react-router";
import { AdminContactActions } from "./AdminContactActions";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/ui/status-badge";
import { conciergeStatuses } from "@/lib/concierge";
import { requirementCriteria, type Requirement, type ServiceLine } from "./queue-card-model";
import type { Tables } from "@/integrations/supabase/types";

export function RequirementCard({ item }: { item: Requirement }) {
  const action =
    item.status === "matching"
      ? "Check matches"
      : item.status === "awaiting_selection"
        ? "Review collection"
        : item.status === "visit_requested"
          ? "Review visit request"
          : item.status === "follow_up"
            ? "Follow up"
            : "View requirement";
  return (
    <article className="relative isolate space-y-3 rounded-xl border bg-card p-4 transition-colors hover:border-primary/60">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="font-semibold text-primary break-words">
            <Link
              to="/admin/requirements/$requirementId"
              params={{ requirementId: item.id }}
              className="after:absolute after:inset-0 after:rounded-xl focus-visible:after:ring-2 focus-visible:after:ring-ring hover:underline"
            >
              {item.full_name}
            </Link>
          </h3>
          <p className="text-xs font-medium text-muted-foreground">
            {item.reference} · {item.source}
          </p>
        </div>
        <span className="rounded-full bg-secondary px-2.5 py-1 text-xs font-medium text-primary">
          {conciergeStatuses[item.status] ?? item.status}
        </span>
      </div>
      <p className="text-sm break-words">
        {requirementCriteria(item.criteria) || "Open requirement for criteria"}
      </p>
      <div className="relative z-10 flex flex-wrap items-center justify-between gap-2">
        <AdminContactActions
          phone={item.phone}
          path="/property-help"
          message={`Hello! Nimra Properties received your property requirement (${item.reference}). We will shortlist suitable properties and share an update shortly.`}
        />
        <Button size="sm" asChild>
          <Link
            to="/admin/requirements/$requirementId"
            params={{ requirementId: item.id }}
            hash={item.status === "matching" ? "similar-matches" : ""}
          >
            {action}
          </Link>
        </Button>
      </div>
    </article>
  );
}
export function EnquiryCard({
  item,
  property,
}: {
  item: Tables<"enquiries">;
  property?: string | undefined;
}) {
  return (
    <article className="relative isolate space-y-3 rounded-xl border bg-card p-4 transition-colors hover:border-primary/60">
      <div className="flex flex-wrap justify-between gap-2">
        <div>
          <h3 className="font-semibold text-primary break-words">
            <Link
              to="/admin/enquiries/$leadId"
              params={{ leadId: item.id }}
              className="after:absolute after:inset-0 after:rounded-xl focus-visible:after:ring-2 focus-visible:after:ring-ring hover:underline"
            >
              {item.name}
            </Link>
          </h3>
          <p className="text-xs text-muted-foreground">
            {item.ref_code} · {item.kind} · {item.buyer_id ? "Registered Seeker" : "Guest"}
          </p>
        </div>
        <StatusBadge status={item.status} />
      </div>
      <p className="text-sm font-medium">{property || item.property_ref || "General enquiry"}</p>
      {item.message && (
        <p className="line-clamp-3 break-words text-sm text-muted-foreground">{item.message}</p>
      )}
      <div className="relative z-10 flex flex-wrap items-center justify-between gap-2">
        <AdminContactActions
          phone={item.phone}
          path="/property-help"
          message={`Hello! Nimra Properties received your ${item.kind} (${item.ref_code}). We would be happy to help.`}
        />
        <Button asChild size="sm">
          <Link to="/admin/enquiries/$leadId" params={{ leadId: item.id }}>
            {["closed", "spam"].includes(item.status) ? "Open record" : "Respond / follow up"}
          </Link>
        </Button>
      </div>
    </article>
  );
}
export function ServiceLineCard({ item }: { item: ServiceLine }) {
  return (
    <article className="relative isolate space-y-3 rounded-xl border bg-card p-4 transition-colors hover:border-primary/60">
      <div className="flex flex-wrap justify-between gap-2">
        <div>
          <p className="text-xs text-muted-foreground">
            {item.parent.reference} · {item.parent.source} · Shared request
          </p>
          <h3 className="font-semibold text-primary">
            <Link
              to="/admin/service-requests/$requestId"
              params={{ requestId: item.parent.id }}
              className="after:absolute after:inset-0 after:rounded-xl focus-visible:after:ring-2 focus-visible:after:ring-ring hover:underline"
            >
              {item.title}
            </Link>
          </h3>
        </div>
        <StatusBadge status={item.status} />
      </div>
      <p className="text-sm">
        {item.parent.full_name} · {item.parent.location}
      </p>
      <p className="line-clamp-3 break-words text-sm text-muted-foreground">{item.notes}</p>
      <div className="relative z-10 flex flex-wrap items-center justify-between gap-2">
        <AdminContactActions
          phone={item.parent.phone}
          path="/request-service"
          message={`Hello! Nimra Properties has received your service request (${item.parent.reference}). We will review it and share your quotation shortly.`}
        />
        <Button asChild size="sm">
          <Link to="/admin/service-requests/$requestId" params={{ requestId: item.parent.id }}>
            {item.status === "new" || item.status === "contacted"
              ? "Prepare quote"
              : "Open request"}
          </Link>
        </Button>
      </div>
    </article>
  );
}
export type Shoot = {
  id: string;
  reference: string | null;
  title: string | null;
  status: string;
  service_status: string | null;
  start: string | null;
  owner: string | null;
  locality: string | null;
  payment: string | null;
  created_at: string;
};
export function PhotoshootCard({ item }: { item: Shoot }) {
  const action =
    item.status === "scheduled"
      ? "Manage / complete"
      : ["completed", "cancelled", "no_show"].includes(item.status)
        ? "View details"
        : "Review / schedule";
  return (
    <article className="relative isolate rounded-xl border bg-card p-4 space-y-3 transition-colors hover:border-primary/60">
      <div className="flex flex-wrap justify-between gap-2">
        <div>
          <p className="text-xs text-muted-foreground">
            {item.reference || "Photography appointment"}
          </p>
          <h3 className="font-semibold text-primary">
            <Link
              to="/admin/photoshoots/$shootId"
              params={{ shootId: item.id }}
              search={(previous) => previous}
              className="after:absolute after:inset-0 after:rounded-xl focus-visible:after:ring-2 focus-visible:after:ring-ring hover:underline"
            >
              {item.title || "Professional photoshoot"}
            </Link>
          </h3>
        </div>
        <StatusBadge status={item.service_status ?? item.status} />
      </div>
      <p className="text-sm">{[item.owner, item.locality].filter(Boolean).join(" · ")}</p>
      <p className="text-sm text-muted-foreground">
        {item.start
          ? new Date(item.start).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" }) + " IST"
          : "Time not confirmed"}
      </p>
      <div className="relative z-10 flex flex-wrap justify-between items-center gap-2">
        {item.payment && <StatusBadge status={item.payment} />}
        <Button asChild size="sm">
          <Link
            to="/admin/photoshoots/$shootId"
            params={{ shootId: item.id }}
            search={(previous) => previous}
          >
            {action}
          </Link>
        </Button>
      </div>
    </article>
  );
}
