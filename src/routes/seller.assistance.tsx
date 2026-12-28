import { createFileRoute } from "@tanstack/react-router";
import { SellerServicePage } from "@/components/seller/SellerServicePage";
export const Route = createFileRoute("/seller/assistance")({
  component: () => (
    <SellerServicePage
      kind="assistance"
      title="Listing Assistance"
      description="Ask the Nimra team for help preparing or updating your listing."
    />
  ),
});
