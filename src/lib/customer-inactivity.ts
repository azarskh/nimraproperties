// Device-local UX policy; Supabase remains authoritative for authentication and access.
export const CUSTOMER_IDLE_MS = 30 * 24 * 60 * 60 * 1000;
export type CustomerRole = "buyer" | "seller";
const memory = new Map<string, { role: CustomerRole; last: number }>();
const key = (id: string) => "nimra-customer-last-active:" + id;

export function customerIdleExpired(last: number | null, now = Date.now()) {
  return last !== null && (!Number.isFinite(last) || last <= 0 || last > now || now - last > CUSTOMER_IDLE_MS);
}

export function customerActivity(id: string): { role: CustomerRole; last: number } | null {
  try {
    const value = localStorage.getItem(key(id));
    if (value === null) return memory.get(id) ?? null;
    const record = JSON.parse(value);
    if (record?.role === "buyer" || record?.role === "seller")
      return { role: record.role, last: typeof record.last === "number" ? record.last : NaN };
    return memory.get(id) ?? null;
  } catch {
    return memory.get(id) ?? null;
  }
}

export function rememberCustomerActivity(id: string, role: CustomerRole, now = Date.now()) {
  const record = { role, last: now };
  memory.set(id, record);
  try { localStorage.setItem(key(id), JSON.stringify(record)); } catch { /* Memory fallback. */ }
}

// SIGNED_IN is also emitted when a browser merely refocuses or restores a token.
// Only a real, successful password/OTP login can reset an already expired timer.
let authenticating = 0;
export function customerAuthenticationInProgress() { return authenticating > 0; }
export function beginCustomerAuthentication() {
  authenticating++;
  return () => {
    authenticating = Math.max(0, authenticating - 1);
    if (typeof window !== "undefined" && !authenticating)
      window.dispatchEvent(new Event("nimra-customer-auth-complete"));
  };
}

export function needsCustomerSessionCheck(pathname: string, search: string) {
  return (/^\/(owner|seeker|seller|buyer)(?:\/|$)/.test(pathname) &&
    !/^\/(owner|seeker|seller|buyer)\/login\/?$/.test(pathname)) ||
    (pathname === "/" && new URLSearchParams(search).get("app") === "1");
}
