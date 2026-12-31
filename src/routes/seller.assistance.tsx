import { createFileRoute } from "@tanstack/react-router";
import { SellerServicePage } from "@/components/seller/SellerServicePage";
export const Route = createFileRoute("/seller/assistance")({
  validateSearch: (search): { appointment?: string | undefined } => ({
    appointment: typeof search["appointment"] === "string" ? search["appointment"] : undefined,
  }),
  component: OwnerService,
});

function OwnerService() {
  const { appointment } = Route.useSearch();
  return (
    <SellerServicePage
      appointment={appointment}
      kind="assistance"
      title="Property Services"
      description="Ask the Nimra team for help preparing or updating your listing."
    />
  );
}
