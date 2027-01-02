import { RecordPagination } from "@/components/admin/RecordPagination";
import { AdminRecordFilters } from "@/components/admin/RecordFilters";
import { useAdminRecordFilters, useRecordPage } from "@/lib/admin-record-filters";
import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { Camera, FileText, House, Paintbrush, Sparkles, Star, Truck, Wrench } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { z } from "zod";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { StatusBadge } from "@/components/ui/status-badge";

const catalogue = z.array(
  z.object({
    code: z.string(),
    title: z.string(),
    description: z.string(),
    available: z.boolean(),
    fee_paise: z.number().nullable(),
  }),
);
const serviceIcons: Record<string, typeof House> = {
  photography: Camera,
  painting: Paintbrush,
  cleaning: Sparkles,
  plumbing: Wrench,
  electrical: Wrench,
  moving: Truck,
  maintenance: Wrench,
  remote_management: House,
  rental_agreement: FileText,
  service_agreement: FileText,
  promotion: Star,
};
const records = z.array(
  z.object({
    id: z.string(),
    service_code: z.string(),
    request_notes: z.string(),
    status: z.string(),
    quoted_fee_paise: z.number().nullable(),
    response_notes: z.string().nullable(),
    created_at: z.string(),
    concierge_request_id: z.string().nullable().optional(),
    property_id: z.string().nullable().optional(),
  }),
);
const currency = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" });
const price = (value: number | null) =>
  value == null ? "Request a quote" : currency.format(value / 100);
const paise = (form: FormData) => {
  const amount = String(form.get("amount") ?? "");
  return amount ? Math.round(Number(amount) * 100) : null;
};

export function OwnerServices({
  appointment,
  admin = false,
  properties = [],
  initialService,
  settingsSection = "all",
}: {
  settingsSection?: "all" | "catalogue" | "agreements";
  appointment?: string;
  initialService?: string | undefined;
  admin?: boolean;
  properties?: { id: string; title: string; status?: string }[];
}) {
  const [services, setServices] = useState<z.infer<typeof catalogue> | null>(null);
  const [requests, setRequests] = useState<z.infer<typeof records>>([]);
  const [failed, setFailed] = useState(false);
  const [ownerTerms, setOwnerTerms] = useState<{ version: string; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [requestService, setRequestService] = useState(initialService ?? "");
  const [revision, reload] = useState(0);
  const history = useAdminRecordFilters(admin ? "admin-services" : "owner-services");
  const [historyQuery, setHistoryQuery] = useState("");
  const [historyStatus, setHistoryStatus] = useState("all");
  const historyRows = requests
    .filter(
      (request) =>
        appointment ||
        (history.matches(request.created_at) &&
          (historyStatus === "all" || request.status === historyStatus) &&
          [
            request.service_code,
            services?.find(({ code }) => code === request.service_code)?.title,
            request.id,
          ].some((value) =>
            (value ?? "").toLowerCase().includes(historyQuery.trim().toLowerCase()),
          )),
    )
    .sort((left, right) => history.compare(left.created_at, right.created_at));
  const historyPage = useRecordPage(historyRows);
  useEffect(() => {
    let active = true;
    if (admin && !appointment && settingsSection !== "catalogue") {
      void supabase.rpc("owner_listing_terms").then(({ data }) => {
        const parsed = z.object({ version: z.string(), text: z.string() }).safeParse(data);
        if (active) setOwnerTerms(parsed.success ? parsed.data : null);
      });
    }
    void Promise.all([
      supabase.rpc("owner_service_catalogue"),
      admin && !appointment
        ? Promise.resolve({ data: [], error: null })
        : supabase.rpc("owner_service_records", appointment ? { appointment } : {}),
    ]).then(([catalog, history]) => {
      if (!active) return;
      const serviceData = catalogue.safeParse(catalog.data);
      const requestData = records.safeParse(history.data);
      setFailed(!!catalog.error || !!history.error || !serviceData.success || !requestData.success);
      if (serviceData.success) setServices(serviceData.data);
      if (requestData.success) setRequests(requestData.data);
    });
    return () => {
      active = false;
    };
  }, [admin, appointment, revision, settingsSection]);

  async function save(action: () => PromiseLike<{ error: unknown }>, message: string) {
    if (busy) return false;
    setBusy(true);
    try {
      const { error } = await action();
      if (error) {
        toast.error("Could not save. Check your details and try again.");
        return false;
      }
      toast.success(message);
      reload((value) => value + 1);
      return true;
    } finally {
      setBusy(false);
    }
  }

  if (failed)
    return (
      <p role="alert" className="my-4">
        Could not load property services.
      </p>
    );
  if (!services)
    return (
      <p role="status" className="my-4">
        Loading property services…
      </p>
    );
  if (admin && appointment && !requests.length) return null;
  return (
    <section className="my-5 space-y-3 rounded-lg border bg-card p-4">
      <h2 className="text-lg font-semibold text-primary">
        {admin && appointment
          ? "Service enquiry"
          : settingsSection === "agreements"
            ? "Agreement settings"
            : "Property services"}
      </h2>
      {!admin && !appointment && (
        <>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {services
              .filter((service) => service.available && service.code !== "video")
              .map((service) => {
                const Icon = serviceIcons[service.code] ?? House;
                return (
                  <article
                    key={service.code}
                    className="flex min-w-0 flex-col items-start gap-2 rounded-xl border p-4"
                  >
                    <Icon className="size-5 text-primary" aria-hidden="true" />
                    <h3 className="font-semibold text-primary">{service.title}</h3>
                    <p className="text-sm text-muted-foreground">{service.description}</p>
                    <p className="mt-auto pt-2 text-sm font-medium">{price(service.fee_paise)}</p>
                    {service.code !== "promotion" ? (
                      <div className="flex flex-wrap gap-2">
                        <Button variant="outline" asChild>
                          <Link to="/request-service" search={{ service: service.code }}>
                            Request a quote
                          </Link>
                        </Button>
                        {service.code === "photography" && (
                          <Button variant="ghost" asChild>
                            <Link to="/seller/photoshoots">Photoshoot bookings</Link>
                          </Button>
                        )}
                      </div>
                    ) : (
                      <Dialog
                        open={requestService === service.code}
                        onOpenChange={(open) => {
                          if (!busy) setRequestService(open ? service.code : "");
                        }}
                      >
                        <DialogTrigger asChild>
                          <Button
                            variant="outline"
                            disabled={
                              !properties.some((property) => property.status === "published")
                            }
                          >
                            Request listing promotion
                          </Button>
                        </DialogTrigger>
                        <DialogContent className="max-h-[90dvh] overflow-y-auto">
                          <DialogHeader>
                            <DialogTitle>{service.title}</DialogTitle>
                            <DialogDescription>
                              {service.description} {price(service.fee_paise)}.
                            </DialogDescription>
                          </DialogHeader>
                          <form
                            className="grid gap-4"
                            onSubmit={async (event) => {
                              event.preventDefault();
                              const form = new FormData(event.currentTarget);
                              const success = await save(
                                () =>
                                  supabase.rpc("request_owner_service", {
                                    service: service.code,
                                    property: String(form.get("property") ?? "") || null,
                                    notes: String(form.get("notes") ?? ""),
                                  }),
                                "Service enquiry sent",
                              );
                              if (success) setRequestService("");
                            }}
                          >
                            <label className="space-y-1 text-sm">
                              <span>Published listing</span>
                              <select
                                name="property"
                                required
                                className="block h-10 w-full rounded-md border bg-background px-3 pr-8"
                              >
                                <option value="">Select a published listing</option>
                                {properties
                                  .filter((property) => property.status === "published")
                                  .map((property) => (
                                    <option key={property.id} value={property.id}>
                                      {property.title}
                                    </option>
                                  ))}
                              </select>
                            </label>
                            <p className="text-xs text-muted-foreground">
                              Promotion applies only to published listings.
                            </p>
                            <label className="space-y-1 text-sm">
                              <span>What help do you need?</span>
                              <Textarea name="notes" required minLength={5} maxLength={2000} />
                            </label>
                            <Button className="justify-self-start" disabled={busy}>
                              {busy ? "Sending…" : "Send service enquiry"}
                            </Button>
                          </form>
                        </DialogContent>
                      </Dialog>
                    )}
                  </article>
                );
              })}
          </div>
          {!services.some((service) => service.available && service.code !== "video") && (
            <p className="text-sm text-muted-foreground">No services are available right now.</p>
          )}
        </>
      )}
      {admin && !appointment && settingsSection !== "agreements" && (
        <details open={settingsSection === "catalogue"}>
          <summary className="cursor-pointer font-medium">
            Manage service availability and indicative pricing
          </summary>
          <div className="mt-3 divide-y">
            {services
              .filter((service) => service.code !== "video")
              .map((service) => (
                <form
                  key={service.code}
                  className="space-y-2 py-3"
                  onSubmit={(event) => {
                    event.preventDefault();
                    const form = new FormData(event.currentTarget);
                    void save(
                      () =>
                        supabase.rpc("manage_owner_service", {
                          service: service.code,
                          enabled: form.get("enabled") === "on",
                          description: String(form.get("description") ?? ""),
                          price_paise: paise(form),
                        }),
                      "Service settings updated",
                    );
                  }}
                >
                  <label className="flex items-center gap-2">
                    <input type="checkbox" name="enabled" defaultChecked={service.available} />{" "}
                    {service.title}
                  </label>
                  <label className="block">
                    Description
                    <Textarea
                      name="description"
                      required
                      minLength={5}
                      maxLength={1200}
                      defaultValue={service.description}
                    />
                  </label>
                  <label className="block">
                    Indicative price (₹, optional)
                    <Input
                      type="number"
                      name="amount"
                      min="0"
                      step="0.01"
                      defaultValue={service.fee_paise == null ? "" : service.fee_paise / 100}
                    />
                  </label>
                  <Button disabled={busy} variant="outline" size="sm">
                    Save service
                  </Button>
                </form>
              ))}
          </div>
        </details>
      )}
      {admin && !appointment && settingsSection !== "catalogue" && (
        <details open={settingsSection === "agreements"}>
          <summary className="cursor-pointer font-medium">Owner brokerage agreement</summary>
          <form
            className="mt-2 space-y-2"
            onSubmit={(event) => {
              event.preventDefault();
              const form = new FormData(event.currentTarget);
              void save(
                () =>
                  supabase.rpc("manage_owner_listing_terms", {
                    version: String(form.get("version") ?? ""),
                    agreement: String(form.get("agreement") ?? ""),
                  }),
                "Owner agreement settings saved",
              );
            }}
          >
            <p>
              Use approved wording aligned with the current terms: zero Owner rental brokerage and
              2% below ₹1 crore or 1% at ₹1 crore or above, on the agreed sale consideration at the
              token stage. Set a new version for changes. Earlier accepted agreements remain
              recorded.
            </p>
            <label className="block">
              Agreement version
              <Input
                name="version"
                maxLength={100}
                defaultValue={ownerTerms?.version ?? ""}
                key={ownerTerms?.version}
              />
            </label>
            <label className="block">
              Approved terms
              <Textarea
                name="agreement"
                rows={4}
                maxLength={20000}
                defaultValue={ownerTerms?.text ?? ""}
                key={ownerTerms?.text}
              />
            </label>
            <Button disabled={busy}>Save Owner agreement</Button>
          </form>
        </details>
      )}
      {!appointment && requests.length > 0 && (
        <div className="space-y-2">
          <div className="flex flex-wrap gap-2">
            <Input
              className="w-fit"
              aria-label="Search service history"
              placeholder="Service or reference"
              value={historyQuery}
              onChange={(event) => setHistoryQuery(event.target.value)}
            />
            <select
              className="h-10 rounded border bg-background px-3 pr-8"
              aria-label="Service request status"
              value={historyStatus}
              onChange={(event) => setHistoryStatus(event.target.value)}
            >
              <option value="all">All statuses</option>
              {["new", "contacted", "quoted", "closed", "cancelled"].map((status) => (
                <option key={status}>{status}</option>
              ))}
            </select>
          </div>
          <AdminRecordFilters
            filters={history}
            label="Requested"
            onReset={() => {
              setHistoryQuery("");
              setHistoryStatus("all");
            }}
          />
          <p className="text-sm">{historyRows.length} matching service requests</p>
        </div>
      )}
      {historyPage.items.map((request) => (
        <article key={request.id} className="space-y-2 rounded border p-3">
          <h3 className="font-semibold">
            {services.find(({ code }) => code === request.service_code)?.title ??
              "Property service"}
          </h3>
          <StatusBadge status={request.status} />
          {!admin && request.concierge_request_id && (
            <Button size="sm" variant="outline" asChild>
              <Link
                to="/service-status/$requestId"
                params={{ requestId: request.concierge_request_id }}
              >
                View quotation & request status
              </Link>
            </Button>
          )}
          <p className="whitespace-pre-wrap break-words">{request.request_notes}</p>
          {request.response_notes && (
            <p className="whitespace-pre-wrap break-words">{request.response_notes}</p>
          )}
          {request.quoted_fee_paise != null && <p>{price(request.quoted_fee_paise)}</p>}
          {admin && !["closed", "cancelled"].includes(request.status) && (
            <form
              className="space-y-2"
              onSubmit={(event) => {
                event.preventDefault();
                const form = new FormData(event.currentTarget);
                void save(
                  () =>
                    supabase.rpc("manage_owner_service_request", {
                      request: request.id,
                      next_status: String(form.get("status")),
                      price_paise: paise(form),
                      response: String(form.get("response") ?? ""),
                    }),
                  "Service enquiry updated",
                );
              }}
            >
              <label className="block">
                Status
                <select
                  className="block h-10 w-full rounded border bg-background px-3 pr-9"
                  name="status"
                >
                  <option value="contacted">Contacted</option>
                  <option value="quoted">Quoted</option>
                  <option value="closed">Closed</option>
                  <option value="cancelled">Cancelled</option>
                </select>
              </label>
              <label className="block">
                Quote amount (₹, optional)
                <Input
                  type="number"
                  min="0"
                  step="0.01"
                  name="amount"
                  defaultValue={
                    request.quoted_fee_paise == null ? "" : request.quoted_fee_paise / 100
                  }
                />
              </label>
              <label className="block">
                Response shared with the Owner
                <Textarea
                  name="response"
                  required
                  minLength={5}
                  maxLength={2000}
                  defaultValue={request.response_notes ?? ""}
                />
              </label>
              <Button disabled={busy}>Save service enquiry</Button>
            </form>
          )}
        </article>
      ))}
      <RecordPagination
        page={historyPage.page}
        pages={historyPage.pages}
        select={historyPage.select}
      />
    </section>
  );
}
