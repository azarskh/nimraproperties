import { createFileRoute } from "@tanstack/react-router";
import { AdminShell } from "@/components/admin/AdminShell";
import { VisitCheckoutSettings } from "@/components/admin/VisitCheckoutSettings";
import { FinancialOperations } from "@/components/admin/FinancialOperations";
import { OwnerServices } from "@/components/OwnerServices";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
  SheetTrigger,
} from "@/components/ui/sheet";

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
        <div className="flex flex-wrap gap-2">
          <Sheet>
            <SheetTrigger asChild>
              <Button variant="outline">Agreement settings</Button>
            </SheetTrigger>
            <SheetContent side="right" className="w-full overflow-y-auto sm:max-w-xl">
              <SheetHeader>
                <SheetTitle>Owner brokerage agreement</SheetTitle>
                <SheetDescription>
                  Manage the existing versioned Owner agreement. This does not change past
                  acceptances.
                </SheetDescription>
              </SheetHeader>
              <OwnerServices admin settingsSection="agreements" />
            </SheetContent>
          </Sheet>
          <VisitCheckoutSettings />
        </div>
      </div>
      <div className="mt-6">
        <FinancialOperations />
      </div>
    </AdminShell>
  );
}
