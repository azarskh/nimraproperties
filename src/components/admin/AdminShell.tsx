import { PwaAdminInstallButton } from "@/components/public/PwaInstallProvider";
import { adminIdleExpired, lastAdminActivity, rememberAdminActivity } from "@/lib/admin-inactivity";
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
  PanelLeftClose,
  PanelLeftOpen,
  MessageSquare,
  LayoutDashboard,
  LogOut,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { AdminNotifications } from "@/components/admin/AdminNotifications";

const NAV_GROUPS = [
  {
    label: "",
    items: [
      { label: "Overview", to: "/admin/dashboard", icon: LayoutDashboard },
      { label: "Properties", to: "/admin/properties", icon: Building2 },
    ],
  },
  {
    label: "Operations",
    items: [
      { label: "Site Visits", to: "/admin/visits", icon: CalendarDays },
      { label: "Requirements", to: "/admin/requirements", icon: MessageSquare },
      { label: "Enquiries & Interests", to: "/admin/enquiries", icon: MessageSquare },
      { label: "Service Requests", to: "/admin/service-requests", icon: Wrench },
      { label: "Professional Photoshoots", to: "/admin/photoshoots", icon: Camera },
    ],
  },
  {
    label: "People",
    items: [
      { label: "Seekers", to: "/admin/buyers", icon: Users },
      { label: "Owners", to: "/admin/sellers", icon: Users },
    ],
  },
  { label: "Business", items: [{ label: "Finances", to: "/admin/finances", icon: Wallet }] },
] as const;
const NAV = NAV_GROUPS.flatMap((group) => [...group.items]);

function NavigationLinks({ collapsed = false }: { collapsed?: boolean }) {
  return (
    <nav aria-label="Admin navigation" className="space-y-1">
      {NAV_GROUPS.map((group) => (
        <div key={group.label || "main"} className="space-y-1 pb-3">
          {group.label &&
            (collapsed ? (
              <hr className="my-2" />
            ) : (
              <p className="px-3 pt-2 pb-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                {group.label}
              </p>
            ))}
          {group.items.map(({ label, to, icon: Icon }) => {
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
                inactiveProps={{ className: "hover:bg-secondary" }}
                className="flex min-h-10 items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-foreground transition-colors"
              >
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                {!collapsed && label}
              </Link>
            );
            return <div key={to}>{link}</div>;
          })}
        </div>
      ))}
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
    let userId: string | null = null;
    let expiring = false;
    let cleanup = () => {};
    async function expire() {
      if (!active || expiring) return;
      expiring = true;
      setReady(false);
      try { await supabase.auth.signOut({ scope: "local" }); } finally {
        if (active) {
          toast.info("For your security, sign in again after 24 hours of inactivity.");
          await navigate({ to: "/admin/login", replace: true });
        }
      }
    }
    function check(touch = false) {
      if (!active || !userId || expiring) return;
      const last = lastAdminActivity(userId);
      const now = Date.now();
      if (adminIdleExpired(last, now)) { void expire(); return; }
      if (touch && (last === null || now - last >= 15000)) rememberAdminActivity(userId, now);
    }
    void (async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!active) return;
      if (!user) {
        await navigate({ to: "/admin/login", replace: true });
        return;
      }
      const { data: allowed, error } = await supabase.rpc("is_admin");
      if (!active) return;
      if (error || !allowed) {
        await supabase.auth.signOut({ scope: "local" });
        toast.error("Administrator access required.");
        await navigate({ to: "/admin/login", replace: true });
        return;
      }
      userId = user.id;
      if (adminIdleExpired(lastAdminActivity(user.id))) { await expire(); return; }
      rememberAdminActivity(user.id);
      setReady(true);

      const onInput = () => check(true);
      const onVisible = () => { if (document.visibilityState === "visible") check(true); };
      const timer = window.setInterval(() => check(), 60000);
      window.addEventListener("pointerdown", onInput, { passive: true });
      window.addEventListener("keydown", onInput);
      window.addEventListener("focus", onVisible);
      document.addEventListener("visibilitychange", onVisible);
      const { data: listener } = supabase.auth.onAuthStateChange((event) => {
        if (event === "SIGNED_OUT" && active && !expiring) {
          setReady(false);
          void navigate({ to: "/admin/login", replace: true });
        }
      });
      cleanup = () => {
        window.clearInterval(timer);
        window.removeEventListener("pointerdown", onInput);
        window.removeEventListener("keydown", onInput);
        window.removeEventListener("focus", onVisible);
        document.removeEventListener("visibilitychange", onVisible);
        listener.subscription.unsubscribe();
      };
    })();
    return () => { active = false; cleanup(); };
  }, [navigate]);

  async function signOut() {
    setReady(false);
    await supabase.auth.signOut({ scope: "local" });
    await navigate({ to: "/admin/login", replace: true });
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
        <div
          className={`flex items-center gap-2 border-b px-3 py-4 ${collapsed ? "flex-col" : "justify-between"}`}
        >
          <Link
            to="/admin/dashboard"
            aria-label="Nimra Properties Admin overview"
            className={`flex min-w-0 items-center gap-2 text-primary ${collapsed ? "justify-center" : ""}`}
          >
            <img
              src="/favicon.png"
              alt=""
              className="size-9 shrink-0 rounded-full object-contain"
            />
            {!collapsed && (
              <span className="min-w-0">
                <span className="block text-sm font-semibold whitespace-nowrap">
                  Nimra Properties
                </span>
                <span className="block text-xs text-muted-foreground">Admin workspace</span>
              </span>
            )}
          </Link>
          <Button
            variant="ghost"
            size="icon"
            className="size-8 shrink-0"
            onClick={toggleSidebar}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          >
            {collapsed ? <PanelLeftOpen /> : <PanelLeftClose />}
          </Button>
        </div>
        <div className="flex-1 overflow-y-auto px-3 py-4">
          <NavigationLinks collapsed={collapsed} />
        </div>
        <div className="border-t p-3">
          <PwaAdminInstallButton compact={collapsed} />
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

      <header className="sticky top-0 z-20 hidden min-h-14 items-center justify-end border-b bg-card px-6 py-2 md:flex">
        <div className="flex items-center gap-4">
          <span
            className="flex items-center gap-1.5 text-xs text-muted-foreground"
            title="The overview and request queues refresh while this tab is active"
          >
            <span className="size-2 rounded-full bg-emerald-600" aria-hidden="true" /> Auto-refresh
          </span>
          <time className="text-sm text-muted-foreground">
            {new Date().toLocaleDateString("en-IN", {
              timeZone: "Asia/Kolkata",
              dateStyle: "full",
            })}
          </time>
          <AdminNotifications />
        </div>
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
          <PwaAdminInstallButton key="install-admin" />,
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
