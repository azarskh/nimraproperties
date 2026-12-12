import type { ReactNode } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { LogOut } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";

const NAV = [
  ["Overview", "/admin/dashboard"],
  ["Applications", "/admin/applications"],
  ["Sellers", "/admin/sellers"],
  ["Properties", "/admin/properties"],
  ["Add property", "/admin/properties/new"],
] as const;

export function AdminShell({ children }: { children: ReactNode }) {
  const navigate = useNavigate();
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let active = true;
    void (async () => {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) {
        await navigate({ to: "/admin/login" });
        return;
      }
      const { data: allowed, error } = await supabase.rpc("is_admin");
      if (error || !allowed) {
        await supabase.auth.signOut();
        toast.error("Administrator access required.");
        await navigate({ to: "/admin/login" });
        return;
      }
      if (active) setReady(true);
    })();
    return () => {
      active = false;
    };
  }, [navigate]);

  async function signOut() {
    await supabase.auth.signOut();
    await navigate({ to: "/admin/login" });
  }

  if (!ready)
    return (
      <main className="grid min-h-screen place-items-center text-sm text-muted-foreground">
        Verifying administrator access…
      </main>
    );
  return (
    <div className="min-h-screen bg-background">
      <header className="border-b bg-card">
        <div className="mx-auto flex max-w-7xl flex-col gap-3 px-4 py-4 sm:flex-row sm:items-center sm:justify-between">
          <Link to="/admin/dashboard" className="font-semibold text-primary">
            Nimra Properties{" "}
            <span className="ml-1 text-xs font-normal text-muted-foreground">Admin</span>
          </Link>
          <Button variant="outline" size="sm" onClick={signOut} className="self-start sm:self-auto">
            <LogOut className="mr-2 h-4 w-4" />
            Sign out
          </Button>
        </div>
        <nav
          aria-label="Admin navigation"
          className="mx-auto flex max-w-7xl gap-2 overflow-x-auto px-4 pb-3"
        >
          {NAV.map(([label, to]) => (
            <Link
              key={to}
              to={to}
              activeProps={{ className: "bg-primary text-primary-foreground" }}
              className="whitespace-nowrap rounded-full border px-3 py-1.5 text-sm text-foreground hover:bg-secondary"
            >
              {label}
            </Link>
          ))}
        </nav>
      </header>
      <div className="mx-auto max-w-7xl px-4 py-7">{children}</div>
    </div>
  );
}

