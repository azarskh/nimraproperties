import {
  listingApplicationOrigins,
  listingOriginLabel,
  type ListingOrigin,
} from "@/lib/admin-listing-workflow";
import {
  AdminCustomerContact,
  type AdminOwnerContact,
} from "@/components/admin/AdminCustomerContact";
import { OwnerListingAcknowledgement } from "@/components/admin/OwnerListingAcknowledgement";
import { VisitAcknowledgement } from "@/components/admin/VisitAcknowledgement";
import { AdminSharedForms } from "@/components/admin/AdminSharedForms";
import { AdminQuickIntake } from "@/components/admin/AdminQuickIntake";
import { AppointmentFollowups } from "@/components/admin/AppointmentFollowups";
import { ListingUpdates } from "@/components/admin/ListingUpdates";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useAdminRefreshTick } from "@/lib/use-admin-refresh";
import { AdminShell } from "@/components/admin/AdminShell";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";
import { requirementSummary } from "@/lib/concierge";
import { appointmentDay } from "@/lib/appointment-dates";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import {
  RequirementCard,
  EnquiryCard,
  ServiceLineCard,
  PhotoshootCard,
  type Shoot,
} from "@/components/admin/QueueCards";
import {
  loadServiceLines,
  type Requirement,
  type ServiceLine,
} from "@/components/admin/queue-card-model";
import { useVisitOperations } from "@/components/admin/VisitOperations";
import { normalizeWhatsAppRecipient } from "@/lib/concierge";
import { Phone } from "lucide-react";
import { StatusBadge } from "@/components/ui/status-badge";
type ListingApplication = Pick<
  Tables<"seller_applications">,
  | "id"
  | "title"
  | "ref_code"
  | "owner_name"
  | "owner_user_id"
  | "seller_contact_id"
  | "status"
  | "property_id"
  | "created_at"
  | "locality"
> & { owner: AdminOwnerContact | null };
type Visit = Shoot & {
  kind: string;
  buyer: string | null;
  stops: number | null;
  seeker_phone?: string | null;
  owner_phone?: string | null;
  image?: string | null;
  ownerConfirmed?: boolean;
  end?: string | null;
};
export const Route = createFileRoute("/admin/dashboard")({
  head: () => ({ meta: [{ title: "Admin dashboard | Nimra Properties" }] }),
  component: () => (
    <AdminShell>
      <Overview />
    </AdminShell>
  ),
});
function Overview() {
  const { rows: modernVisits, error: modernError } = useVisitOperations();
  const [visitImages, setVisitImages] = useState<Record<string, string>>({});
  useEffect(() => {
    let active = true;
    const paths = [
      ...new Set(
        (modernVisits ?? [])
          .map((item) => item.property_image)
          .filter((path): path is string => !!path && !path.startsWith("https://")),
      ),
    ];
    if (paths.length)
      void supabase.storage
        .from("property-photos")
        .createSignedUrls(paths, 600)
        .then(({ data }) => {
          if (active)
            setVisitImages(
              Object.fromEntries(
                (data ?? []).flatMap((row) =>
                  row.path && row.signedUrl ? [[row.path, row.signedUrl]] : [],
                ),
              ),
            );
        });
    return () => {
      active = false;
    };
  }, [modernVisits]);
  const [applications, setApplications] = useState<ListingApplication[]>();
  const [origins, setOrigins] = useState<Record<string, ListingOrigin>>({});
  const [requirements, setRequirements] = useState<Requirement[]>();
  const [enquiries, setEnquiries] = useState<Tables<"enquiries">[]>();
  const [properties, setProperties] = useState<Record<string, string>>({});
  const [services, setServices] = useState<ServiceLine[]>();
  const [appointments, setAppointments] = useState<Visit[]>();
  const [errors, setErrors] = useState<string[]>([]);
  const refreshTick = useAdminRefreshTick();
  useEffect(() => {
    let active = true;
    setErrors([]);
    const fail = (name: string) => {
      if (active) setErrors((old) => (old.includes(name) ? old : [...old, name]));
    };
    void supabase
      .from("seller_applications")
      .select(
        "id,title,ref_code,owner_name,owner_user_id,seller_contact_id,status,property_id,created_at,locality,owner:seller_contacts!seller_applications_seller_contact_id_fkey(full_name,phone,email)",
      )
      .in("status", [
        "pending_review",
        "under_verification",
        "changes_requested",
        "ready_to_publish",
      ])
      .order("created_at", { ascending: false })
      .limit(5)
      .then(
        ({ data, error }) => {
          if (!active) return;
          if (error) fail("applications");
          else {
            setApplications(data ?? []);
            void listingApplicationOrigins((data ?? []).map((row) => row.id)).then((value) => {
              if (active) setOrigins(value);
            });
          }
        },
        () => fail("applications"),
      );
    void supabase.rpc("admin_concierge_queue").then(
      ({ data, error }) => {
        if (!active) return;
        const result = requirementSummary.array().safeParse(data);
        if (error || !result.success) fail("requirements");
        else setRequirements(result.data);
      },
      () => fail("requirements"),
    );
    void Promise.all([
      supabase
        .from("enquiries")
        .select("*")
        .is("property_id", null)
        .is("property_ref", null)
        .eq("kind", "enquiry")
        .in("status", ["new", "contacted", "qualified"])
        .order("created_at", { ascending: false })
        .limit(100),
      supabase.from("properties").select("ref_code,title,locality"),
    ]).then(
      ([leads, listings]) => {
        if (!active) return;
        if (leads.error || listings.error) fail("enquiries");
        else {
          setEnquiries(leads.data ?? []);
          setProperties(
            Object.fromEntries(
              (listings.data ?? []).map((p) => [
                p.ref_code,
                [p.title, p.locality].filter(Boolean).join(" · "),
              ]),
            ),
          );
        }
      },
      () => fail("enquiries"),
    );
    void loadServiceLines().then(
      (rows) => {
        if (active) setServices(rows);
      },
      () => fail("services"),
    );
    void supabase.rpc("admin_appointment_register").then(
      ({ data, error }) => {
        if (!active) return;
        if (error || !Array.isArray(data)) fail("appointments");
        else setAppointments(data as Visit[]);
      },
      () => fail("appointments"),
    );
    return () => {
      active = false;
    };
  }, [refreshTick]);
  const reqs = requirements?.filter((r) => r.status !== "closed");
  const lines = services?.filter((r) => !["closed", "cancelled"].includes(r.status));
  const shoots = appointments?.filter(
    (r) =>
      r.kind === "shoot" && !["scheduled", "completed", "cancelled", "no_show"].includes(r.status),
  );
  const today = appointmentDay(new Date());
  const allVisits: Visit[] | undefined =
    appointments || modernVisits
      ? [
          ...(appointments ?? []).filter(
            (row) => row.kind === "visit" && !modernVisits?.some((item) => item.id === row.id),
          ),
          ...(modernVisits ?? []).map((item) => ({
            id: item.id,
            reference: item.reference,
            title: item.property_title,
            status: item.status,
            service_status: null,
            start: item.starts_at,
            end: item.ends_at,
            owner: item.owner_name,
            locality: item.locality,
            payment: null,
            created_at: appointments?.find((record) => record.id === item.id)?.created_at ?? "",
            kind: "visit",
            buyer: item.seeker_name,
            stops: null,
            seeker_phone: item.seeker_phone,
            owner_phone: item.owner_phone,
            image: item.property_image?.startsWith("https://")
              ? item.property_image
              : (visitImages[item.property_image ?? ""] ?? null),
            ownerConfirmed: item.owner_access_confirmed,
          })),
        ]
      : undefined;
  const visits = allVisits
    ?.filter(
      (r) =>
        r.kind === "visit" &&
        r.start &&
        r.status === "scheduled" &&
        appointmentDay(new Date(r.start)) >= today,
    )
    .sort((a, b) => Date.parse(a.start!) - Date.parse(b.start!));
  const pending = allVisits
    ?.filter(
      (r) =>
        r.kind === "visit" &&
        !["scheduled", "completed", "cancelled", "no_show", "skipped"].includes(r.status),
    )
    .sort((a, b) => (b.created_at || "").localeCompare(a.created_at || ""))
    .slice(0, 5);
  const modernById = new Map((modernVisits ?? []).map((row) => [row.id, row]));
  function empty<T>(items: T[] | undefined, name: string, errorKey: string) {
    return errors.includes(errorKey) ? (
      <p role="alert" className="p-3 text-sm text-destructive">
        Could not load {name}. Refresh to retry.
      </p>
    ) : !items ? (
      <p role="status" className="p-3 text-sm text-muted-foreground">
        Loading {name}…
      </p>
    ) : items.length === 0 ? (
      <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
        No {name} requiring attention.
      </p>
    ) : null;
  }
  return (
    <div className="space-y-5">
      <header>
        <h1 className="text-3xl font-semibold text-primary">Overview</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Manage your next actions and appointments in one place.
        </p>
      </header>
      <div className="grid items-stretch gap-5 xl:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)]">
        <div className="min-w-0 space-y-5">
          <AdminQuickIntake />
          <section className="rounded-xl border bg-card p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-lg font-semibold text-primary">Latest listing applications</h2>
              <Link to="/admin/applications" className="text-sm text-primary underline">
                View all applications
              </Link>
            </div>
            <p className="mt-1 text-sm text-muted-foreground">
              Recent applications needing review or follow-up.
            </p>
            <div className="mt-3 space-y-3">
              {empty(applications, "listing applications", "applications")}
              {applications?.map((item) => (
                <article key={item.id} className="rounded-lg border p-3 space-y-2">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs text-muted-foreground">
                        {item.ref_code || "Application"} ·{" "}
                        {new Date(item.created_at).toLocaleDateString("en-IN", {
                          timeZone: "Asia/Kolkata",
                          dateStyle: "medium",
                        })}
                      </p>
                      <h3 className="font-semibold text-primary break-words">{item.title}</h3>
                      <p className="text-sm text-muted-foreground">{item.locality}</p>
                      <p className="text-xs text-muted-foreground">
                        {listingOriginLabel(origins[item.id])}
                      </p>
                    </div>
                    <StatusBadge status={item.status} />
                  </div>
                  <AdminCustomerContact
                    name={item.owner?.full_name || item.owner_name}
                    phone={item.owner?.phone}
                    email={item.owner?.email}
                  />
                  <Link
                    to="/admin/applications/$applicationId"
                    params={{ applicationId: item.id }}
                    className="inline-flex min-h-10 items-center text-sm text-primary underline"
                  >
                    Open application
                  </Link>
                  <OwnerListingAcknowledgement
                    compact
                    recordKind="property_application"
                    recordId={item.id}
                    ownerUserId={item.owner_user_id}
                    ownerContactId={item.seller_contact_id}
                    title={item.title}
                    reference={item.ref_code}
                    status={item.status}
                    linkedPropertyId={item.property_id}
                  />
                </article>
              ))}
            </div>
          </section>
          <section className="rounded-xl border bg-card p-4 sm:p-5">
            <div className="flex flex-wrap justify-between items-center gap-2">
              <h2 className="text-lg font-semibold text-primary">Requires attention</h2>
              <Link to="/admin/notifications" className="text-sm text-primary underline">
                All notifications
              </Link>
            </div>
            <Tabs defaultValue="requirements" className="mt-3">
              <TabsList className="flex h-auto w-full flex-wrap justify-start gap-1 bg-secondary p-1">
                {["Requirements", "Contact messages", "Service requests", "Photoshoots"].map(
                  (label, i) => (
                    <TabsTrigger
                      className="min-h-10 whitespace-normal"
                      key={label}
                      value={(["requirements", "enquiries", "services", "shoots"] as const)[i]!}
                    >
                      {label}{" "}
                      <span className="ml-1 rounded-md bg-background/80 px-1.5 text-xs">
                        {[reqs?.length, enquiries?.length, lines?.length, shoots?.length][i] ?? "–"}
                      </span>
                    </TabsTrigger>
                  ),
                )}
              </TabsList>
              <TabsContent value="requirements" className="space-y-3">
                {empty(reqs, "requirements", "requirements")}
                {reqs?.slice(0, 5).map((item) => (
                  <RequirementCard key={item.id} item={item} />
                ))}
                <Button variant="outline" asChild>
                  <Link to="/admin/requirements">View all requirements</Link>
                </Button>
              </TabsContent>
              <TabsContent value="enquiries" className="space-y-3">
                {empty(enquiries, "enquiries", "enquiries")}
                {enquiries?.slice(0, 5).map((item) => (
                  <EnquiryCard
                    key={item.id}
                    item={item}
                    property={properties[item.property_ref ?? ""]}
                  />
                ))}
                <Button variant="outline" asChild>
                  <Link to="/admin/enquiries">View all contact messages</Link>
                </Button>
              </TabsContent>
              <TabsContent value="services" className="space-y-3">
                {empty(lines, "service requests", "services")}
                {lines?.slice(0, 5).map((item) => (
                  <ServiceLineCard key={item.id} item={item} />
                ))}
                <Button variant="outline" asChild>
                  <Link to="/admin/service-requests">View all service requests</Link>
                </Button>
              </TabsContent>
              <TabsContent value="shoots" className="space-y-3">
                {empty(shoots, "photoshoots", "appointments")}
                {shoots?.slice(0, 5).map((item) => (
                  <PhotoshootCard key={item.id} item={item} />
                ))}
                <Button variant="outline" asChild>
                  <Link to="/admin/photoshoots">View all photoshoots</Link>
                </Button>
              </TabsContent>
            </Tabs>
          </section>
          <AdminSharedForms />
          <details className="rounded-xl border bg-card p-4">
            <summary className="cursor-pointer text-sm font-semibold text-primary">
              Listing reviews and follow-ups
            </summary>
            <ListingUpdates compact />
            <AppointmentFollowups />
          </details>
        </div>
        <section className="min-w-0 rounded-xl border bg-card p-4 sm:p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-lg font-semibold text-primary">Site Visits</h2>
            <Link
              to="/admin/visits"
              search={{ period: "all", from: "", to: "", tab: "schedule" }}
              className="text-sm text-primary underline"
            >
              View all
            </Link>
          </div>
          {modernError && (
            <p role="alert" className="text-xs text-destructive">
              New visit records could not load; available older records are shown.
            </p>
          )}
          {errors.includes("appointments") && !allVisits ? (
            <p role="alert" className="text-destructive text-sm">
              Visits could not load. Refresh to retry.
            </p>
          ) : !visits ? (
            <p role="status">Loading visits…</p>
          ) : (
            <>
              {pending && (
                <>
                  <h3 className="border-t pt-4 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    Latest visit requests needing action
                  </h3>
                  {pending.length === 0 && (
                    <p className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">
                      No pending visit requests.
                    </p>
                  )}
                  {pending.map((item) => (
                    <article key={item.id} className="rounded-lg border p-3 space-y-2">
                      <h4 className="font-semibold">{item.title || "Guided visit"}</h4>
                      {item.start && (
                        <p className="text-sm text-muted-foreground">
                          {new Date(item.start).toLocaleString("en-IN", {
                            timeZone: "Asia/Kolkata",
                            dateStyle: "medium",
                            timeStyle: "short",
                          })}
                          {item.end &&
                            " – " +
                              new Date(item.end).toLocaleTimeString("en-IN", {
                                timeZone: "Asia/Kolkata",
                                hour: "numeric",
                                minute: "2-digit",
                              })}{" "}
                          IST
                        </p>
                      )}
                      <p className="text-sm text-muted-foreground">
                        {[item.reference, item.buyer, item.locality].filter(Boolean).join(" · ")}
                      </p>
                      <div className="flex justify-between items-center gap-2">
                        <StatusBadge status={item.status} />
                        <Button size="sm" asChild>
                          <Link to="/admin/visits/$visitId" params={{ visitId: item.id }}>
                            {item.status === "requested"
                              ? "Review request"
                              : item.ownerConfirmed === false
                                ? "Confirm with Owner"
                                : "Review schedule"}
                          </Link>
                        </Button>
                      </div>
                      {modernById.has(item.id) && (
                        <VisitAcknowledgement compact row={modernById.get(item.id)!} />
                      )}
                    </article>
                  ))}
                </>
              )}

              <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Today and upcoming · IST
              </h3>
              {!visits.length && (
                <p className="rounded-lg border border-dashed p-6 text-sm text-muted-foreground">
                  No scheduled visits today or upcoming.
                </p>
              )}
              {visits.map((item, i) => (
                <div key={item.id} className="space-y-3">
                  {(i === 0 ||
                    appointmentDay(new Date(visits[i - 1]!.start!)) !==
                      appointmentDay(new Date(item.start!))) && (
                    <h3 className="border-t pt-3 text-sm font-semibold text-primary">
                      {appointmentDay(new Date(item.start!)) === today ? "Today · " : ""}
                      {new Date(item.start!).toLocaleDateString("en-IN", {
                        timeZone: "Asia/Kolkata",
                        dateStyle: "full",
                      })}
                    </h3>
                  )}
                  <article key={item.id} className="rounded-lg border p-3 space-y-2">
                    <p className="text-sm font-medium text-primary">
                      {new Date(item.start!).toLocaleTimeString("en-IN", {
                        timeZone: "Asia/Kolkata",
                        hour: "numeric",
                        minute: "2-digit",
                      })}
                      {item.end &&
                        " – " +
                          new Date(item.end).toLocaleTimeString("en-IN", {
                            timeZone: "Asia/Kolkata",
                            hour: "numeric",
                            minute: "2-digit",
                          })}
                    </p>
                    <div className="flex items-center gap-3">
                      {item.image && (
                        <img
                          alt=""
                          src={item.image}
                          className="size-14 rounded-md object-cover"
                          loading="lazy"
                        />
                      )}
                      <h4 className="font-semibold">{item.title || "Guided visit"}</h4>
                    </div>
                    <p className="text-sm text-muted-foreground">
                      {[item.reference, item.locality].filter(Boolean).join(" · ")}
                    </p>
                    <div className="grid grid-cols-2 gap-2 text-sm">
                      <div>
                        <p className="text-xs text-muted-foreground">Seeker</p>
                        {item.buyer || "Not recorded"}{" "}
                        {normalizeWhatsAppRecipient(item.seeker_phone ?? "") && (
                          <a
                            href={"tel:" + normalizeWhatsAppRecipient(item.seeker_phone ?? "")}
                            aria-label="Call Seeker"
                            className="inline-flex align-middle p-1 text-primary"
                          >
                            <Phone className="size-4" />
                          </a>
                        )}
                      </div>
                      <div>
                        <p className="text-xs text-muted-foreground">Owner</p>
                        {item.owner || "See visit details"}{" "}
                        {normalizeWhatsAppRecipient(item.owner_phone ?? "") && (
                          <a
                            href={"tel:" + normalizeWhatsAppRecipient(item.owner_phone ?? "")}
                            aria-label="Call Owner"
                            className="inline-flex align-middle p-1 text-primary"
                          >
                            <Phone className="size-4" />
                          </a>
                        )}
                      </div>
                    </div>
                    <div className="flex justify-between items-center gap-2">
                      <StatusBadge status={item.status} />
                      <Button size="sm" variant="outline" asChild>
                        <Link to="/admin/visits/$visitId" params={{ visitId: item.id }}>
                          Open visit
                        </Link>
                      </Button>
                    </div>
                    {modernById.has(item.id) && (
                      <VisitAcknowledgement compact row={modernById.get(item.id)!} />
                    )}
                  </article>
                </div>
              ))}
            </>
          )}
        </section>
      </div>
    </div>
  );
}
