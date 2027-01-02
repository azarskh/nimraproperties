import { customerRoleFor,lastCustomerPortal } from "@/lib/customer-access";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useLocation, useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import {
  customerActivity, customerIdleExpired, rememberCustomerActivity,
  customerAuthenticationInProgress, needsCustomerSessionCheck, type CustomerRole,
} from "@/lib/customer-inactivity";

export function CustomerSessionProvider({ children }: { children: ReactNode }) {
  const location = useLocation();
  const navigate = useNavigate();
  const path = useRef(location.pathname);
  path.current = location.pathname;
  const [ready, setReady] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const [failed, setFailed] = useState(false);
  const retry = useRef<() => void>(() => {});
  const tracked = useRef<{ id: string; role: CustomerRole } | null>(null);
  const protectedPage = needsCustomerSessionCheck(location.pathname, location.searchStr);

  useEffect(() => {
    let active = true;
    let revision = 0;
    let expiring = false;
    let timer: ReturnType<typeof setTimeout>;

    async function expire(id: string, role: CustomerRole) {
      if (!active || expiring || customerAuthenticationInProgress()) return;
      expiring = true;
      setBlocked(true);
      setFailed(false);
      try {
        const current = await supabase.auth.getSession();
        if (!active) return;
        if (current.error) throw current.error;
        // Do not sign out a different identity that signed in during this check.
        if (current.data.session?.user.id === id && !customerAuthenticationInProgress()) {
          const latest = customerActivity(id);
          if (latest && !customerIdleExpired(latest.last)) {
            setBlocked(false);
            return;
          }
          const result = await supabase.auth.signOut({ scope: "local" });
          if (result.error) throw result.error;
        } else if (current.data.session) {
          setBlocked(false);
          return;
        }
        if (!active) return;
        tracked.current = null;
        setReady(true);
        setBlocked(false);
        toast.info("For your security, please sign in again after 30 days of inactivity.");
        if (needsCustomerSessionCheck(path.current, window.location.search))
          await navigate({ to: (lastCustomerPortal(id) ?? role) === "seller" ? "/seller/login" : "/buyer/login", replace: true });
      } catch {
        if (active) setFailed(true);
      } finally {
        expiring = false;
      }
    }

    function check(touch = false) {
      const current = tracked.current;
      if (!active || !current || expiring || customerAuthenticationInProgress()) return;
      const last = customerActivity(current.id)?.last ?? null;
      const now = Date.now();
      if (customerIdleExpired(last, now)) {
        void expire(current.id, current.role);
        return;
      }
      if (touch && document.visibilityState === "visible" && (last === null || now - last >= 15000))
        rememberCustomerActivity(current.id, current.role, now);
    }

    async function identify() {
      if (!active || expiring) return;
      if (customerAuthenticationInProgress()) {
        clearTimeout(timer);
        timer = setTimeout(() => void identify(), 100);
        return;
      }
      const current = ++revision;
      try {
        const session = await supabase.auth.getSession();
        if (!active || current !== revision) return;
        if (session.error) throw session.error;
        const id = session.data.session?.user.id;
        if (!id) {
          tracked.current = null;
          setBlocked(false);
          return;
        }
        // An already validated role doesn't need a network lookup on every focus.
        if (tracked.current?.id === id) {
          if (!customerIdleExpired(customerActivity(id)?.last ?? null)) {
            setBlocked(false);
            setFailed(false);
          }
          check(true);
          return;
        }
        const remembered = customerActivity(id);
        const kind = await customerRoleFor(lastCustomerPortal(id));
        if (!active || current !== revision) return;
        if (customerAuthenticationInProgress()) {
          timer = setTimeout(() => void identify(), 100);
          return;
        }
        if (kind.error) {
          // On a temporary network failure, a known local customer must still
          // be checked for expiration. Never classify an unknown session by guess.
          if (remembered) {
            tracked.current = { id, role: remembered.role };
            check(false);
          }
          return;
        }
        const role = kind.data === "seller" || kind.data === "buyer" ? kind.data :
          kind.data === "locked" ? remembered?.role : undefined;
        if (!role) {
          tracked.current = null;
          setBlocked(false);
          return;
        }
        tracked.current = { id, role };
        const latest = customerActivity(id);
        if (customerIdleExpired(latest?.last ?? null)) {
          await expire(id, role);
          return;
        }
        // Existing sessions without a timestamp start a prospective window.
        if (document.visibilityState === "visible" || !latest)
          rememberCustomerActivity(id, role);
        setBlocked(false);
      } catch {
        // Existing Supabase protected-route checks still enforce authentication.
      } finally {
        if (active && current === revision) setReady(true);
      }
    }

    retry.current = () => {
      const current = tracked.current;
      if (current) void expire(current.id, current.role);
      else void identify();
    };
    const input = () => check(true);
    const visible = () => { if (document.visibilityState === "visible") check(true); };
    const storage = () => check(false);
    window.addEventListener("pointerdown", input, { passive: true });
    window.addEventListener("keydown", input);
    window.addEventListener("scroll", input, { passive: true });
    window.addEventListener("focus", visible);
    window.addEventListener("pageshow", visible);
    window.addEventListener("storage", storage);
    const authComplete = () => { void identify(); };
    window.addEventListener("nimra-customer-auth-complete", authComplete);
    document.addEventListener("visibilitychange", visible);
    const interval = window.setInterval(() => check(false), 60000);
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      if (!active || event === "TOKEN_REFRESHED") return;
      if (event === "SIGNED_IN" && session?.user.id === tracked.current?.id) return;
      if (event === "SIGNED_OUT") {
        revision++;
        tracked.current = null;
        if (!expiring) { setBlocked(false); setReady(true); }
        return;
      }
      clearTimeout(timer);
      timer = setTimeout(() => void identify(), 0);
    });
    void identify();
    return () => {
      active = false;
      revision++;
      clearTimeout(timer);
      window.clearInterval(interval);
      window.removeEventListener("pointerdown", input);
      window.removeEventListener("keydown", input);
      window.removeEventListener("scroll", input);
      window.removeEventListener("focus", visible);
      window.removeEventListener("pageshow", visible);
      window.removeEventListener("storage", storage);
      window.removeEventListener("nimra-customer-auth-complete", authComplete);
      document.removeEventListener("visibilitychange", visible);
      data.subscription.unsubscribe();
    };
  }, [navigate]);

  // Gate protected content and installed-app launch before child effects load an
  // expired session; ordinary public browsing and Admin pages remain unchanged.
  const current = tracked.current;
  const expired = current && customerIdleExpired(customerActivity(current.id)?.last ?? null);
  if (protectedPage && (!ready || blocked || expired))
    return <main className="grid min-h-[50vh] place-items-center p-6 text-center">
      <div role="status" className="space-y-3">
        <p>{failed ? "Could not end your inactive session. Reconnect and try again." : "Checking your account…"}</p>
        {failed && <button className="underline" type="button" onClick={() => retry.current()}>Try again</button>}
      </div>
    </main>;
  return <>{children}</>;
}
