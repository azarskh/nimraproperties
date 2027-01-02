// Device-local inactivity timeout; admin authentication and authorization remain
// verified by Supabase on every entry to a protected page.
export const ADMIN_IDLE_MS = 24 * 60 * 60 * 1000;
const memory = new Map<string, number>();
const key = (id: string) => "nimra-admin-last-active:" + id;
export function adminIdleExpired(last: number | null, now = Date.now()) {
  return last !== null && (!Number.isFinite(last) || last <= 0 || last > now || now - last >= ADMIN_IDLE_MS);
}
export function lastAdminActivity(id: string): number | null {
  try {
    const value = localStorage.getItem(key(id));
    return value === null ? (memory.get(id) ?? null) : Number(value);
  } catch {
    return memory.get(id) ?? null;
  }
}
export function rememberAdminActivity(id: string, now = Date.now()) {
  memory.set(id, now);
  try { localStorage.setItem(key(id), String(now)); } catch { /* Private storage may be disabled. */ }
}
