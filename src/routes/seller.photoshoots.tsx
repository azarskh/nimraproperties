import { createFileRoute } from "@tanstack/react-router";
import { SellerServicePage } from "@/components/seller/SellerServicePage";
export const Route = createFileRoute("/seller/photoshoots")({
  validateSearch: (search): { appointment?: string | undefined } => ({
    appointment: typeof search["appointment"] === "string" ? search["appointment"] : undefined,
  }),
  component: SellerAppointments,
});

function SellerAppointments() {
  const { appointment } = Route.useSearch();
  return (
    <SellerServicePage
      appointment={appointment}
      kind="shoot"
      title="My Photoshoots"
      description="Request professional photos and track appointments and offline payment status."
    />
  );
}
