import { createFileRoute } from "@tanstack/react-router";
import { AdminShell } from "@/components/admin/AdminShell";
import { VisitCheckoutSettings } from "@/components/admin/VisitCheckoutSettings";
import { FinancialOperations } from "@/components/admin/FinancialOperations";

export const Route = createFileRoute("/admin/finances")({
  component: FinanceWorkspace,
  head: () => ({ meta: [{ title: "Financial operations | Nimra Properties Admin" }] }),
});

function FinanceWorkspace() {
  return (
    <AdminShell>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight text-primary sm:text-4xl">
            Finances
          </h1>
          <p className="mt-2 text-muted-foreground">
            Review receipts, refunds and brokerage settlements.
          </p>
        </div>
        <VisitCheckoutSettings />
      </div>
      <div className="mt-6">
        <FinancialOperations />
      </div>
    </AdminShell>
  );
}
