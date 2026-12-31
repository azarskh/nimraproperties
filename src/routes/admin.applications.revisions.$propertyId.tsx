import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { AdminShell } from "@/components/admin/AdminShell";
import { ListingRevisionRecord } from "@/components/admin/ListingUpdates";

export const Route = createFileRoute("/admin/applications/revisions/$propertyId")({
  head: () => ({ meta: [{ title: "Review property revision | Nimra Properties" }] }),
  component: RevisionReview,
});

function RevisionReview() {
  const { propertyId } = Route.useParams();
  const navigate = useNavigate();
  return (
    <AdminShell>
      <div className="mx-auto max-w-4xl space-y-5">
        <Link
          to="/admin/applications"
          className="inline-flex text-sm font-medium text-primary underline underline-offset-4"
        >
          Back to applications
        </Link>
        <ListingRevisionRecord
          propertyId={propertyId}
          onReviewed={() => {
            void navigate({ to: "/admin/applications" });
          }}
        />
      </div>
    </AdminShell>
  );
}
