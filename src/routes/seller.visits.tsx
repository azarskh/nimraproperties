import { createFileRoute } from "@tanstack/react-router";
import { SellerServicePage } from "@/components/seller/SellerServicePage";
export const Route = createFileRoute("/seller/visits")({
  component: () => (
    <SellerServicePage
      kind="visit"
      title="My Site Visits"
      description="Track proposed visits, confirmations and past appointments."
    />
  ),
});
