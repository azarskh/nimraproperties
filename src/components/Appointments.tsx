import { calendarItemsForPortal,calendarActionForPortal,managedVisitItineraryForPortal } from "@/lib/customer-access";
import { useEffect, useState } from "react";
import { Phone } from "lucide-react";
import { normalizeWhatsAppRecipient } from "@/lib/concierge";
import type { ReactNode } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";
import { appointmentDay } from "@/lib/appointment-dates";
import { Link } from "@tanstack/react-router";
import { OwnerPhotoshootPayment } from "./OwnerPhotoshootPayment";
import { ManagedItineraryChange } from "./ManagedItineraryChange";
import { ManagedVisitOutcome } from "./ManagedVisitOutcome";
import { ManagedVisitDetails } from "./ManagedVisitDetails";
import { parseManagedStops } from "@/lib/managed-visits";
import { StatusBadge } from "@/components/ui/status-badge";
import { ConciergeVisitSchedule } from "@/components/concierge/ConciergeVisitSchedule";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";

function AppointmentAction({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children: ReactNode;
}) {
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button size="sm" variant="outline">
          {title}
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[85dvh] w-[calc(100%-2rem)] overflow-y-auto rounded-lg">
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription>{description}</DialogDescription>
        {children}
      </DialogContent>
    </Dialog>
  );
}

type Participant = {
  id: string | null;
  name: string | null;
  phone: string | null;
  email: string | null;
};

function ParticipantDetails({
  role,
  participant,
}: {
  role: "buyer" | "seller";
  participant: Participant | null | undefined;
}) {
  return (
    <section className="rounded-lg border p-4">
      <h3 className="font-semibold text-primary">
        {role === "buyer" ? "Seeker" : "Owner"} details
      </h3>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
        <span className="font-medium">{participant?.name || "Not provided"}</span>
        {normalizeWhatsAppRecipient(participant?.phone ?? "") && (
          <Button asChild variant="outline" size="sm">
            <a
              href={"tel:" + normalizeWhatsAppRecipient(participant?.phone ?? "")}
              aria-label={role === "buyer" ? "Call seeker" : "Call owner"}
            >
              <Phone className="size-4" aria-hidden="true" /> Call
            </a>
          </Button>
        )}
      </div>
      <details className="mt-2 text-sm">
        <summary className="cursor-pointer text-primary">Show private contact details</summary>
        <dl className="mt-2 grid gap-2 sm:grid-cols-2">
          <div>
            <dt className="font-medium">Phone</dt>
            <dd>{participant?.phone || "Not provided"}</dd>
          </div>
          <div className="min-w-0">
            <dt className="font-medium">Email</dt>
            <dd className="break-all">{participant?.email || "Not provided"}</dd>
          </div>
        </dl>
      </details>
      {participant?.id &&
        (role === "buyer" ? (
          <Link
            className="mt-2 inline-block underline"
            to="/admin/buyers/$buyerId"
            params={{ buyerId: participant.id }}
          >
            Open Seeker record
          </Link>
        ) : (
          <Link
            className="mt-2 inline-block underline"
            to="/admin/sellers/$sellerId"
            params={{ sellerId: participant.id }}
          >
            Open Owner record
          </Link>
        ))}
    </section>
  );
}

type Item = {
  guided_group_id?: string | null;
  id: string;
  version: string;
  kind: string;
  status: string;
  title: string;
  reference?: string | null;
  property?: { reference: string | null; title: string; locality: string | null } | null;
  serviceCharge?: number | null;
  requestedDate?: string | null;
  requestedTime?: string | null;
  start: string | null;
  finish: string | null;
  buyerConfirmed: string | null;
  sellerConfirmed: string | null;
  payment: string | null;
  reservation?: string | null;
  history?: { action: string; at: string; actor: string; details?: string }[];
  preferences: string | null;
  admin?: {
    buyer?: Participant | null;
    seller?: Participant | null;
    notes: string;
    availability: {
      days?: Record<string, string[]>;
      duration?: string;
      dates?: string[];
      instructions?: string;
      access?: string;
    };
    contact: string;
  };
};

function confirmationStatus(item: Item, role: string, proposal: boolean) {
  const visit = item.kind === "visit";
  const buyerConfirmed = Boolean(item.buyerConfirmed);
  const sellerConfirmed = Boolean(item.sellerConfirmed);
  if (item.status === "scheduled") return "Appointment confirmed.";
  if (item.status === "reschedule_requested") {
    const declinedBy =
      item.buyerConfirmed === "declined"
        ? "buyer"
        : item.sellerConfirmed === "declined"
          ? "seller"
          : null;
    if (declinedBy) {
      if (role === declinedBy) return "You declined the proposed time. Awaiting a new proposal.";
      return `The ${declinedBy} declined the proposed time. Awaiting a new proposal.`;
    }
    return "Awaiting a new appointment time.";
  }
  if (!proposal) {
    if (role === "admin") return "Awaiting scheduling. Confirmation has not been requested.";
    if (role === "buyer") return "Your request was submitted. Awaiting an appointment proposal.";
    return "Awaiting an appointment proposal.";
  }
  if (role === "admin") {
    const state = (confirmed: boolean) => (confirmed ? "Confirmed" : "Awaiting confirmation");
    return [visit && `Buyer: ${state(buyerConfirmed)}`, `Seller: ${state(sellerConfirmed)}`]
      .filter(Boolean)
      .join(" · ");
  }
  const confirmed = role === "seller" ? sellerConfirmed : buyerConfirmed;
  if (!confirmed) return "Your confirmation is required.";
  if (sellerConfirmed && (!visit || buyerConfirmed)) {
    return "All participants have confirmed. Awaiting Nimra’s final scheduling.";
  }
  return role === "seller"
    ? "You have confirmed. Awaiting Seeker confirmation."
    : "You have confirmed. Awaiting Owner confirmation.";
}

function timing(iso: string) {
  return new Date(iso).toLocaleString("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Kolkata",
  });
}
function TimeFields({ duration }: { duration?: number | undefined } = {}) {
  return (
    <div className="flex flex-wrap gap-2">
      <label>
        Start (IST)
        <Input type="datetime-local" name="start" required />
      </label>
      <label>
        Minutes
        <Input
          name="minutes"
          type="number"
          min={5}
          max={480}
          defaultValue={duration ?? 30}
          readOnly={duration !== undefined}
          required
          className="w-24"
        />
      </label>
    </div>
  );
}
export function Appointments({
  role,
  properties = [],
  kind,
  focusId,
  detailLink,
}: {
  role: "admin" | "buyer" | "seller";
  properties?: { id: string; title: string }[];
  kind?: "visit" | "shoot" | "assistance";
  focusId?: string | undefined;
  detailLink?: ((id: string) => ReactNode) | undefined;
}) {
  const [items, set] = useState<Item[] | null>(null),
    [busy, wait] = useState(false),
    [date, filter] = useState(""),
    [period, setPeriod] = useState<"day" | "week" | "month">("week"),
    [revision, refresh] = useState(0),
    [failed, fail] = useState(false);
  const [stops, setStops] = useState<ReturnType<typeof parseManagedStops>>([]);
  const admin = role === "admin";
  useEffect(() => {
    if (kind && kind !== "visit") return;
    if (!focusId && role !== "seller") return;
    let active = true;
    void managedVisitItineraryForPortal(role,focusId ?? undefined)
      .then(({ data }) => {
        if (active) setStops(parseManagedStops(data));
      });
    return () => {
      active = false;
    };
  }, [focusId, kind, revision, role]);
  useEffect(() => {
    let active = true;
    void calendarItemsForPortal(role).then(({ data, error }) => {
      if (active) {
        fail(!!error);
        if (!error) set(data as unknown as Item[]);
      }
    });
    return () => {
      active = false;
    };
  }, [revision, role]);
  async function send(action: string, item?: Item, form?: HTMLFormElement) {
    if (busy) return;
    wait(true);
    try {
      const fields = form ? Object.fromEntries(new FormData(form).entries()) : {};
      const exception = String(fields["operating_exception"] ?? "").trim();
      const { error } =
        exception && action === "propose" && item
          ? await supabase.rpc("propose_appointment_exception", {
              appointment: item.id,
              version: item.version,
              start_at: String(fields["start"] ?? ""),
              minutes: Number(fields["minutes"]),
              reason: exception,
            })
          : await calendarActionForPortal(role, {
                ...fields,
                property: fields["property"] || null,
                action,
                id: item?.id,
                version: item?.version,
              } as Record<string, string | null>);
      if (error) {
        toast.error(
          error.code === "23P01" || error.message === "Schedule conflict"
            ? "That time is already booked. Choose another slot."
            : "Could not save. Check the details and latest status.",
        );
        return;
      }
      form?.reset();
      toast.success("Saved");
      filter("");
    } finally {
      wait(false);
      refresh((n) => n + 1);
    }
  }
  function movePeriod(step: number) {
    const value = new Date(
      (date || new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Kolkata" })) + "T12:00:00Z",
    );
    if (period === "month") value.setUTCMonth(value.getUTCMonth() + step);
    else value.setUTCDate(value.getUTCDate() + step * (period === "week" ? 7 : 1));
    filter(value.toISOString().slice(0, 10));
  }
  function inPeriod(value: string) {
    if (!date) return true;
    const day = new Date(
      new Date(value).toLocaleDateString("sv-SE", { timeZone: "Asia/Kolkata" }) + "T12:00:00Z",
    );
    const anchor = new Date(date + "T12:00:00Z");
    if (period === "month")
      return (
        day.getUTCMonth() === anchor.getUTCMonth() &&
        day.getUTCFullYear() === anchor.getUTCFullYear()
      );
    if (period === "week") {
      const start = new Date(anchor);
      start.setUTCDate(start.getUTCDate() - ((start.getUTCDay() + 6) % 7));
      const end = new Date(start);
      end.setUTCDate(end.getUTCDate() + 7);
      return day >= start && day < end;
    }
    return day.getTime() === anchor.getTime();
  }
  const [listFilter, setListFilter] = useState("all");
  const [listSearch, setListSearch] = useState("");
  const [listDate, setListDate] = useState("");
  const compact = Boolean(detailLink && !focusId);
  const isClosed = (item: Item) => ["completed", "no_show", "cancelled"].includes(item.status);
  const hasProposal = (item: Item) =>
    ["proposed", "awaiting_confirmation"].includes(item.status) &&
    Boolean(item.start && item.finish && Date.parse(item.finish) > Date.parse(item.start));
  const matchesHistory = (
    title: string,
    reference: string | null | undefined,
    start: string | null,
    status: string,
    needsAction: boolean,
  ) =>
    !compact ||
    ((!listDate || (!!start && appointmentDay(new Date(start)) === listDate)) &&
      [title, reference].some((field) =>
        (field ?? "").toLowerCase().includes(listSearch.trim().toLowerCase()),
      ) &&
      (listFilter === "all" ||
        (listFilter === "history" && ["completed", "no_show", "cancelled"].includes(status)) ||
        (listFilter === "upcoming" &&
          status === "scheduled" &&
          !!start &&
          Date.parse(start) > Date.now()) ||
        (listFilter === "action" && needsAction)));
  const visible = items?.filter(
    (i) =>
      (!kind || i.kind === kind || focusId === i.id) &&
      (!focusId || i.id === focusId) &&
      (!date || !!(i.start && inPeriod(i.start))) &&
      matchesHistory(
        i.title,
        i.reference,
        i.start,
        i.status,
        hasProposal(i) && !(role === "seller" ? i.sellerConfirmed : i.buyerConfirmed),
      ),
  );
  const additionalStops =
    role === "seller" && items
      ? stops.filter(
          (stop) =>
            !items.some((item) => item.id === stop.appointment_id) &&
            matchesHistory(
              stop.title,
              stop.reference,
              stop.start,
              stop.status,
              ["proposed", "awaiting_confirmation"].includes(stop.status) &&
                stop.access_status === "pending",
            ),
        )
      : [];
  function times(action: string, item?: Item) {
    return (
      <form
        className="my-3 flex flex-wrap items-end gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          void send(action, item, e.currentTarget);
        }}
      >
        <TimeFields
          duration={
            item?.kind === "shoot"
              ? 30
              : stops.find((stop) => stop.appointment_id === item?.id)?.duration_minutes
          }
        />
        {item && admin && action === "propose" && (
          <details className="w-full rounded border p-2">
            <summary className="cursor-pointer font-medium">Operating hours exception</summary>
            <label className="mt-2 block">
              Reason for overriding hours or minimum notice
              <Textarea name="operating_exception" minLength={5} maxLength={1000} />
            </label>
            <p className="mt-1 text-muted-foreground">
              Existing reservations and required visit durations still apply.
            </p>
          </details>
        )}
        <Button disabled={busy}>{item ? "Propose time" : "Block admin time"}</Button>
      </form>
    );
  }
  return (
    <section id="appointments" className="my-6 space-y-4 rounded-xl border bg-card p-5 text-sm">
      <header className="flex flex-wrap items-center justify-between gap-2">
        {!compact && !focusId && (
          <h2 className="text-xl font-semibold text-primary">
            {focusId
              ? "Appointment details"
              : admin
                ? "Appointment requests"
                : kind === "shoot"
                  ? "My Photoshoots"
                  : kind === "assistance"
                    ? "Listing Assistance"
                    : "My Site Visits"}
          </h2>
        )}
        {compact && (
          <div className="flex flex-wrap gap-2">
            <Input
              aria-label="Search appointment history"
              className="w-fit"
              placeholder="Property or visit reference"
              value={listSearch}
              onChange={(event) => setListSearch(event.target.value)}
            />
            <Input
              aria-label="Appointment date (IST)"
              className="w-fit"
              type="date"
              value={listDate}
              onChange={(event) => setListDate(event.target.value)}
            />
          </div>
        )}
        {compact && (
          <div
            role="group"
            aria-label="Show appointments"
            className="flex flex-wrap gap-1 rounded-lg bg-secondary p-1"
          >
            {[
              ["all", "All"],
              ["action", "Action required"],
              ["upcoming", "Upcoming"],
              ["history", "History"],
            ].map(([value, label]) => (
              <Button
                key={value}
                type="button"
                size="sm"
                variant={value === listFilter ? "default" : "ghost"}
                aria-pressed={value === listFilter}
                className="min-h-10"
                onClick={() => setListFilter(value ?? "all")}
              >
                {label}
              </Button>
            ))}
          </div>
        )}
        <Button variant="outline" size="sm" onClick={() => refresh((n) => n + 1)}>
          Refresh
        </Button>
      </header>
      {admin && !focusId && (
        <>
          <div className="flex flex-wrap items-end gap-2">
            {(["day", "week", "month"] as const).map((p) => (
              <Button
                key={p}
                size="sm"
                variant={period === p ? "default" : "outline"}
                onClick={() => {
                  setPeriod(p);
                  if (!date)
                    filter(new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Kolkata" }));
                }}
              >
                {p.charAt(0).toUpperCase() + p.slice(1)}
              </Button>
            ))}
            <Button
              size="sm"
              variant="outline"
              onClick={() => movePeriod(-1)}
              aria-label="Previous period"
            >
              Previous
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() =>
                filter(new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Kolkata" }))
              }
            >
              Today
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => movePeriod(1)}
              aria-label="Next period"
            >
              Next
            </Button>
            <label>
              Calendar date (IST)
              <Input type="date" value={date} onChange={(e) => filter(e.target.value)} />
            </label>
            <Button variant="outline" onClick={() => filter("")}>
              All requests
            </Button>
          </div>
          <Link to="/admin/availability" className="text-primary underline">
            Manage admin availability
          </Link>
        </>
      )}
      {role === "seller" && !focusId && kind !== "visit" && (
        <details>
          <summary className="cursor-pointer font-semibold">
            {kind === "shoot"
              ? "Request Professional Photoshoot · ₹999"
              : "Get Help Listing Your Property"}
          </summary>
          <form
            className="mt-4 grid gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              const form = e.currentTarget;
              void send(String(new FormData(form).get("service")), undefined, form);
            }}
          >
            <select aria-label="Service" name="service" className="h-10 rounded-md border px-3">
              {kind !== "shoot" && (
                <option value="assistance">Get Help Listing Your Property</option>
              )}
              {kind !== "assistance" && (
                <option value="shoot">Request Professional Photoshoot — ₹999</option>
              )}
            </select>
            <select aria-label="Property" name="property" className="h-10 rounded-md border px-3">
              <option value="">New property</option>
              {properties.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.title}
                </option>
              ))}
            </select>
            <label>
              Property details, location, preferred times and help needed
              <Textarea name="note" minLength={5} required />
            </label>
            <p>We’ll use the contact details in your seller profile.</p>
            <Button disabled={busy}>Send request</Button>
          </form>
        </details>
      )}
      {Array.from(new Set(additionalStops.map((stop) => stop.appointment_id))).map((id) => (
        <ManagedVisitDetails
          key={id}
          stops={additionalStops.filter((stop) => stop.appointment_id === id)}
          role="seller"
          onChange={() => refresh((value) => value + 1)}
        />
      ))}
      {failed ? (
        <p role="alert">Unable to load appointments. Please refresh.</p>
      ) : !visible ? (
        <p>Loading…</p>
      ) : !visible.length && !additionalStops.length ? (
        <p>No appointments or requests {date ? "on this date" : "yet"}.</p>
      ) : (
        visible.map((i) => {
          if (i.guided_group_id && role !== "admin")
            return (
              <article key={i.id} className="space-y-2 rounded-lg border p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-semibold text-primary">{i.title}</h3>
                  <StatusBadge status={i.status} />
                </div>
                {i.reference && <p className="text-xs text-muted-foreground">{i.reference}</p>}
                {role === "buyer" ? (
                  <ConciergeVisitSchedule
                    appointment={i.id}
                    onChanged={() => refresh((n) => n + 1)}
                  />
                ) : (
                  <div className="space-y-1 text-sm">
                    <p>
                      {i.start ? timing(i.start) + " IST" : "Time to be confirmed"} · Free guided
                      visit
                    </p>
                    {!isClosed(i) && (
                      <p>
                        Contact Nimra if your availability changes. Nimra will coordinate with the
                        Seeker.
                      </p>
                    )}
                  </div>
                )}
              </article>
            );
          const open = !isClosed(i);
          const itinerary = stops.filter((stop) => stop.appointment_id === i.id);
          const managed = itinerary.length > 0;
          const free = itinerary[0]?.free_guided_visit === true;
          const arrangingOwnerAccess =
            role === "buyer" &&
            managed &&
            hasProposal(i) &&
            !i.sellerConfirmed &&
            !i.buyerConfirmed;
          const proposal = hasProposal(i) && !arrangingOwnerAccess;
          const ready = i.sellerConfirmed && (i.kind !== "visit" || i.buyerConfirmed);
          const availability = i.admin?.availability;
          if (compact)
            return (
              <article
                key={i.id}
                className="grid gap-2 rounded-lg border p-4 sm:grid-cols-[1fr_auto]"
              >
                <h3 className="font-semibold text-primary">
                  {i.title || (i.kind === "shoot" ? "Photoshoot" : "Appointment")}
                  {i.reference && (
                    <span className="mt-1 block text-xs font-normal text-muted-foreground">
                      {i.reference}
                    </span>
                  )}
                </h3>
                <div>
                  <StatusBadge status={i.status} />
                </div>
                {i.start && !arrangingOwnerAccess && (
                  <p>
                    {proposal ? "Proposed time" : "Appointment time"}: {timing(i.start)} IST
                  </p>
                )}
                {open && (
                  <p className="text-muted-foreground sm:col-span-2">
                    {arrangingOwnerAccess
                      ? "Nimra is arranging access for this visit."
                      : confirmationStatus(i, role, proposal)}
                  </p>
                )}
                {free && <p className="text-sm font-medium text-primary">Free guided visit</p>}
                {i.kind === "shoot" && i.payment && (
                  <p className="text-sm">
                    Payment <StatusBadge status={i.payment} />
                  </p>
                )}
                <div className="sm:col-span-2">{detailLink?.(i.id)}</div>
              </article>
            );
          function action(key: string, label: string) {
            if (key === "confirm" || key === "schedule" || key === "buyer" || key === "seller") {
              return (
                <AppointmentAction
                  title={label}
                  description={
                    i.start
                      ? `Proposed time: ${timing(i.start)} IST.`
                      : "Review the appointment before continuing."
                  }
                >
                  <Button disabled={busy} onClick={() => void send(key, i)}>
                    {label}
                  </Button>
                </AppointmentAction>
              );
            }
            return (
              <Button
                size="sm"
                variant={key === "schedule" || key === "confirm" ? "default" : "outline"}
                disabled={busy}
                onClick={() => void send(key, i)}
              >
                {label}
              </Button>
            );
          }
          return (
            <article className="space-y-3 border-t pt-4" key={i.version}>
              <div className="flex flex-wrap justify-between gap-2">
                <strong>
                  {
                    (
                      {
                        visit: "Site visit",
                        shoot: "Photoshoot",
                        assistance: "Service appointment",
                        blocked: "Admin unavailable",
                      } as Record<string, string>
                    )[i.kind]
                  }{" "}
                  · {i.title}
                </strong>
                <div className="flex items-center gap-2">
                  {i.reference && <span className="text-muted-foreground">{i.reference}</span>}
                  <StatusBadge status={i.status} />
                </div>
              </div>
              {focusId && (
                <section className="rounded-lg border p-4">
                  <h3 className="font-semibold text-primary">Related property</h3>
                  <p>{i.property?.title || i.title || "No property linked"}</p>
                  {i.property?.reference && (
                    <p className="text-muted-foreground">
                      {i.property.reference} · {i.property.locality}
                    </p>
                  )}
                </section>
              )}
              {((i.start && i.finish && !arrangingOwnerAccess) || i.requestedDate) && (
                <section className="rounded-lg border p-4">
                  <h3 className="font-semibold text-primary">Appointment schedule</h3>
                  {i.requestedDate && (
                    <p>
                      Requested: {i.requestedDate} {i.requestedTime}
                    </p>
                  )}
                  {i.start && i.finish && !arrangingOwnerAccess && (
                    <p>
                      {["proposed", "awaiting_confirmation"].includes(i.status)
                        ? "Tentative proposal"
                        : "Appointment"}{" "}
                      · {timing(i.start)} – {timing(i.finish)} IST
                    </p>
                  )}
                </section>
              )}
              {i.reservation &&
                ["reschedule_requested", "proposed", "awaiting_confirmation"].includes(
                  i.status,
                ) && (
                  <p className="rounded-md bg-secondary px-3 py-2">
                    Original appointment still reserved · {timing(i.reservation)} IST
                  </p>
                )}
              {i.preferences && (
                <details className="rounded-lg border p-4">
                  <summary className="cursor-pointer font-semibold text-primary">
                    Request notes and preferences
                  </summary>
                  <p className="mt-2 break-words whitespace-pre-line">{i.preferences}</p>
                </details>
              )}
              {admin && (
                <>
                  {i.admin?.buyer || i.admin?.seller ? (
                    <div className="grid gap-3 lg:grid-cols-2">
                      {i.kind === "visit" && (
                        <ParticipantDetails role="buyer" participant={i.admin.buyer} />
                      )}
                      {(!managed || itinerary.length === 1) && (
                        <ParticipantDetails role="seller" participant={i.admin.seller} />
                      )}
                    </div>
                  ) : (
                    i.admin?.contact && (
                      <section className="rounded-lg border p-4">
                        <h3 className="font-semibold text-primary">Participant contacts</h3>
                        <p>{i.admin.contact}</p>
                      </section>
                    )
                  )}
                  {availability && !managed && (
                    <section className="space-y-2 rounded-lg border p-4">
                      <h3 className="font-semibold text-primary">Owner availability</h3>
                      <dl className="grid gap-2 sm:grid-cols-2">
                        {Object.entries(availability.days ?? {})
                          .filter(([, slots]) => slots.length)
                          .map(([day, slots]) => (
                            <div key={day}>
                              <dt className="font-medium capitalize">{day}</dt>
                              <dd>{slots.join(", ")}</dd>
                            </div>
                          ))}
                        {availability.duration && (
                          <div>
                            <dt className="font-medium">Preferred duration</dt>
                            <dd>{availability.duration} min</dd>
                          </div>
                        )}
                        {!!availability.dates?.length && (
                          <div>
                            <dt className="font-medium">Unavailable dates</dt>
                            <dd>{availability.dates.join(", ")}</dd>
                          </div>
                        )}
                      </dl>
                      {availability.access && <p>Access arranged through {availability.access}</p>}
                      {availability.instructions && (
                        <p className="whitespace-pre-line">{availability.instructions}</p>
                      )}
                    </section>
                  )}
                </>
              )}
              {managed && (
                <ManagedVisitDetails
                  stops={itinerary}
                  role={role}
                  accepted={
                    free
                      ? ["manual", "account"].includes(i.buyerConfirmed ?? "")
                      : i.buyerConfirmed === "account"
                  }
                  onChange={() => refresh((value) => value + 1)}
                />
              )}
              {managed && role !== "seller" && (
                <ManagedItineraryChange
                  appointment={i.id}
                  version={i.version}
                  status={i.status}
                  admin={admin}
                  free={free}
                  onSaved={() => refresh((value) => value + 1)}
                />
              )}
              {managed && !free && role !== "seller" && (
                <ManagedVisitOutcome
                  appointment={i.id}
                  version={i.version}
                  status={i.status}
                  admin={admin}
                  onChange={() => refresh((value) => value + 1)}
                />
              )}
              {i.kind !== "blocked" && open && (
                <>
                  {!managed && <p>{confirmationStatus(i, role, proposal)}</p>}
                  {admin && ["requested", "reschedule_requested"].includes(i.status) && (
                    <AppointmentAction
                      title={
                        i.status === "reschedule_requested"
                          ? "Review rescheduling request"
                          : "Propose appointment"
                      }
                      description="Choose a time and duration in IST. Participants will be asked to confirm the proposal."
                    >
                      {i.status === "reschedule_requested" && i.preferences && (
                        <p className="break-words text-sm">{i.preferences}</p>
                      )}
                      {times("propose", i)}
                    </AppointmentAction>
                  )}
                  <div className="flex flex-wrap gap-2">
                    {proposal &&
                      admin &&
                      i.kind === "visit" &&
                      (!managed || (free && i.sellerConfirmed)) &&
                      !i.buyerConfirmed &&
                      action("buyer", "Record Seeker confirmation")}
                    {proposal &&
                      admin &&
                      !managed &&
                      !i.sellerConfirmed &&
                      action("seller", "Record Owner confirmation")}
                    {proposal && admin && ready && action("schedule", "Finalize appointment")}
                    {proposal &&
                      !admin &&
                      (!managed || (free && role === "buyer")) &&
                      !(role === "seller" ? i.sellerConfirmed : i.buyerConfirmed) &&
                      action("confirm", free ? "Confirm this time" : "Confirm appointment")}
                    {proposal &&
                      !admin &&
                      i.start &&
                      Date.parse(i.start) > Date.now() &&
                      !(role === "seller" ? i.sellerConfirmed : i.buyerConfirmed) && (
                        <AppointmentAction
                          title="Decline proposed time"
                          description="Decline this proposal and tell Nimra why. The request stays open for another time. Any original reservation stays as it is."
                        >
                          <form
                            className="space-y-3"
                            onSubmit={(event) => {
                              event.preventDefault();
                              void send("decline", i, event.currentTarget);
                            }}
                          >
                            <label className="block">
                              Reason
                              <Textarea name="note" required minLength={5} maxLength={2000} />
                            </label>
                            <Button disabled={busy}>Decline proposal</Button>
                          </form>
                        </AppointmentAction>
                      )}
                    {admin &&
                      (i.status === "scheduled" || i.kind === "assistance") &&
                      action("completed", "Complete")}
                    {admin && i.status === "scheduled" && action("no_show", "Mark no-show")}
                  </div>
                  {(proposal || i.status === "scheduled") && (
                    <AppointmentAction
                      title="Request rescheduling"
                      description="Share alternative times and tell us whether you can still attend the original appointment."
                    >
                      <form
                        className="flex flex-wrap gap-2"
                        onSubmit={(e) => {
                          e.preventDefault();
                          void send("reschedule", i, e.currentTarget);
                        }}
                      >
                        <Input
                          required
                          name="note"
                          placeholder="Reason and alternative dates and times"
                          aria-label="Reason and alternative dates and times"
                        />
                        <label className="w-full">
                          Can you still attend the original appointment if an alternative time is
                          unavailable?
                          <select
                            name="keep_original"
                            required
                            className="mt-2 h-10 w-full rounded-md border bg-background px-3 pr-10"
                          >
                            <option value="">Choose an option</option>
                            <option value="yes">Yes, keep my existing appointment for now</option>
                            <option value="no">No, I am unavailable at the original time</option>
                          </select>
                        </label>
                        <Button disabled={busy} variant="outline">
                          Request rescheduling
                        </Button>
                      </form>
                    </AppointmentAction>
                  )}
                  {i.status === "reschedule_requested" &&
                    i.buyerConfirmed !== "declined" &&
                    i.sellerConfirmed !== "declined" && (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={busy}
                        onClick={() => void send("withdraw_reschedule", i)}
                      >
                        Withdraw reschedule request
                      </Button>
                    )}
                </>
              )}
              {open && i.kind !== "blocked" && (
                <AppointmentAction
                  title={i.status === "requested" ? "Cancel request" : "Cancel appointment"}
                  description="Choose a reason. Cancellation releases any reserved time and is recorded in the appointment history."
                >
                  <form
                    className="space-y-2 rounded-md border p-3"
                    onSubmit={(e) => {
                      e.preventDefault();
                      void send("cancel", i, e.currentTarget);
                    }}
                  >
                    <label className="block">
                      Cancellation reason
                      <select
                        name="reason"
                        required
                        className="mt-1 h-10 w-full rounded-md border bg-background px-3 pr-10"
                      >
                        <option value="">Choose a reason</option>
                        {[
                          "Change in availability",
                          "No longer interested",
                          "Property no longer available",
                          "Personal reasons",
                          "Scheduling conflict",
                          "Other",
                        ].map((r) => (
                          <option key={r}>{r}</option>
                        ))}
                      </select>
                    </label>
                    <Input
                      name="note"
                      placeholder="Additional remarks (required for Other)"
                      aria-label="Cancellation remarks"
                    />
                    <Button disabled={busy} variant="outline">
                      Confirm cancellation
                    </Button>
                  </form>
                </AppointmentAction>
              )}
              {admin && i.history && i.history.length > 0 && (
                <details>
                  <summary className="cursor-pointer font-medium">Activity history</summary>
                  <ol className="mt-2 space-y-2">
                    {i.history.map((h, index) => (
                      <li className="border-l-2 pl-3 text-xs" key={index}>
                        {h.action.replaceAll("_", " ")} · {h.actor} · {timing(h.at)}
                        <p>{h.details}</p>
                      </li>
                    ))}
                  </ol>
                </details>
              )}
              {i.kind === "shoot" && (
                <OwnerPhotoshootPayment
                  appointment={i.id}
                  appointmentStatus={i.status}
                  admin={admin}
                  onChange={() => refresh((value) => value + 1)}
                  legacy={
                    <section className="space-y-2 rounded-lg border p-4">
                      <h3 className="font-semibold text-primary">Photoshoot service and payment</h3>
                      {i.serviceCharge != null && (
                        <p>Service charge: ₹{i.serviceCharge.toLocaleString("en-IN")}</p>
                      )}
                      <p>Offline payment: {i.payment || "Not recorded"}</p>
                      {admin && i.payment === "unpaid" && (
                        <AppointmentAction
                          title="Record offline payment"
                          description="Confirm that Nimra has received the photoshoot payment outside the website."
                        >
                          <Button disabled={busy} onClick={() => void send("paid", i)}>
                            Confirm payment received
                          </Button>
                        </AppointmentAction>
                      )}
                    </section>
                  }
                />
              )}
              {admin && (
                <AppointmentAction
                  title={i.admin?.notes ? "Edit private admin notes" : "Add private admin notes"}
                  description="These notes are visible only to administrators."
                >
                  <form
                    className="space-y-2"
                    onSubmit={(e) => {
                      e.preventDefault();
                      void send("notes", i, e.currentTarget);
                    }}
                  >
                    <label>
                      Private outcome and follow-up
                      <Textarea name="note" defaultValue={i.admin?.notes ?? ""} />
                    </label>
                    <Button variant="outline" disabled={busy}>
                      Save notes
                    </Button>
                  </form>
                </AppointmentAction>
              )}
            </article>
          );
        })
      )}
    </section>
  );
}
