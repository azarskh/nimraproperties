import { AccountDock, dockLinkClass } from "@/components/ui/account-dock";
import type { ReactNode } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import {
  Building2,
  CalendarDays,
  Wallet,
  Camera,
  Wrench,
  ChevronLeft,
  ChevronRight,
  MessageSquare,
  LayoutDashboard,
  LogOut,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { AdminNotifications } from "@/components/admin/AdminNotifications";

const NAV = [
  { label: "Overview", to: "/admin/dashboard", icon: LayoutDashboard },
  { label: "Properties", to: "/admin/properties", icon: Building2 },
  { label: "Requirements", to: "/admin/requirements", icon: MessageSquare },
  { label: "Seekers", to: "/admin/buyers", icon: Users },
  { label: "Owners", to: "/admin/sellers", icon: Users },
  { label: "Enquiries & Interests", to: "/admin/enquiries", icon: MessageSquare },
  { label: "Site Visits", to: "/admin/visits", icon: CalendarDays },
  { label: "Service Requests", to: "/admin/service-requests", icon: Wrench },
  { label: "Photoshoots", to: "/admin/photoshoots", icon: Camera },
  { label: "Finances", to: "/admin/finances", icon: Wallet },
] as const;

function NavigationLinks({ collapsed = false }: { collapsed?: boolean }) {
  return (
    <nav aria-label="Admin navigation" className="space-y-1">
      {NAV.map(({ label, to, icon: Icon }) => {
        const link = (
          <Link
            to={to}
            title={collapsed ? label : undefined}
            aria-label={collapsed ? label : undefined}
            activeOptions={{ exact: label === "Overview" }}
            activeProps={{
              className:
                "flex min-h-10 items-center gap-3 rounded-lg bg-primary px-3 py-2 text-sm font-medium text-primary-foreground shadow-sm hover:bg-primary",
              "aria-current": "page",
            }}
            className="flex min-h-10 items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-foreground transition-colors hover:bg-secondary"
          >
            <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
            {!collapsed && label}
          </Link>
        );
        return <div key={to}>{link}</div>;
      })}
    </nav>
  );
}

export function AdminShell({ children }: { children: ReactNode }) {
  const navigate = useNavigate();
  const [ready, setReady] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  useEffect(() => setCollapsed(localStorage.getItem("nimra-admin-sidebar") === "collapsed"), []);
  function toggleSidebar() {
    setCollapsed((current) => {
      localStorage.setItem("nimra-admin-sidebar", current ? "expanded" : "collapsed");
      return !current;
    });
  }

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
    <div className={`min-h-screen bg-background ${collapsed ? "md:pl-20" : "md:pl-64"}`}>
      <aside
        className={`fixed inset-y-0 left-0 z-30 hidden flex-col border-r bg-card md:flex ${collapsed ? "w-20" : "w-64"}`}
      >
        <div className="border-b px-3 py-5">
          <Link to="/admin/dashboard" className="text-lg font-semibold text-primary">
            {collapsed ? "NP" : "Nimra Properties"}
          </Link>
          {!collapsed && (
            <p className="mt-1 text-xs font-medium uppercase tracking-wider text-muted-foreground">
              Admin workspace
            </p>
          )}
        </div>
        <div className="flex-1 px-3 py-5">
          {!collapsed && (
            <p className="mb-3 px-3 text-xs font-semibold uppercase tracking-widest text-muted-foreground">
              Manage
            </p>
          )}
          <NavigationLinks collapsed={collapsed} />
        </div>
        <div className="border-t p-3">
          <Button
            variant="ghost"
            className="w-full justify-start"
            onClick={toggleSidebar}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          >
            {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
            {!collapsed && "Collapse sidebar"}
          </Button>
          <Button
            variant="ghost"
            className="w-full justify-start"
            onClick={signOut}
            title="Sign out"
            aria-label="Sign out"
          >
            <LogOut className="h-4 w-4" />
            {!collapsed && <span className="ml-3">Sign out</span>}
          </Button>
        </div>
      </aside>

      <header className="sticky top-0 z-20 flex items-center justify-between border-b bg-card/95 px-4 py-3 backdrop-blur md:hidden">
        <Link to="/admin/dashboard" className="font-semibold text-primary">
          Nimra Properties <span className="text-xs font-normal text-muted-foreground">Admin</span>
        </Link>
        <div className="flex items-center gap-2">
          <AdminNotifications />
        </div>
      </header>

      <header className="hidden items-center justify-end border-b bg-card px-6 py-2 md:flex">
        <AdminNotifications />
      </header>
      <main className="mx-auto w-full max-w-7xl px-4 pt-6 pb-24 sm:px-6 md:py-8">{children}</main>
      <AccountDock
        label="Admin workspace"
        more={[
          ...NAV.filter(
            ({ to }) => !["/admin/dashboard", "/admin/properties", "/admin/visits"].includes(to),
          ).map(({ label, to, icon: Icon }) => (
            <Link
              key={to}
              to={to}
              className="flex min-h-11 items-center gap-3 rounded-md px-3 hover:bg-accent"
            >
              <Icon className="size-4" aria-hidden="true" /> {label}
            </Link>
          )),
          <Button key="sign-out" variant="ghost" className="justify-start" onClick={signOut}>
            Sign out
          </Button>,
        ]}
      >
        {NAV.filter(({ to }) =>
          ["/admin/dashboard", "/admin/properties", "/admin/visits"].includes(to),
        ).map(({ label, to, icon: Icon }) => (
          <Link key={to} to={to} className={dockLinkClass} activeProps={{ "aria-current": "page" }}>
            <Icon className="size-5" aria-hidden="true" />{" "}
            {to === "/admin/visits" ? "Visits" : label}
          </Link>
        ))}
      </AccountDock>
    </div>
  );
}
