import { customerWhatsAppRecipient } from "@/lib/customer-acknowledgement";
import {
  cancellationSchema,
  groupLabel,
  panelTitle,
  serviceGroup,
  displayServiceStatus,
  serviceStatusTone,
  nextServiceAction,
  lineMenu,
  type CancellationState,
  type LineAction,
} from "@/lib/service-detail-workflow";
import { ArrowLeft, FileText, MoreHorizontal, Settings2 } from "lucide-react";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from "@/components/ui/sheet";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
} from "@/components/ui/dropdown-menu";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { StatusBadge } from "@/components/ui/status-badge";
import type { ServiceQuoteLine } from "@/lib/service-quotes";
import { ServiceCancellationReview } from "@/components/concierge/ServiceCancellationReview";
import { AdminTermsAudit } from "@/components/admin/AdminTermsAudit";
import {
  ServiceQuotationDocument,
  ServiceDocumentActions,
  ServiceOutcomeDocuments,
} from "@/components/concierge/ServiceQuotationDocument";
import { serviceDate } from "@/lib/service-document";
import { AdminContactActions } from "@/components/admin/AdminContactActions";
import { ServiceQuoteShare } from "@/components/admin/ServiceQuoteShare";
import { QuoteWhatsAppAction } from "@/components/admin/QuoteWhatsAppAction";
import {
  offeredServiceQuotes,
  serviceQuoteCurrency,
  serviceQuoteMessage,
  serviceQuoteReference,
} from "@/lib/service-quotes";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { z } from "zod";
import { Appointments } from "@/components/Appointments";
import { ConciergeServicePayment } from "@/components/concierge/ConciergeServicePayment";
import { AdminShell } from "@/components/admin/AdminShell";

import { serviceQueueEntry, serviceRecord, whatsappDraft } from "@/lib/concierge";
import { productionOrigin } from "@/lib/production-url";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";

export const Route = createFileRoute("/admin/service-requests/$requestId")({
  component: AdminService,
});

function AdminService() {
  const { requestId } = Route.useParams();
  return (
    <AdminShell>
      <RequestWorkspace key={requestId} request={requestId} />
    </AdminShell>
  );
}

function RequestWorkspace({ request }: { request: string }) {
  const [record, setRecord] = useState<z.infer<typeof serviceRecord> | null>();
  const [customer, setCustomer] = useState<z.infer<typeof serviceQueueEntry>>();
  const [notice, setNotice] = useState<{ error: boolean; text: string }>();
  const [trackingLink, setTrackingLink] = useState<{ url: string; expiresAt: number }>();
  const trackingRef = useRef<{ url: string; expiresAt: number } | null>(null);
  const pendingLink = useRef<Promise<string> | null>(null);
  const [linkBusy, setLinkBusy] = useState(false);
  const link = trackingLink && trackingLink.expiresAt > Date.now() + 30000 ? trackingLink.url : "";
  const [busy, setBusy] = useState(false);
  const [revision, refresh] = useState(0);
  useEffect(() => {
    let active = true;
    void Promise.all([
      supabase.rpc("open_concierge_service", { request }),
      supabase.rpc("admin_concierge_service_queue"),
    ]).then(
      ([detail, queue]) => {
        if (!active) return;
        const parsed = serviceRecord.safeParse(detail.data);
        setRecord(parsed.success ? parsed.data : null);
        const contacts = serviceQueueEntry.array().safeParse(queue.data);
        setCustomer(
          (parsed.success && parsed.data.admin_contact) ||
            (contacts.success ? contacts.data.find((item) => item.id === request) : undefined),
        );
      },
      () => {
        if (active) setRecord(null);
      },
    );
    return () => {
      active = false;
    };
  }, [request, revision]);
  function rememberTrackingLink(token: string, expiresAt: number) {
    if (!/^[0-9a-f]{64}$/.test(token) || !Number.isFinite(expiresAt) || expiresAt <= Date.now())
      throw Error("The private tracking link could not be prepared. Try again.");
    const result = {
      url: new URL("/service-status/" + encodeURIComponent(request) + "#" + token, productionOrigin)
        .href,
      expiresAt,
    };
    trackingRef.current = result;
    setTrackingLink(result);
    return result.url;
  }
  function ensurePrivateLink(): Promise<string> {
    if (!customer?.verified_at)
      return Promise.reject(
        new Error("Verify the contact first before sharing a private tracking link."),
      );
    const current = trackingRef.current;
    if (current && current.expiresAt > Date.now() + 30000) return Promise.resolve(current.url);
    if (pendingLink.current) return pendingLink.current;
    setLinkBusy(true);
    const promise = (async () => {
      try {
        const result = await supabase.rpc("admin_issue_concierge_service_link", { request });
        if (result.error) {
          if (result.error.message.startsWith("Too many active private links"))
            throw Error(
              "The service request has reached its private link limit. Use Replace all private links above only if previously shared links can stop working.",
            );
          throw Error(
            "Could not prepare the private tracking link. Verify the contact or try again.",
          );
        }
        const parsed = z
          .object({ token: z.string(), expires_at: z.string() })
          .safeParse(result.data);
        if (!parsed.success)
          throw Error("The private tracking link could not be prepared. Try again.");
        return rememberTrackingLink(parsed.data.token, Date.parse(parsed.data.expires_at));
      } finally {
        pendingLink.current = null;
        setLinkBusy(false);
      }
    })();
    pendingLink.current = promise;
    return promise;
  }
  async function mutation(action: () => PromiseLike<{ error: unknown }>, message: string) {
    if (busy) return false;
    setBusy(true);
    setNotice(undefined);
    try {
      const { error } = await action();
      if (error) {
        setNotice({
          error: true,
          text: "Could not save. Check the current request and verification status.",
        });
        return false;
      } else {
        setNotice({ error: false, text: message });
        refresh((value) => value + 1);
        return true;
      }
    } catch {
      setNotice({ error: true, text: "The connection was interrupted. Refresh before retrying." });
      return false;
    } finally {
      setBusy(false);
    }
  }
  const recipient = customerWhatsAppRecipient(customer?.phone ?? "");
  const acknowledgement = customer
    ? `Hello ${customer.full_name}, Nimra Properties has received your service request (${customer.reference}). We are reviewing your requirements and will share your quotation shortly. Thank you!`
    : "";
  const draft =
    link && customer?.verified_at && recipient
      ? whatsappDraft(recipient, `${acknowledgement} You can track your request here: ${link}`)
      : null;
  const [requestPanel, setRequestPanel] = useState<"contact" | "quotes" | "audit" | null>(null);
  const [linePanel, setLinePanel] = useState<{ id: string; action: LineAction } | null>(null);
  const [cancellation, setCancellation] = useState<Record<string, CancellationState>>({});
  const [propertyResolution, setPropertyResolution] = useState<
    "loading" | "resolved" | "unavailable"
  >("loading");
  const [propertyLinks, setPropertyLinks] = useState<
    Record<string, { id: string; title: string; owner_name: string | null }>
  >({});
  useEffect(() => {
    if (!record) return;
    let active = true;
    const accepted = record.lines.filter((x) => x.quote?.status === "accepted");
    void Promise.all(
      accepted.map(async (line) => {
        const result = await (
          supabase.rpc.bind(supabase) as unknown as (
            name: string,
            args: Record<string, unknown>,
          ) => PromiseLike<{ data: unknown; error: unknown }>
        )("service_cancellation_status", { line: line.id, token: null });
        const parsed = cancellationSchema.safeParse(result.data);
        return [line.id, parsed.success ? parsed.data : undefined] as const;
      }),
    ).then(
      (rows) => {
        if (active)
          setCancellation(
            Object.fromEntries(
              rows.filter((row): row is readonly [string, CancellationState] => Boolean(row[1])),
            ),
          );
      },
      () => {},
    );
    void Promise.all(
      record.lines.map(async (line) => {
        const result = await supabase.rpc("owner_service_records", { appointment: line.id });
        const parsed = z
          .array(
            z.object({
              id: z.string(),
              concierge_request_id: z.string().nullable(),
              property_id: z.string().nullable().optional(),
            }),
          )
          .safeParse(result.data);
        const service =
          !result.error && parsed.success
            ? parsed.data.find((x) => x.id === line.id && x.concierge_request_id === request)
            : undefined;
        return {
          line: line.id,
          property: service?.property_id ?? null,
          resolved: Boolean(service),
        };
      }),
    ).then(
      async (rows) => {
        const ids = [...new Set(rows.flatMap((x) => (x.property ? [x.property] : [])))];
        if (!ids.length) {
          if (active) {
            setPropertyLinks({});
            setPropertyResolution(rows.every((x) => x.resolved) ? "resolved" : "unavailable");
          }
          return;
        }
        const result = await supabase
          .from("properties")
          .select("id,title,owner_name")
          .in("id", ids);
        if (!active) return;
        if (result.error) {
          setPropertyResolution("unavailable");
          return;
        }
        const properties = new Map((result.data ?? []).map((p) => [p.id, p]));
        setPropertyResolution(ids.every((id) => properties.has(id)) ? "resolved" : "unavailable");
        setPropertyLinks(
          Object.fromEntries(
            rows.flatMap((x) => {
              const property = x.property ? properties.get(x.property) : undefined;
              return property ? [[x.line, property]] : [];
            }),
          ),
        );
      },
      () => {
        if (active) setPropertyResolution("unavailable");
      },
    );
    return () => {
      active = false;
    };
  }, [record, request, revision]);
  const selectedLine = record?.lines.find((line) => line.id === linePanel?.id);
  const activeProperties = [
    ...new Map(Object.values(propertyLinks).map((p) => [p.id, p])).values(),
  ];
  const showPanel = (line: ServiceQuoteLine, action: LineAction) =>
    setLinePanel({ id: line.id, action });
  const openRequestPanel = (panel: "contact" | "quotes" | "audit") => {
    setLinePanel(null);
    setRequestPanel(panel);
  };
  const sharedMessage = (line: ServiceQuoteLine, privateLink?: string) =>
    record && customer
      ? serviceQuoteMessage({
          record,
          lines: offeredServiceQuotes(record).filter((x) => x.id === line.id),
          customerName: customer.full_name,
          verified: Boolean(customer.verified_at),
          ...(privateLink ? { privateLink } : {}),
        })
      : "";
  const noticeText = notice && (
    <p
      className={notice.error ? "text-sm text-destructive" : "text-sm text-primary"}
      role={notice.error ? "alert" : "status"}
    >
      {notice.text}
    </p>
  );
  return (
    <div className="space-y-5 min-w-0">
      <Link
        to="/admin/service-requests"
        className="inline-flex items-center gap-2 text-sm text-primary hover:underline"
      >
        <ArrowLeft className="size-4" />
        All service requests
      </Link>
      {record === null ? (
        <p role="alert">This request could not be opened.</p>
      ) : !record ? (
        <p role="status">Loading service request.</p>
      ) : (
        <>
          <header className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                Service request · {record.reference}
              </p>
              <h1 className="mt-1 text-3xl font-semibold tracking-tight text-primary">
                {activeProperties.length === 1
                  ? activeProperties[0]!.title
                  : (customer?.application_title ??
                    customer?.full_name ??
                    record.requester?.name ??
                    "Service request")}
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">{record.location}</p>
            </div>
            <Button variant="outline" onClick={() => openRequestPanel("contact")}>
              <Settings2 className="size-4" />
              Request details
            </Button>
          </header>
          <section className="rounded-xl border bg-card p-4 sm:p-5">
            <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 text-sm">
              <div>
                <dt className="text-xs font-medium text-muted-foreground">Requested by</dt>
                <dd className="mt-1 font-medium break-words">
                  {customer?.full_name ?? record.requester?.name ?? "Contact not available"}
                </dd>
                {customer?.phone && (
                  <div className="mt-1">
                    <AdminContactActions
                      phone={customer.phone}
                      showNumber={false}
                      path="/request-service"
                      message={acknowledgement}
                    />
                  </div>
                )}
              </div>
              <div>
                <dt className="text-xs font-medium text-muted-foreground">Property</dt>
                <dd className="mt-1">
                  {activeProperties.length ? (
                    activeProperties.map((p) => (
                      <div key={p.id}>
                        <Link
                          className="font-medium text-primary underline"
                          to="/admin/properties/$propertyId"
                          params={{ propertyId: p.id }}
                        >
                          {p.title}
                        </Link>
                        {p.owner_name && (
                          <p className="text-xs text-muted-foreground">Owner: {p.owner_name}</p>
                        )}
                      </div>
                    ))
                  ) : customer?.application_id ? (
                    <div>
                      <Link
                        to="/admin/applications/$applicationId"
                        params={{ applicationId: customer.application_id }}
                        className="font-medium text-primary underline"
                      >
                        {customer.application_title ?? "Pending property submission"}
                      </Link>
                      <p className="text-xs text-muted-foreground">
                        {customer.application_reference ?? "Private application"} · Property
                        submission
                      </p>
                    </div>
                  ) : (
                    <p>
                      {propertyResolution === "loading"
                        ? "Checking property link..."
                        : propertyResolution === "unavailable"
                          ? "Property link unavailable"
                          : "Property not linked"}
                    </p>
                  )}
                  <p className="text-xs text-muted-foreground">
                    Submitted location: {record.location}
                  </p>
                </dd>
              </div>
              <div>
                <dt className="text-xs font-medium text-muted-foreground">Contact status</dt>
                <dd className="mt-1 flex flex-wrap items-center gap-2">
                  <span
                    className={
                      customer?.verified_at
                        ? "rounded-full bg-emerald-50 px-2 py-1 font-medium text-emerald-800"
                        : "rounded-full bg-amber-50 px-2 py-1 font-medium text-amber-900"
                    }
                  >
                    {customer?.verified_at ? "Verified" : "Verification pending"}
                  </span>
                  {!customer?.verified_at && customer && (
                    <button
                      className="text-primary underline"
                      type="button"
                      onClick={() => openRequestPanel("contact")}
                    >
                      Verify contact
                    </button>
                  )}
                </dd>
                <p className="mt-1 text-xs text-muted-foreground">
                  {customer
                    ? customer.source + " · Preferred: " + customer.contact_via
                    : "Contact details unavailable"}
                  {record.preferred_date ? " · Preferred date: " + record.preferred_date : ""}
                </p>
              </div>
            </dl>
          </section>
          {noticeText}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-semibold text-primary">Services ({record.lines.length})</h2>
            <Button size="sm" variant="outline" onClick={() => openRequestPanel("quotes")}>
              <FileText className="size-4" />
              All quotations
            </Button>
          </div>
          <Tabs defaultValue="all" className="min-w-0">
            <div className="max-w-full overflow-x-auto pb-1">
              <TabsList
                aria-label="Filter services by status"
                className="h-11 min-w-max w-full justify-start gap-1"
              >
                {(["all", "requested", "scheduled", "completed", "closed"] as const).map(
                  (group) => {
                    const count =
                      group === "all"
                        ? record.lines.length
                        : record.lines.filter((line) => serviceGroup(line) === group).length;
                    return (
                      <TabsTrigger
                        key={group}
                        value={group}
                        className="h-9 gap-2 whitespace-nowrap"
                      >
                        {group === "all" ? "All" : groupLabel[group]}
                        <span className="rounded-full bg-secondary px-1.5 py-0.5 text-xs tabular-nums text-muted-foreground">
                          {count}
                        </span>
                      </TabsTrigger>
                    );
                  },
                )}
              </TabsList>
            </div>
            {(["all", "requested", "scheduled", "completed", "closed"] as const).map((group) => {
              const items =
                group === "all"
                  ? record.lines
                  : record.lines.filter((line) => serviceGroup(line) === group);
              return (
                <TabsContent key={group} value={group} className="mt-3">
                  {items.length === 0 && (
                    <p className="rounded-xl border border-dashed p-5 text-sm text-muted-foreground">
                      {group === "all"
                        ? "No service items are recorded."
                        : "No services in this status."}
                    </p>
                  )}
                  <div className="grid gap-3 xl:grid-cols-2 items-start">
                    {items.map((line) => {
                      const next = nextServiceAction(
                        line,
                        cancellation[line.id],
                        Boolean(recipient),
                      );
                      const menu = lineMenu(line, Boolean(customer?.verified_at)).filter(
                        (item) => item.action !== next.action,
                      );
                      return (
                        <article
                          className="rounded-xl border bg-card p-4 space-y-3 min-w-0"
                          key={line.id}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <h4 className="font-semibold text-primary break-words">
                                {line.title}
                              </h4>
                              <p className="mt-1 text-sm text-muted-foreground line-clamp-2 break-words">
                                {line.request_notes}
                              </p>
                            </div>
                            <StatusBadge
                              status={displayServiceStatus(line, cancellation[line.id])}
                              className={serviceStatusTone(line, cancellation[line.id])}
                            />
                          </div>
                          <dl className="grid gap-2 sm:grid-cols-2 text-sm">
                            <div>
                              <dt className="text-xs text-muted-foreground">Quotation</dt>
                              <dd className="font-medium">
                                {line.quote
                                  ? serviceQuoteCurrency.format(line.quote.amount / 100)
                                  : "Not prepared"}
                                {line.quote && (
                                  <span className="block text-xs font-normal text-muted-foreground">
                                    {serviceQuoteReference(record, line)}
                                  </span>
                                )}
                              </dd>
                            </div>
                            <div>
                              <dt className="text-xs text-muted-foreground">Appointment</dt>
                              <dd>
                                {line.scheduled_at
                                  ? serviceDate(line.scheduled_at)
                                  : line.inspection_at && line.inspection_state === "scheduled"
                                    ? "Inspection: " + serviceDate(line.inspection_at)
                                    : "Not confirmed"}
                              </dd>
                            </div>
                            {line.quote?.status === "accepted" && (
                              <div className="sm:col-span-2 min-w-0">
                                <dt className="text-xs text-muted-foreground">Advance payment</dt>
                                <dd className="text-sm break-words">
                                  {line.quote.receipt ? (
                                    <>
                                      <span className="font-medium text-emerald-700">
                                        Verified ·{" "}
                                        {serviceQuoteCurrency.format(
                                          line.quote.receipt.amount / 100,
                                        )}
                                      </span>
                                      <span className="block text-xs text-muted-foreground">
                                        Receipt SR-{line.quote.receipt.id}
                                      </span>
                                    </>
                                  ) : line.quote.amount === 0 ? (
                                    "Not required"
                                  ) : line.quote.payment_state === "verified" ? (
                                    "Verified · receipt unavailable"
                                  ) : line.quote.payment_state === "pending" ? (
                                    "Evidence awaiting verification"
                                  ) : line.quote.payment_state === "rejected" ? (
                                    "Payment correction needed"
                                  ) : (
                                    "Awaiting advance"
                                  )}
                                </dd>
                              </div>
                            )}
                          </dl>
                          <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-3">
                            <p className="text-sm text-muted-foreground flex-1 min-w-[125px]">
                              {next.hint}
                            </p>
                            <div className="flex flex-wrap items-center gap-2">
                              <Button
                                size="sm"
                                disabled={busy}
                                onClick={() =>
                                  next.action === "start"
                                    ? void mutation(
                                        () =>
                                          serviceRpc("admin_start_concierge_service", {
                                            line: line.id,
                                          }),
                                        "Actual service start recorded.",
                                      )
                                    : showPanel(line, next.action)
                                }
                              >
                                {next.label}
                              </Button>
                              {menu.length > 0 && (
                                <DropdownMenu>
                                  <DropdownMenuTrigger asChild>
                                    <Button
                                      aria-label={"More actions for " + line.title}
                                      variant="outline"
                                      size="icon"
                                      className="size-9"
                                    >
                                      <MoreHorizontal className="size-4" />
                                    </Button>
                                  </DropdownMenuTrigger>
                                  <DropdownMenuContent align="end">
                                    {menu
                                      .filter((item) => item.action !== next.action)
                                      .map((item) => (
                                        <DropdownMenuItem
                                          key={item.action}
                                          onSelect={() => showPanel(line, item.action)}
                                        >
                                          {item.label}
                                        </DropdownMenuItem>
                                      ))}
                                  </DropdownMenuContent>
                                </DropdownMenu>
                              )}
                            </div>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                </TabsContent>
              );
            })}
          </Tabs>
        </>
      )}
      <Sheet
        open={Boolean(requestPanel)}
        onOpenChange={(open) => {
          if (!open) setRequestPanel(null);
        }}
      >
        <SheetContent side="right" className="w-full overflow-y-auto sm:max-w-2xl">
          <SheetHeader className="pr-8 text-left">
            <SheetTitle>Request details</SheetTitle>
            <SheetDescription>
              {record?.reference} · Contact, communication and documents
            </SheetDescription>
          </SheetHeader>
          {record && (
            <div className="mt-5 space-y-4">
              <nav
                aria-label="Request details sections"
                className="flex flex-wrap gap-1 border-b pb-2"
              >
                {(
                  [
                    ["contact", "Contact & tracking"],
                    ["quotes", "Quotations"],
                    ["audit", "Consent & history"],
                  ] as const
                ).map(([key, label]) => (
                  <Button
                    size="sm"
                    key={key}
                    variant={requestPanel === key ? "default" : "outline"}
                    aria-pressed={requestPanel === key}
                    onClick={() => setRequestPanel(key)}
                  >
                    {label}
                  </Button>
                ))}
              </nav>
              {noticeText}
              {requestPanel === "contact" && customer && (
                <>
                  <section className="space-y-3 rounded-xl border p-3">
                    <h3 className="font-semibold text-primary">{customer.full_name}</h3>
                    <p className="text-sm break-words">
                      {customer.phone}
                      {customer.email ? " · " + customer.email : ""}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      Source: {customer.source} · Contact preference: {customer.contact_via}
                    </p>
                    {!customer.verified_at ? (
                      <form
                        className="space-y-3 border-t pt-3"
                        onSubmit={(e) => {
                          e.preventDefault();
                          if (!new FormData(e.currentTarget).has("verified")) return;
                          void mutation(
                            () =>
                              supabase.rpc("admin_verify_concierge_contact", {
                                contact: customer.contact_id,
                                checks:
                                  "Administrator verified the contact and confirmed permission to share.",
                              }),
                            "Contact verified.",
                          );
                        }}
                      >
                        <p className="text-sm">
                          Verify the person and permission before sharing private tracking or
                          enabling quote acceptance.
                        </p>
                        <label className="flex gap-2 items-start text-sm">
                          <input type="checkbox" name="verified" required />
                          <span>I have verified this contact and permission to share.</span>
                        </label>
                        <Button disabled={busy}>Record verification</Button>
                      </form>
                    ) : (
                      <p className="text-sm font-medium text-emerald-800">Contact verified</p>
                    )}
                    <div className="flex flex-wrap gap-2">
                      {recipient && (
                        <Button asChild variant="outline">
                          <a
                            href={whatsappDraft(recipient, acknowledgement) ?? undefined}
                            target="_blank"
                            rel="noreferrer"
                          >
                            Acknowledge on WhatsApp
                          </a>
                        </Button>
                      )}
                      {customer.email && customer.verified_at && (
                        <Button asChild variant="outline">
                          <a
                            href={serviceEmailDraft(
                              customer.email,
                              "Nimra Properties service request " + record.reference,
                              acknowledgement +
                                " Please reply to acknowledge this update or tell us if anything is incorrect.",
                            )}
                          >
                            Open acknowledgement email draft
                          </a>
                        </Button>
                      )}
                    </div>
                  </section>
                  {customer.verified_at && (
                    <section className="space-y-3 rounded-xl border p-3">
                      <h3 className="font-semibold text-primary">Private service tracking</h3>
                      <p className="text-sm text-muted-foreground">
                        Generate a private link for this verified contact. Previously shared links
                        remain valid.
                      </p>
                      {!link && (
                        <Button
                          variant="outline"
                          disabled={linkBusy || busy}
                          onClick={() =>
                            void ensurePrivateLink().catch(() =>
                              setNotice({
                                error: true,
                                text: "Could not prepare private tracking link. Try again.",
                              }),
                            )
                          }
                        >
                          {linkBusy ? "Preparing link..." : "Prepare private link"}
                        </Button>
                      )}
                      {link && (
                        <>
                          <Input
                            readOnly
                            aria-label="Private tracking link"
                            value={link}
                            onFocus={(e) => e.currentTarget.select()}
                          />
                          <div className="flex flex-wrap gap-2">
                            <Button
                              variant="outline"
                              onClick={() =>
                                void navigator.clipboard.writeText(link).then(
                                  () => setNotice({ error: false, text: "Private link copied." }),
                                  () =>
                                    setNotice({ error: true, text: "Select and copy the link." }),
                                )
                              }
                            >
                              Copy private link
                            </Button>
                            {draft && (
                              <Button asChild variant="outline">
                                <a href={draft} target="_blank" rel="noreferrer">
                                  Share private status link
                                </a>
                              </Button>
                            )}
                          </div>
                        </>
                      )}
                      <details className="text-sm">
                        <summary className="cursor-pointer text-muted-foreground">
                          Replace all private links
                        </summary>
                        <p className="mt-2">Only use when old links must stop working.</p>
                        <Button
                          className="mt-2"
                          variant="outline"
                          disabled={busy || linkBusy}
                          onClick={() => {
                            if (
                              !window.confirm(
                                "Replace all private tracking links for this service request? Previously shared links will stop working.",
                              )
                            )
                              return;
                            void mutation(async () => {
                              const result = await supabase.rpc("admin_service_share_link", {
                                request,
                              });
                              if (result.data)
                                rememberTrackingLink(result.data, Date.now() + 30 * 86400000);
                              return { error: result.error };
                            }, "Private link prepared. All previous tracking links are revoked.");
                          }}
                        >
                          Replace all private links
                        </Button>
                      </details>
                    </section>
                  )}
                  <p className="text-xs text-muted-foreground">
                    Drafts open for manual review. No email or WhatsApp message is sent
                    automatically.
                  </p>
                </>
              )}
              {requestPanel === "contact" && !customer && (
                <p>Customer details are not available. Reopen the request to try again.</p>
              )}
              {requestPanel === "quotes" && (
                <>
                  <ServiceQuoteShare
                    record={record}
                    {...(customer ? { customer } : {})}
                    privateLink={link}
                    ensurePrivateLink={ensurePrivateLink}
                    disabled={busy}
                  />
                  <details className="rounded-xl border p-3">
                    <summary className="cursor-pointer font-medium">
                      Full quotation document
                    </summary>
                    <div className="mt-3">
                      <ServiceQuotationDocument record={record} />
                    </div>
                  </details>
                </>
              )}
              {requestPanel === "audit" && (
                <AdminTermsAudit
                  key={"request-" + revision}
                  recordKind="service_request"
                  recordId={request}
                />
              )}
            </div>
          )}
        </SheetContent>
      </Sheet>
      <Sheet
        open={Boolean(selectedLine && linePanel)}
        onOpenChange={(open) => {
          if (!open) setLinePanel(null);
        }}
      >
        <SheetContent side="right" className="w-full overflow-y-auto sm:max-w-2xl">
          <SheetHeader>
            <SheetTitle>{selectedLine?.title ?? "Service"}</SheetTitle>
            <SheetDescription>
              {linePanel ? panelTitle[linePanel.action] : "Service details"}
            </SheetDescription>
          </SheetHeader>
          {record && selectedLine && linePanel && (
            <div key={selectedLine.id + "-" + linePanel.action} className="mt-5 space-y-4">
              {noticeText}
              <p className="text-sm text-muted-foreground break-words">
                {selectedLine.request_notes}
              </p>
              {linePanel.action === "inspection" && (
                <InspectionPanel
                  key={selectedLine.id + "-" + revision}
                  line={selectedLine}
                  disabled={busy}
                  onSaved={(action, message) =>
                    void mutation(action, message).then((ok) => {
                      if (ok) setLinePanel(null);
                    })
                  }
                />
              )}
              {linePanel.action === "quote-edit" && (
                <QuoteEditor
                  line={selectedLine}
                  busy={busy}
                  onSaved={(action, message) =>
                    void mutation(action, message).then((ok) => {
                      if (ok) setLinePanel(null);
                    })
                  }
                />
              )}
              {linePanel.action === "quote" && selectedLine.quote && (
                <section className="space-y-3 rounded-xl border p-4">
                  <p className="text-xs text-muted-foreground">
                    {serviceQuoteReference(record, selectedLine)} ·{" "}
                    {serviceDate(selectedLine.quote.created_at)}
                  </p>
                  <h3 className="text-xl font-semibold text-primary">
                    {serviceQuoteCurrency.format(selectedLine.quote.amount / 100)}
                  </h3>
                  <p className="whitespace-pre-wrap break-words text-sm">
                    {selectedLine.quote.scope}
                  </p>
                  {selectedLine.quote.response && (
                    <p className="text-sm">Customer response: {selectedLine.quote.response}</p>
                  )}
                  {selectedLine.quote.status === "offered" && recipient && customer && (
                    <QuoteWhatsAppAction
                      recipient={recipient}
                      verified={Boolean(customer.verified_at)}
                      privateLink={link}
                      ensurePrivateLink={ensurePrivateLink}
                      disabled={busy}
                      label="Share quote on WhatsApp"
                      contentForLink={(privateLink) => sharedMessage(selectedLine, privateLink)}
                    />
                  )}
                  {selectedLine.quote.status === "offered" &&
                    customer?.email &&
                    customer.verified_at && (
                      <Button variant="outline" asChild>
                        <a
                          href={serviceEmailDraft(
                            customer.email,
                            "Nimra Properties quotation " +
                              serviceQuoteReference(record, selectedLine),
                            sharedMessage(selectedLine, link || undefined),
                          )}
                        >
                          Open quotation email draft
                        </a>
                      </Button>
                    )}
                  <ServiceDocumentActions record={record} lines={[selectedLine]} kind="quotation" />
                  {selectedLine.quote.status === "offered" && (
                    <Button variant="link" onClick={() => openRequestPanel("quotes")}>
                      Bulk sharing / copy quotation
                    </Button>
                  )}
                </section>
              )}
              {linePanel.action === "payment" && selectedLine.quote?.status === "accepted" && (
                <>
                  <p className="text-sm">
                    Advance payment must be received and verified before confirming a service
                    appointment. This is record keeping only; no payment is made here.
                  </p>
                  {selectedLine.quote.amount > 0 ? (
                    <ConciergeServicePayment
                      quote={selectedLine.quote.id}
                      admin
                      onChanged={() => refresh((x) => x + 1)}
                    />
                  ) : (
                    <p>No advance payment required.</p>
                  )}
                </>
              )}
              {linePanel.action === "appointment" && selectedLine.quote?.status === "accepted" && (
                <>
                  <p className="text-sm">
                    {cancellation[selectedLine.id]?.review?.state === "approved"
                      ? "Cancellation approved. Close the appointment using the cancellation action; do not start or reschedule."
                      : selectedLine.quote.amount > 0 &&
                          selectedLine.quote.payment_state !== "verified"
                        ? "Advance payment must be verified before scheduling. You may still review or close an approved cancellation."
                        : "Manage the agreed date and time and record the actual outcome."}
                  </p>
                  <Appointments role="admin" kind="assistance" focusId={selectedLine.id} />
                </>
              )}
              {linePanel.action === "cancel" && (
                <ServiceCancellationReview
                  line={selectedLine}
                  admin
                  onChanged={() => refresh((x) => x + 1)}
                />
              )}
              {linePanel.action === "documents" && (
                <>
                  {selectedLine.quote && (
                    <section className="space-y-2 rounded-lg border p-3">
                      <h3 className="font-semibold text-primary">Quotation document</h3>
                      <p className="text-sm">
                        {serviceQuoteReference(record, selectedLine)} ·{" "}
                        {serviceQuoteCurrency.format(selectedLine.quote.amount / 100)}
                      </p>
                      <ServiceDocumentActions
                        record={record}
                        lines={[selectedLine]}
                        kind="quotation"
                      />
                    </section>
                  )}
                  {!selectedLine.quote && (
                    <p className="rounded-lg border p-3 text-sm text-muted-foreground">
                      No quotation or verified payment receipt is recorded for this service.
                    </p>
                  )}
                  <ServiceOutcomeDocuments record={record} line={selectedLine} />
                  {selectedLine.quote?.status === "accepted" && (
                    <details className="rounded-lg border p-3">
                      <summary className="cursor-pointer font-medium">
                        Quotation acceptance history
                      </summary>
                      <AdminTermsAudit
                        key={selectedLine.quote.id + "-" + revision}
                        recordKind="service_quote"
                        recordId={selectedLine.quote.id}
                      />
                    </details>
                  )}
                </>
              )}
              {linePanel.action === "confirmation" &&
                customer &&
                selectedLine.quote?.status === "accepted" && (
                  <>
                    <p className="text-sm">
                      Open a draft for the actual payment or confirmed appointment status. Send
                      manually after reviewing.
                    </p>
                    {recipient && (
                      <QuoteWhatsAppAction
                        recipient={recipient}
                        verified={Boolean(customer.verified_at)}
                        privateLink={link}
                        ensurePrivateLink={ensurePrivateLink}
                        label="Share payment / schedule update"
                        contentForLink={(privateLink) =>
                          serviceConfirmationMessage(
                            record,
                            selectedLine,
                            customer.full_name,
                            privateLink,
                          )
                        }
                      />
                    )}{" "}
                    {customer.email && customer.verified_at && (
                      <Button variant="outline" asChild>
                        <a
                          href={serviceEmailDraft(
                            customer.email,
                            "Nimra Properties service update " +
                              serviceQuoteReference(record, selectedLine),
                            serviceConfirmationMessage(
                              record,
                              selectedLine,
                              customer.full_name,
                              link || undefined,
                            ),
                          )}
                        >
                          Open confirmation email draft
                        </a>
                      </Button>
                    )}
                  </>
                )}
            </div>
          )}
        </SheetContent>
      </Sheet>
    </div>
  );
}

function QuoteEditor({
  line,
  busy,
  onSaved,
}: {
  line: ServiceQuoteLine;
  busy: boolean;
  onSaved: (action: () => PromiseLike<{ error: unknown }>, message: string) => void;
}) {
  if (line.quote?.status === "accepted")
    return <p>Accepted scope and price are locked. No revision is available.</p>;
  if (["required", "scheduled"].includes(line.inspection_state ?? ""))
    return <p>Complete the physical inspection before preparing a quote.</p>;
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        const values = new FormData(e.currentTarget);
        onSaved(
          () =>
            supabase.rpc("admin_offer_concierge_service", {
              line: line.id,
              scope: String(values.get("scope")),
              fee_paise: Math.round(Number(values.get("fee")) * 100),
            }),
          "Quotation saved. Close this panel and share the saved quotation.",
        );
      }}
    >
      <label className="block space-y-1 text-sm">
        <span>Agreed scope to offer</span>
        <Textarea
          key={line.quote?.id ?? line.id}
          name="scope"
          minLength={10}
          maxLength={2000}
          defaultValue={line.quote?.scope ?? ""}
          required
        />
      </label>
      <label className="block space-y-1 text-sm">
        <span>Exact quote (INR)</span>
        <Input
          key={line.quote?.id ?? line.id}
          name="fee"
          type="number"
          min={0}
          max={1000000}
          step="0.01"
          defaultValue={line.quote ? line.quote.amount / 100 : ""}
          required
        />
      </label>
      <Button disabled={busy}>Save quote</Button>
    </form>
  );
}

function serviceRpc(name: string, args: Record<string, unknown>) {
  const call = supabase.rpc.bind(supabase) as unknown as (
    name: string,
    args: Record<string, unknown>,
  ) => PromiseLike<{ error: unknown }>;
  return call(name, args);
}
function InspectionPanel({
  line,
  disabled,
  onSaved,
}: {
  line: z.infer<typeof serviceRecord>["lines"][number];
  disabled: boolean;
  onSaved: (action: () => PromiseLike<{ error: unknown }>, message: string) => void;
}) {
  const state = line.inspection_state ?? "not_required";
  const [decision, setDecision] = useState(state);
  const [issue, setIssue] = useState("");
  const locked = line.quote?.status === "offered" || line.quote?.status === "accepted";
  if (locked && state === "not_required") return null;
  return (
    <section className="space-y-2 rounded-lg border bg-secondary/30 p-3 text-sm">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-semibold text-primary">Physical inspection before quotation</h3>
        <span className="text-xs">{state.replaceAll("_", " ")}</span>
      </header>
      {line.inspection_instructions && (
        <p className="whitespace-pre-wrap">{line.inspection_instructions}</p>
      )}
      {line.inspection_at && <p>Inspection schedule: {serviceDate(line.inspection_at)}</p>}
      {locked ? (
        <p className="text-xs text-muted-foreground">
          Quotation already saved. Inspection must be recorded before offering it.
        </p>
      ) : (
        <form
          key={state}
          className="space-y-2"
          onSubmit={(event) => {
            event.preventDefault();
            const form = new FormData(event.currentTarget);
            const raw = String(form.get("schedule") ?? "");
            const schedule = raw ? new Date(raw + "+05:30").toISOString() : null;
            if (decision === "scheduled" && (!schedule || Date.parse(schedule) <= Date.now())) {
              setIssue("Choose a future inspection date and time.");
              return;
            }
            setIssue("");
            onSaved(
              () =>
                serviceRpc("admin_set_service_inspection", {
                  line: line.id,
                  decision,
                  instructions: String(form.get("instructions") ?? ""),
                  scheduled_at: schedule,
                }),
              "Inspection status saved.",
            );
          }}
        >
          <label className="block space-y-1">
            <span>Inspection status</span>
            <select
              value={decision}
              onChange={(event) => setDecision(event.target.value as typeof decision)}
              className="min-h-10 w-full rounded-md border bg-card px-3"
            >
              <option value="not_required">Inspection not needed</option>
              <option value="required">Require a physical inspection</option>
              <option value="scheduled">Inspection scheduled</option>
              <option
                value="completed"
                disabled={!["required", "scheduled", "completed"].includes(state)}
              >
                Inspection completed
              </option>
            </select>
          </label>
          {decision === "scheduled" && (
            <label className="block space-y-1">
              Date and time (IST)
              <Input type="datetime-local" name="schedule" required />
            </label>
          )}
          <label className="block space-y-1">
            Customer instructions / inspection outcome
            <Textarea
              name="instructions"
              maxLength={1000}
              minLength={decision === "not_required" ? 0 : 5}
              required={decision !== "not_required"}
              defaultValue={line.inspection_instructions ?? ""}
            />
          </label>
          {!!issue && (
            <p role="alert" className="text-destructive">
              {issue}
            </p>
          )}
          <Button type="submit" size="sm" variant="outline" disabled={disabled}>
            Save inspection status
          </Button>
        </form>
      )}
    </section>
  );
}

function serviceEmailDraft(email: string, subject: string, body: string) {
  return (
    "mailto:" +
    encodeURIComponent(email) +
    "?subject=" +
    encodeURIComponent(subject) +
    "&body=" +
    encodeURIComponent(body)
  );
}
function serviceConfirmationMessage(
  record: z.infer<typeof serviceRecord>,
  line: z.infer<typeof serviceRecord>["lines"][number],
  name: string,
  privateLink?: string,
) {
  const quote = line.quote!;
  return [
    "Hello " + name + ", here is your Nimra Properties service update.",
    serviceQuoteReference(record, line) + " | " + line.title,
    "Accepted scope: " + quote.scope,
    "Accepted quotation total: " + serviceQuoteCurrency.format(quote.amount / 100),
    quote.payment_state === "verified"
      ? "Advance payment verified."
      : quote.amount === 0
        ? "No advance payment required."
        : "No verified advance payment receipt recorded.",
    line.appointment_status === "scheduled" && line.scheduled_at
      ? "Confirmed service appointment: " + serviceDate(line.scheduled_at) + "."
      : "Service date and time not yet confirmed.",
    privateLink
      ? "Review your private service record: " + privateLink
      : "Please use your previously shared private service link to review your request.",
    "Please reply to acknowledge this confirmation and your agreed quotation terms, or tell us if anything is incorrect.",
    "Thank you, Nimra Properties",
  ].join("\n\n");
}
