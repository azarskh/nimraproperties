import { Link } from "@tanstack/react-router";
import { Settings2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { VisitOperatingPolicy } from "./VisitOperatingPolicy";

export function VisitSettings() {
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button variant="outline">
          <Settings2 aria-hidden="true" /> Visit settings
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Visit settings</DialogTitle>
          <DialogDescription>
            Set when Nimra can arrange visits. All new guided visits and tours are free.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <Link
            to="/admin/availability"
            className="inline-flex min-h-10 items-center text-sm font-medium underline"
          >
            Manage Admin availability and blocked time
          </Link>
          <VisitOperatingPolicy />
        </div>
      </DialogContent>
    </Dialog>
  );
}
