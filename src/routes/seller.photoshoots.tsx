import { createFileRoute } from "@tanstack/react-router";
import { SellerServicePage } from "@/components/seller/SellerServicePage";
export const Route = createFileRoute("/seller/photoshoots")({
  component: () => (
    <SellerServicePage
      kind="shoot"
      title="My Photoshoots"
      description="Request professional photos and track appointments and offline payment status."
    />
  ),
});
