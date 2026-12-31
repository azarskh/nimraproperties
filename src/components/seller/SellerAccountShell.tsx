import type { ReactNode } from "react";
import { OwnerDock } from "@/components/ui/customer-dock";
import { useEffect, useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { LogOut, UserRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";

export function SellerAccountShell({ children }: { children: ReactNode }) {
  const navigate = useNavigate();
  const [profile, setProfile] = useState<Tables<"seller_profiles"> | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    void (async () => {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) return void navigate({ to: "/seller/login" });
      const kind = await supabase.rpc("customer_kind");
      if (!active) return;
      if (kind.data === "locked") return void navigate({ to: "/seller/dashboard" });
      if (kind.data !== "seller") return void navigate({ to: "/seller/login" });
      const result = await supabase
        .from("seller_profiles")
        .select("*")
        .eq("user_id", user.id)
        .maybeSingle();
      if (!active) return;
      if (result.error || !result.data) setFailed(true);
      else setProfile(result.data);
    })();
    return () => {
      active = false;
    };
  }, [navigate]);
  async function signOut() {
    await supabase.auth.signOut();
    await navigate({ to: "/seller/login" });
  }
  if (failed)
    return (
      <main role="alert" className="mx-auto max-w-xl p-8">
        Could not load your Owner account. Please sign in again.
      </main>
    );
  if (!profile)
    return (
      <main className="grid min-h-screen place-items-center">Loading your Owner account…</main>
    );
  return (
    <main className="min-h-screen bg-background">
      <header className="border-b bg-card">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-4">
          <Link to="/seller/dashboard" className="font-semibold text-primary">
            Nimra Properties{" "}
            <span className="block text-xs font-normal text-muted-foreground">Owner account</span>
          </Link>
          <div className="flex min-w-0 items-center gap-1">
            <CustomerNotifications />
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" size="sm" aria-label="Open Owner account menu">
                  <UserRound className="mr-2 h-4 w-4" />
                  <span className="max-w-32 truncate">{profile.full_name || "Owner"}</span>
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56">
                <DropdownMenuLabel className="truncate">{profile.email}</DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem asChild>
                  <Link to="/seller/dashboard">My Dashboard</Link>
                </DropdownMenuItem>
                <DropdownMenuItem asChild>
                  <Link to="/seller/my-properties">My Properties</Link>
                </DropdownMenuItem>
                <DropdownMenuItem asChild>
                  <Link to="/seller/visits">My Site Visits</Link>
                </DropdownMenuItem>
                <DropdownMenuItem asChild>
                  <Link to="/seller/photoshoots">My Photoshoots</Link>
                </DropdownMenuItem>
                <DropdownMenuItem asChild>
                  <Link to="/seller/assistance">Property Services</Link>
                </DropdownMenuItem>
                <DropdownMenuItem asChild>
                  <Link to="/seller/availability">My Availability</Link>
                </DropdownMenuItem>
                <DropdownMenuItem asChild>
                  <Link to="/seller/profile">My Profile</Link>
                </DropdownMenuItem>
                <DropdownMenuItem asChild>
                  <Link to="/seller/change-password">Change Password</Link>
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem onSelect={() => void signOut()}>
                  <LogOut className="mr-2 h-4 w-4" />
                  Sign Out
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
      </header>
      <div className="mx-auto max-w-6xl px-4 pt-8 pb-24 md:py-8">{children}</div>
      <OwnerDock />
    </main>
  );
}
import { CustomerNotifications } from "@/components/CustomerNotifications";
