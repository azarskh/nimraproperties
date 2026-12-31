import { createFileRoute } from "@tanstack/react-router";
import { SellerServicePage } from "@/components/seller/SellerServicePage";
export const Route = createFileRoute("/seller/assistance")({
  validateSearch: (search): { appointment?: string | undefined; service?: string | undefined } => ({
    service: typeof search["service"] === "string" ? search["service"] : undefined,
    appointment: typeof search["appointment"] === "string" ? search["appointment"] : undefined,
  }),
  component: OwnerService,
});

function OwnerService() {
  const { appointment, service } = Route.useSearch();
  return (
    <SellerServicePage
      appointment={appointment}
      service={service}
      kind="assistance"
      title="Property Services"
      description="Ask the Nimra team for help preparing or updating your listing."
    />
  );
}
