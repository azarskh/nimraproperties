import { useBlankFormTracking } from "@/lib/shared-form-tracking";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { PublicLayout } from "@/components/public/PublicLayout";
import { RequirementForm } from "@/components/concierge/RequirementForm";
import { validateVisitIds } from "@/lib/concierge";

export const Route = createFileRoute("/property-help")({
  validateSearch: (search) => ({ properties: validateVisitIds(search["properties"]).join(",") }),
  head: () => ({ meta: [{ title: "Find a property for me | Nimra Properties" }] }),
  component: PropertyHelp,
});

function PropertyHelp() {
  const bindSharedSubmission = useBlankFormTracking("blank_seeker");
  const navigate = useNavigate();
  const { properties } = Route.useSearch();
  return (
    <PublicLayout>
      <main className="mx-auto max-w-3xl px-4 py-8 sm:py-12">
        <Link to="/properties" className="text-sm font-medium text-primary underline">
          Browse properties
        </Link>
        <h1 className="mt-3 text-3xl font-semibold tracking-tight text-primary sm:text-4xl">
          Find a property for me
        </h1>
        <p className="mt-2 max-w-xl text-muted-foreground">
          Tell us what you are looking for. Nimra will look for matching properties and arrange a
          free guided visit when you are ready.
        </p>
        <div className="mt-6 rounded-xl border bg-card p-4 sm:p-6">
          <RequirementForm
            selectedCount={validateVisitIds(properties).length}
            onSubmitted={async (receipt, secret) => {
              await bindSharedSubmission(receipt.id, secret);
              void navigate({
                to: "/request-status/$requirementId",
                params: { requirementId: receipt.id },
                search: { properties },
                hash: secret,
              });
            }}
          />
        </div>
      </main>
    </PublicLayout>
  );
}
