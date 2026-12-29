import { createFileRoute } from "@tanstack/react-router";
import { SellerServicePage } from "@/components/seller/SellerServicePage";
export const Route = createFileRoute("/seller/visits")({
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
      kind="visit"
      title="My Site Visits"
      description="Track proposed visits, confirmations and past appointments."
    />
  );
}
