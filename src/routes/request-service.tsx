import { useBlankFormTracking } from "@/lib/shared-form-tracking";
import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { PublicLayout } from "@/components/public/PublicLayout";
import { ServiceRequestForm } from "@/components/concierge/ServiceRequestForm";

export const Route = createFileRoute("/request-service")({
  validateSearch: (search): { service?: string; via?: "whatsapp"; property?: string } => {
    const service = z.string().max(40).optional().catch(undefined).parse(search["service"]);
    const via = z.literal("whatsapp").optional().catch(undefined).parse(search["via"]);
    const property = z.string().uuid().optional().catch(undefined).parse(search["property"]);
    return {
      ...(service ? { service } : {}),
      ...(via ? { via } : {}),
      ...(property ? { property } : {}),
    };
  },
  head: () => ({ meta: [{ title: "Request a property service | Nimra Properties" }] }),
  component: ServiceRequest,
});
function ServiceRequest() {
  const bindSharedSubmission = useBlankFormTracking("blank_service");
  const navigate = Route.useNavigate();
  const { service, via, property } = Route.useSearch();
  return (
    <PublicLayout>
      <main className="mx-auto max-w-3xl space-y-4 px-4 py-8">
        <h1 className="text-3xl font-semibold text-primary">Request a property service</h1>
        <p className="text-muted-foreground">
          Tell us what you need for a listed or unlisted property.
        </p>
        <ServiceRequestForm
          initial={service ?? ""}
          {...(property ? { initialProperty: property } : {})}
          {...(via === "whatsapp" ? { preferredContact: "whatsapp" as const } : {})}
          onSaved={async (id, token) => {
            await bindSharedSubmission(id, token);
            void navigate({
              to: "/service-status/$requestId",
              params: { requestId: id },
              hash: token,
            });
          }}
        />
      </main>
    </PublicLayout>
  );
}
