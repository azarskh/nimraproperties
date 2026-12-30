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
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { VisitCheckoutSettings } from "./VisitCheckoutSettings";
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
            Set when Nimra can arrange visits and how new visits are priced.
          </DialogDescription>
        </DialogHeader>
        <Tabs defaultValue="schedule">
          <TabsList className="flex h-auto flex-wrap justify-start">
            <TabsTrigger value="schedule">Schedule & pricing</TabsTrigger>
            <TabsTrigger value="checkout">Origin, payments & terms</TabsTrigger>
          </TabsList>
          <TabsContent value="schedule" className="space-y-4">
            <Link
              to="/admin/availability"
              className="inline-flex min-h-10 items-center text-sm font-medium underline"
            >
              Manage Admin availability and blocked time
            </Link>
            <VisitOperatingPolicy embedded />
          </TabsContent>
          <TabsContent value="checkout">
            <VisitCheckoutSettings embedded />
          </TabsContent>
        </Tabs>
      </DialogContent>
    </Dialog>
  );
}
