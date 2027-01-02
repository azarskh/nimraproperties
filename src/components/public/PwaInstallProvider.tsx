import { getCustomerAccess,portalKind,lastCustomerPortal } from "@/lib/customer-access";
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { useLocation } from "@tanstack/react-router";
import { Download, Share2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { supabase } from "@/integrations/supabase/client";
import { productionOrigin } from "@/lib/production-url";

type AppMode = "customer" | "admin";
interface InstallPrompt extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}
interface InstallState {
  ready: boolean;
  installed: boolean;
  requestInstall: () => Promise<boolean>;
}
const InstallContext = createContext<InstallState>({
  ready: false, installed: false, requestInstall: async () => false,
});

export function isAdminAppPath(pathname: string) {
  return pathname === "/admin" || pathname.startsWith("/admin/");
}

export function PwaInstallProvider({ children }: { children: ReactNode }) {
  const pathname = useLocation({ select: (location) => location.pathname });
  const mode: AppMode = isAdminAppPath(pathname) ? "admin" : "customer";
  const pending = useRef<{ mode: AppMode; event: InstallPrompt } | null>(null);
  const [ready, setReady] = useState(false);
  const [installed, setInstalled] = useState(false);

  useEffect(() => {
    const standalone = window.matchMedia("(display-mode: standalone)").matches ||
      Boolean((navigator as Navigator & { standalone?: boolean }).standalone);
    setInstalled(standalone);
    setReady(true);
    if (pending.current?.mode !== mode) pending.current = null;

    const capture = (event: Event) => {
      event.preventDefault();
      pending.current = { mode, event: event as InstallPrompt };
    };
    const complete = () => {
      setInstalled(true);
      pending.current = null;
    };
    window.addEventListener("beforeinstallprompt", capture);
    window.addEventListener("appinstalled", complete);
    return () => {
      window.removeEventListener("beforeinstallprompt", capture);
      window.removeEventListener("appinstalled", complete);
    };
  }, [mode]);

  // The regular homepage link remains unchanged. Only the installed customer app
  // includes this launch marker. Each destination still enforces its own role.
  useEffect(() => {
    if (window.location.pathname !== "/" ||
        new URLSearchParams(window.location.search).get("app") !== "1") return;
    let active = true;
    void (async () => {
      try {
        const { data: { session } } = await supabase.auth.getSession();
        if (!session || !active) return;
        const { data: { user }, error } = await supabase.auth.getUser();
        if (!user || error || !active) return;
        const result = await getCustomerAccess();
        if (!active || result.error) return;
        const role=result.data ? portalKind(result.data,lastCustomerPortal(user.id)) : null;
        if (role === "seller") window.location.replace("/owner/dashboard");
        if (role === "buyer") window.location.replace("/seeker/dashboard");
      } catch {
        // The public homepage is still available when the session cannot be verified.
      }
    })();
    return () => { active = false; };
  }, []);

  async function requestInstall() {
    const current = pending.current;
    if (!current || current.mode !== mode) {
      // Newer browser implementations can request the current manifest directly.
      const modern = navigator as Navigator & { install?: () => Promise<unknown> };
      if (typeof modern.install !== "function") return false;
      try {
        await modern.install();
        return true;
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") return true;
        return false;
      }
    }
    pending.current = null;
    try {
      // Call prompt immediately in the original user gesture.
      await current.event.prompt();
      const result = await current.event.userChoice;
      if (result.outcome === "accepted") setInstalled(true);
      return true;
    } catch {
      return false;
    }
  }

  return <InstallContext.Provider value={{ ready, installed, requestInstall }}>{children}</InstallContext.Provider>;
}

export const usePwaInstall = () => useContext(InstallContext);

export function showInstallHelp(admin = false) {
  toast.info(admin ? "Install Nimra Admin from your browser" : "Install Nimra Properties from your browser", {
    description: "In Chrome, open ⋮ and choose Install app or Add to Home screen. On iPhone, use Safari → Share → Add to Home Screen.",
    duration: 10000,
  });
}

export async function shareNimraApp() {
  // Share only the public installation page, never a logged-in or private record URL.
  const url = productionOrigin + "/#install-app";
  if (window.location.origin === productionOrigin && typeof navigator.share === "function") {
    try {
      await navigator.share({ title: "Nimra Properties", text: "Find and manage properties with Nimra Properties. Install the app from this page.", url });
      return;
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return;
    }
  }
  try {
    await navigator.clipboard.writeText(url);
    toast.success("App link copied. Share it with friends and colleagues.");
  } catch {
    toast.info("Copy this installation link", { description: url, duration: 15000 });
  }
}

export function PwaAdminInstallButton({ compact = false }: { compact?: boolean }) {
  const { ready, installed, requestInstall } = usePwaInstall();
  if (!ready || installed) return null;
  return (
    <Button type="button" variant="ghost" className="w-full justify-start" title="Install Nimra Admin app" aria-label="Install Nimra Admin app"
      onClick={() => void requestInstall().then((shown) => { if (!shown) showInstallHelp(true); })}>
      <Download className="size-4" aria-hidden="true" /> {!compact && <span>Install Nimra Admin</span>}
    </Button>
  );
}

export function PwaCustomerMenuItems() {
  const { ready, installed, requestInstall } = usePwaInstall();
  return <>
    {ready && !installed && <DropdownMenuItem onSelect={() => void requestInstall().then((shown) => { if (!shown) showInstallHelp(); })}>
      <Download className="mr-2 size-4" aria-hidden="true" /> Install Nimra Properties
    </DropdownMenuItem>}
    <DropdownMenuItem onSelect={() => void shareNimraApp()}>
      <Share2 className="mr-2 size-4" aria-hidden="true" /> Share application
    </DropdownMenuItem>
  </>;
}
