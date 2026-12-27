import { Appointments } from "@/components/Appointments";
import { createFileRoute, useNavigate, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { PublicLayout } from "@/components/public/PublicLayout";
import { SavedList } from "@/components/public/Saved";
import { useSaved } from "@/components/public/saved-context";
import { PasswordInput } from "@/components/auth/PasswordInput";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { authMessage, phoneField } from "@/lib/seller-auth";
import { supabase } from "@/integrations/supabase/client";
import type { Database, Tables } from "@/integrations/supabase/types";
import { toast } from "sonner";
export const Route = createFileRoute("/buyer/dashboard")({
  validateSearch: (s): { section?: string | undefined } => ({
    section: typeof s["section"] === "string" ? s["section"] : undefined,
  }),
  component: Dashboard,
  head: () => ({ meta: [{ title: "Buyer dashboard | Nimra Properties" }] }),
});
function Dashboard() {
  const { section } = Route.useSearch();
  const home = !["profile", "password", "visits", "enquiries"].includes(section || "");
  const { ids, rename } = useSaved();
  const [profile, set] = useState<Tables<"buyer_profiles"> | null>(null),
    [leads, history] = useState<Database["public"]["Functions"]["my_enquiries"]["Returns"]>([]);
  const [locked, lock] = useState(false),
    [busy, wait] = useState(false),
    [failed, fail] = useState(false);
  const navigate = useNavigate();
  const currentId = profile?.user_id;
  useEffect(() => {
    let active = true;
    async function load() {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!active) return;
      if (!user) {
        await navigate({ to: "/buyer/login" });
        return;
      }
      const kind = await supabase.rpc("customer_kind");
      if (!active) return;
      if (kind.error) {
        fail(true);
        return;
      }
      if (kind.data === "locked") {
        lock(true);
        return;
      }
      if (kind.data === "guest") {
        fail(true);
        return;
      }
      if (kind.data !== "buyer") {
        await navigate({ to: kind.data === "admin" ? "/admin/dashboard" : "/seller/dashboard" });
        return;
      }
      const [p, l] = await Promise.all([
        supabase.from("buyer_profiles").select("*").eq("user_id", user.id).single(),
        supabase.rpc("my_enquiries"),
      ]);
      if (!active) return;
      if (p.error || l.error) {
        fail(true);
        return;
      }
      set(p.data);
      history(l.data);
    }
    void load();
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      if (
        event === "SIGNED_OUT" ||
        (event === "SIGNED_IN" && currentId && session?.user.id !== currentId)
      ) {
        set(null);
        history([]);
        void navigate({ to: "/buyer/login" });
      }
    });
    return () => {
      active = false;
      data.subscription.unsubscribe();
    };
  }, [navigate, currentId]);
  async function signOut() {
    await supabase.auth.signOut({ scope: "local" });
    await navigate({ to: "/buyer/login" });
  }
  return (
    <PublicLayout>
      <div className="mx-auto max-w-6xl space-y-8 px-4 py-10">
        <header className="flex flex-wrap items-center justify-between gap-4">
          <h1 className="text-3xl font-semibold text-primary">
            {locked
              ? "Change temporary password"
              : home
                ? profile
                  ? "Welcome, " + profile.full_name
                  : "My Dashboard"
                : section === "visits"
                  ? "Appointments"
                  : section === "enquiries"
                    ? "My Enquiries"
                    : section === "profile"
                      ? "My Profile"
                      : "Change Password"}
          </h1>
          {locked ? (
            <Button variant="outline" onClick={signOut}>
              Sign out
            </Button>
          ) : (
            <Button asChild>
              <Link to="/properties">Browse Properties</Link>
            </Button>
          )}
        </header>
        {profile && !locked && section === "visits" && <Appointments role="buyer" />}
        {failed && <p role="alert">Unable to load your account. Refresh or sign in again.</p>}
        {!locked && !profile && !failed && <p>Loading account…</p>}
        {profile && !locked && (home || section === "enquiries") && (
          <>
            {home && (
              <section>
                <div className="mb-7 grid grid-cols-2 gap-4">
                  {[
                    ["Saved properties", ids.length],
                    ["Enquiries", leads.length],
                  ].map(([title, n], i) => (
                    <Link
                      key={title}
                      to={i ? "/buyer/dashboard" : "/saved"}
                      search={i ? { section: "enquiries" } : {}}
                      className="rounded-xl border bg-card p-5 text-primary"
                    >
                      {title}
                      <strong className="block text-3xl">{n}</strong>
                    </Link>
                  ))}
                </div>
                <h2 className="mb-4 text-xl font-semibold">Saved properties</h2>
                <SavedList limit={3} />
              </section>
            )}
            <section>
              <h2 className="mb-4 text-xl font-semibold">
                {home ? "Recent enquiries" : "My enquiries"}
              </h2>
              {!leads.length && (
                <p>
                  No enquiries yet.{" "}
                  <Link className="underline" to="/properties">
                    Browse listings
                  </Link>
                </p>
              )}
              {leads.slice(0, home ? 3 : undefined).map((l) => (
                <article key={l.id} className="mb-2 rounded-xl border bg-card p-4">
                  <span className="float-right rounded bg-secondary px-2 capitalize">
                    {l.status}
                  </span>
                  <strong>
                    {[l.property_ref, l.title].filter(Boolean).join(" · ") || "General enquiry"}
                  </strong>
                  <p className="text-sm">
                    {new Date(l.created_at).toLocaleDateString()} · {l.kind}
                  </p>
                  <p>{l.message}</p>
                </article>
              ))}
            </section>
          </>
        )}
        <div className="grid gap-5 md:grid-cols-2">
          {profile && !locked && section === "profile" && (
            <form
              className="grid gap-3 rounded-xl border bg-card p-5"
              onSubmit={async (e) => {
                e.preventDefault();
                if (busy) return;
                const f = new FormData(e.currentTarget),
                  phone = phoneField.safeParse(f.get("phone")),
                  full_name = String(f.get("name")).trim();
                if (!phone.success || full_name.length < 2)
                  return void toast.error("Enter a valid name and mobile number.");
                wait(true);
                const result = await supabase
                  .from("buyer_profiles")
                  .update({ full_name, phone: phone.data })
                  .eq("user_id", profile.user_id)
                  .select()
                  .single();
                wait(false);
                if (result.error) toast.error("Unable to save profile.");
                else {
                  set(result.data);
                  rename(result.data.full_name);
                  toast.success("Profile updated.");
                }
              }}
            >
              <h2 className="text-lg font-semibold">My profile</h2>
              <p className="break-all text-sm">{profile.email} · Unverified</p>
              <label>
                Full name
                <Input required name="name" maxLength={100} defaultValue={profile.full_name} />
              </label>
              <label>
                Phone (unverified)
                <Input required name="phone" defaultValue={profile.phone} />
              </label>
              <Button disabled={busy}>Save profile</Button>
            </form>
          )}
          {(locked || (profile && section === "password")) && (
            <form
              className="grid gap-3 rounded-xl border bg-card p-5"
              onSubmit={async (e) => {
                e.preventDefault();
                if (busy) return;
                const form = e.currentTarget,
                  f = new FormData(form),
                  password = String(f.get("new"));
                if (password !== f.get("confirm"))
                  return void toast.error("Passwords do not match.");
                wait(true);
                try {
                  const { error } = await supabase.auth.updateUser({ password });
                  if (error) throw error;
                  form.reset();
                  toast.success("Password updated. Sign in again.");
                  await signOut();
                } catch (err) {
                  toast.error(authMessage(err, "Could not update your password."));
                } finally {
                  wait(false);
                }
              }}
            >
              <h2 className="text-lg font-semibold">Change password</h2>
              <p className="text-sm">Use at least 12 characters.</p>
              {["new", "confirm"].map((k) => (
                <div key={k}>
                  <label htmlFor={k}>{k === "new" ? "New password" : "Confirm password"}</label>
                  <PasswordInput
                    name={k}
                    id={k}
                    label={k + " password"}
                    minLength={12}
                    required
                    autoComplete="new-password"
                  />
                </div>
              ))}
              <Button disabled={busy}>Change password</Button>
            </form>
          )}
        </div>
      </div>
    </PublicLayout>
  );
}
