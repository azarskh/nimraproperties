import { CustomerSessionProvider } from "@/components/auth/CustomerSessionProvider";
import { isolatedReview } from "@/lib/visual-preview";
import { PwaInstallProvider, isAdminAppPath } from "@/components/public/PwaInstallProvider";
import { Analytics } from "@vercel/analytics/react";
import { publicPage } from "../lib/public-page";
import { SavedProvider } from "@/components/public/Saved";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  Link,
  createRootRouteWithContext,
  useRouter,
  useLocation,
  HeadContent,
  Scripts,
  type ErrorComponentProps,
} from "@tanstack/react-router";
import { useEffect, type ReactNode } from "react";
import { Toaster } from "@/components/ui/sonner";
import { supabase } from "@/integrations/supabase/client";

import appCss from "../styles.css?url";

function NotFoundComponent() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-7xl font-bold text-primary">404</h1>
        <h2 className="mt-4 text-xl font-semibold text-foreground">Page not found</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          The page you're looking for doesn't exist or has been moved.
        </p>
        <div className="mt-6">
          <Link
            to="/"
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Go home
          </Link>
        </div>
      </div>
    </div>
  );
}

function ErrorComponent({ error, reset }: ErrorComponentProps) {
  console.error(error);
  const router = useRouter();

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-xl font-semibold tracking-tight text-foreground">
          This page didn't load
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Something went wrong on our end. You can try refreshing or head back home.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <button
            onClick={() => {
              router.invalidate();
              reset();
            }}
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Try again
          </button>
          <a
            href="/"
            className="inline-flex items-center justify-center rounded-md border border-input bg-background px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-accent"
          >
            Go home
          </a>
        </div>
      </div>
    </div>
  );
}

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { name: "theme-color", content: "#123b34" },
      { name: "apple-mobile-web-app-capable", content: "yes" },
      { title: "Nimra Properties — Verified properties in Pune" },
      {
        name: "description",
        content: "Buy, rent or lease verified properties across Pune with Nimra Properties.",
      },
      { name: "author", content: "Nimra Properties" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
    links: [
      { rel: "preconnect", href: "https://fonts.googleapis.com" },
      { rel: "preconnect", href: "https://fonts.gstatic.com", crossOrigin: "anonymous" },
      {
        rel: "stylesheet",
        href: "https://fonts.googleapis.com/css2?family=IBM+Plex+Sans:wght@400;500;600;700&display=swap",
      },
      { rel: "stylesheet", href: appCss },
      { rel: "icon", type: "image/png", href: "/favicon.png" },
      { rel: "apple-touch-icon", href: "/icons/nimra-192.png" },
    ],
  }),
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

function RootShell({ children }: { children: ReactNode }) {
  const pathname = useLocation({ select: (location) => location.pathname });
  const admin = isAdminAppPath(pathname);
  return (
    <html lang="en">
      <head>
        <HeadContent />
        <link rel="manifest" href={admin ? "/admin-manifest.webmanifest" : "/manifest.webmanifest"} crossOrigin="use-credentials" />
        <meta name="apple-mobile-web-app-title" content={admin ? "Nimra Admin" : "Nimra Properties"} />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}

function RootComponent() {
  useEffect(() => {
    if (window.isSecureContext && "serviceWorker" in navigator) {
      void navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" }).catch(() => {
        // The online website remains usable if installation is unavailable.
      });
    }
  }, []);
  const { queryClient } = Route.useRouteContext();
  useEffect(() => {
    if (!isolatedReview) return;
    const deny = (event: MouseEvent) => {
      const anchor = (event.target as Element)?.closest?.("a[href]");
      if (!anchor) return;
      const url = new URL(anchor.getAttribute("href") ?? "", window.location.href);
      if (
        url.origin !== window.location.origin &&
        url.protocol !== "blob:" &&
        url.protocol !== "data:"
      ) {
        event.preventDefault();
        event.stopImmediatePropagation();
        window.alert("External communications are disabled in this synthetic review.");
      }
    };
    document.addEventListener("click", deny, true);
    const original = window.open;
    window.open = function (url, ...args) {
      if (!url || String(url) === "about:blank") return null;
      const target = new URL(String(url), window.location.href);
      if (target.origin !== window.location.origin && target.protocol !== "blob:") {
        window.alert("External communications are disabled in this synthetic review.");
        return null;
      }
      return original.call(window, url, ...args);
    };
    return () => {
      window.open = original;
      document.removeEventListener("click", deny, true);
    };
  }, []);
  const router = useRouter();
  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((event) => {
      if (event !== "SIGNED_IN" && event !== "SIGNED_OUT" && event !== "USER_UPDATED") return;
      router.invalidate();
      if (event !== "SIGNED_OUT") queryClient.invalidateQueries();
    });
    return () => data.subscription.unsubscribe();
  }, [router, queryClient]);

  return (
    <QueryClientProvider client={queryClient}>
      <CustomerSessionProvider>
      <PwaInstallProvider>
      <SavedProvider>
        {isolatedReview && (
          <div
            role="status"
            className="relative z-10 bg-amber-100 text-amber-950 px-4 py-2 text-center text-xs font-semibold"
          >
            SYNTHETIC REVIEW ONLY. Sign-in and sample records only; real submissions, payments and
            outbound communication disabled. Do not send messages.
          </div>
        )}
        <Outlet />
      </SavedProvider>
      </PwaInstallProvider>
      </CustomerSessionProvider>
      {!isolatedReview && <Analytics beforeSend={publicPage} />}
      <Toaster richColors position="top-center" />
    </QueryClientProvider>
  );
}
