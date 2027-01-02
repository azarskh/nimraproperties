import { customerRoleFor, rememberCustomerPortal, calendarItemsForPortal } from "@/lib/customer-access";
import { AccountConciergeRequests } from "@/components/concierge/AccountConciergeRequests";
import { SeekerBrokerage } from "@/components/SeekerBrokerage";
import { SeekerDock } from "@/components/ui/customer-dock";
import { StatusBadge } from "@/components/ui/status-badge";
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
  validateSearch: (
    s,
  ): {
    section?: string | undefined;
    appointment?: string | undefined;
    enquiry?: string | undefined;
  } => ({
    section: typeof s["section"] === "string" ? s["section"] : undefined,
    appointment: typeof s["appointment"] === "string" ? s["appointment"] : undefined,
    enquiry:
      typeof s["enquiry"] === "string" && /^[a-f0-9-]{36}$/i.test(s["enquiry"])
        ? s["enquiry"]
        : undefined,
  }),
  component: Dashboard,
  head: () => ({ meta: [{ title: "Seeker dashboard | Nimra Properties" }] }),
});
async function loadEnquiryHistory() {
  const result = await supabase.rpc("seeker_enquiry_history");
  if (result.error?.code !== "PGRST202") return result;
  // During the schema cutover, the existing projection still exposes only the Seeker's own records.
  const legacy = await supabase.rpc("my_enquiries");
  return { error: legacy.error, data: legacy.data?.map((item) => ({ ...item, reference: null })) };
}

type SeekerVisit = {
  id: string;
  status: string;
  kind: string;
  start: string | null;
  buyerConfirmed?: string | null;
};

function Dashboard() {
  const { section, appointment, enquiry } = Route.useSearch();
  const home = !["profile", "password", "visits", "enquiries", "brokerage"].includes(section || "");
  const { ids, rename } = useSaved();
  const [profile, set] = useState<Tables<"buyer_profiles"> | null>(null),
    [leads, history] = useState<
      Database["public"]["Functions"]["seeker_enquiry_history"]["Returns"]
    >([]),
    [visits, setVisits] = useState<SeekerVisit[]>([]);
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
      const kind = await customerRoleFor("buyer");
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
        await navigate({ to: kind.data === "admin" ? "/admin/dashboard" : "/buyer/login" });
        return;
      }
      rememberCustomerPortal(user.id,"buyer");
      const [p, l, appointments] = await Promise.all([
        supabase.from("buyer_profiles").select("*").eq("user_id", user.id).single(),
        loadEnquiryHistory(),
        calendarItemsForPortal("buyer"),
      ]);
      if (!active) return;
      if (p.error || l.error || !l.data) {
        fail(true);
        return;
      }
      set(p.data);
      history(l.data);
      if (!appointments.error)
        setVisits(
          ((appointments.data ?? []) as SeekerVisit[]).filter((item) => item.kind === "visit"),
        );
    }
    void load();
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      if (
        event === "SIGNED_OUT" ||
        (event === "SIGNED_IN" && currentId && session?.user.id !== currentId)
      ) {
        set(null);
        history([]);
        setVisits([]);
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
  const proposal = visits.find(
    (item) =>
      item.start &&
      !item.buyerConfirmed &&
      ["proposed", "awaiting_confirmation"].includes(item.status),
  );
  const upcoming = visits
    .filter(
      (item) => item.status === "scheduled" && item.start && Date.parse(item.start) > Date.now(),
    )
    .sort((a, b) => Date.parse(a.start ?? "") - Date.parse(b.start ?? ""))[0];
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
                  ? appointment
                    ? "Site Visit Details"
                    : "My Site Visits"
                  : section === "enquiries"
                    ? enquiry
                      ? "Enquiry details"
                      : "Past enquiries"
                    : section === "brokerage"
                      ? "My Brokerage"
                      : section === "profile"
                        ? "My Profile"
                        : "Change Password"}
          </h1>
          {locked ? (
            <Button variant="outline" onClick={signOut}>
              Sign out
            </Button>
          ) : home ? (
            <Button asChild>
              <Link to="/properties">Browse Properties</Link>
            </Button>
          ) : null}
        </header>
        {profile && !locked && section === "brokerage" && <SeekerBrokerage />}
        {profile && !locked && section === "visits" && (
          <>
            {appointment && (
              <Link to="/buyer/dashboard" search={{ section: "visits" }}>
                Back to My Site Visits
              </Link>
            )}
            <Appointments
              role="buyer"
              kind="visit"
              focusId={appointment}
              detailLink={(id) => (
                <Link
                  className="font-medium text-primary underline"
                  to="/buyer/dashboard"
                  search={{ section: "visits", appointment: id }}
                >
                  View visit details
                </Link>
              )}
            />
          </>
        )}
        {failed && <p role="alert">Unable to load your account. Refresh or sign in again.</p>}
        {!locked && !profile && !failed && <p>Loading account…</p>}
        {profile && !locked && (home || section === "enquiries") && (
          <>
            {home && (
              <section>
                <AccountConciergeRequests />
                {(proposal || upcoming) && (
                  <div className="mb-5 grid gap-3 sm:grid-cols-2">
                    {proposal && (
                      <Link
                        to="/buyer/dashboard"
                        search={{ section: "visits", appointment: proposal.id }}
                        className="rounded-xl border border-gold/40 bg-gold-soft/40 p-4 font-medium text-primary"
                      >
                        Check visit progress
                      </Link>
                    )}
                    {upcoming?.start && (
                      <Link
                        to="/buyer/dashboard"
                        search={{ section: "visits", appointment: upcoming.id }}
                        className="rounded-xl border bg-card p-4 text-primary"
                      >
                        <strong className="block">Next confirmed visit</strong>
                        <span className="text-sm">
                          {new Intl.DateTimeFormat("en-IN", {
                            dateStyle: "medium",
                            timeStyle: "short",
                            timeZone: "Asia/Kolkata",
                          }).format(new Date(upcoming.start))}{" "}
                          IST
                        </span>
                      </Link>
                    )}
                  </div>
                )}
                <div className="mb-7 grid gap-4 sm:grid-cols-3">
                  {[
                    ["Saved properties", ids.length],
                    ...(leads.length ? [["Past enquiries", leads.length] as const] : []),
                    ["Site visits", visits.length],
                  ].map(([title, n], i) => (
                    <Link
                      key={title}
                      to={i ? "/buyer/dashboard" : "/saved"}
                      search={i ? { section: title === "Past enquiries" ? "enquiries" : "visits" } : {}}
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
              {home && leads.length>0 && <h2 className="mb-4 text-xl font-semibold">Past enquiries</h2>}
              {enquiry && (
                <Link
                  to="/buyer/dashboard"
                  search={{ section: "enquiries" }}
                  className="mb-4 inline-flex text-sm font-medium text-primary underline"
                >
                  Back to past enquiries
                </Link>
              )}
              {enquiry && !leads.some((lead) => lead.id === enquiry) && (
                <p>We couldn’t find this enquiry in your account.</p>
              )}
              {!home && !leads.length && (
                <p>
                  No enquiries yet.{" "}
                  <Link className="underline" to="/properties">
                    Browse listings
                  </Link>
                </p>
              )}
              {(enquiry
                ? leads.filter((lead) => lead.id === enquiry)
                : leads.slice(0, home ? 3 : undefined)
              ).map((l) => (
                <article key={l.id} className="mb-3 space-y-2 rounded-xl border bg-card p-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    {l.reference && (
                      <span className="text-sm font-medium text-muted-foreground">
                        {l.reference}
                      </span>
                    )}
                    <StatusBadge status={l.status} />
                  </div>
                  <h3 className="font-semibold text-primary">
                    {[l.property_ref, l.title].filter(Boolean).join(" · ") || "General enquiry"}
                  </h3>
                  <p className="text-sm text-muted-foreground">
                    {new Date(l.created_at).toLocaleDateString("en-IN", {
                      timeZone: "Asia/Kolkata",
                      dateStyle: "medium",
                    })}{" "}
                    · {l.kind === "interest" ? "Property interest" : "Enquiry"}
                  </p>
                  {enquiry ? (
                    <p className="whitespace-pre-wrap break-words">
                      {l.message || "No message was included."}
                    </p>
                  ) : (
                    <Link
                      to="/buyer/dashboard"
                      search={{ section: "enquiries", enquiry: l.id }}
                      className="inline-flex min-h-9 items-center text-sm font-medium text-primary underline"
                    >
                      View details
                      <span className="sr-only"> for {l.reference ?? l.title ?? "enquiry"}</span>
                    </Link>
                  )}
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
              <p className="break-all text-sm">{profile.email} · Not independently verified</p>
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
      {profile && !locked && (
        <div className="pb-16 md:pb-0">
          <SeekerDock section={section} />
        </div>
      )}
    </PublicLayout>
  );
}
