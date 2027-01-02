import { useEffect, useState, type FormEvent } from "react";
import { Link } from "@tanstack/react-router";
import {
  CalendarDays,
  CalendarClock,
  Check,
  CircleCheck,
  CircleX,
  ExternalLink,
  Info,
  Download,
  MapPin,
  Phone,
  RefreshCw,
  Search,
} from "lucide-react";
import { z } from "zod";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { normalizeWhatsAppRecipient, whatsappDraft } from "@/lib/concierge";
import { appointmentDay } from "@/lib/appointment-dates";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { StatusBadge } from "@/components/ui/status-badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { AppointmentCalendar } from "./AppointmentCalendar";
import { useRecordPage } from "@/lib/admin-record-filters";
import { RecordPagination } from "@/components/admin/RecordPagination";

const nullable = z.string().nullable().optional().default(null);
const visitOperationSchema = z.object({
  id: z.string(),
  reference: nullable,
  property_id: z.string(),
  property_title: z.string(),
  property_reference: nullable,
  property_slug: nullable,
  property_image: nullable,
  locality: nullable,
  seeker_name: nullable,
  seeker_phone: nullable,
  seeker_email: nullable,
  owner_name: nullable,
  owner_phone: nullable,
  starts_at: nullable,
  ends_at: nullable,
  status: z.string(),
  requirement_id: nullable,
  group_id: nullable,
  group_capacity: z.number().optional().default(1),
  participant_count: z.number().optional().default(1),
  assessment: nullable,
  follow_up_date: nullable,
  notes: nullable,
  actual_response: nullable,
  response_comment: nullable,
  owner_access_confirmed: z.boolean().optional().default(false),
  history: z
    .array(
      z.object({ action: z.string(), created_at: z.string(), details: z.unknown().optional() }),
    )
    .optional()
    .default([]),
});
export type VisitOperation = z.infer<typeof visitOperationSchema>;
type RpcResult = { data: unknown; error: unknown };
async function visitRpc(name: string, args: Record<string, unknown> = {}): Promise<RpcResult> {
  // New migration's RPC contract is validated again at the UI boundary.
  return await (
    supabase.rpc as unknown as (n: string, a: Record<string, unknown>) => PromiseLike<RpcResult>
  )(name, args);
}
const slotSchema = z.array(
  z.object({ time: z.string(), starts_at: z.string(), places_remaining: z.number() }),
);
const legacySchema = z.array(
  z.object({
    id: z.string(),
    kind: z.string(),
    status: z.string(),
    title: nullable,
    reference: nullable,
    start: nullable,
    buyer: nullable,
    owner: nullable,
    locality: nullable,
  }),
);
type Legacy = z.infer<typeof legacySchema>[number];
const terminal = new Set(["completed", "cancelled", "no_show", "skipped"]);
const outcomes: Record<string, string> = {
  interested: "Interested",
  not_interested: "Not interested",
  follow_up_required: "Follow-up required",
  need_details: "Needs more details",
  need_time: "Needs time",
};
const pretty = (s: string | null) =>
  s
    ? (outcomes[s] ?? s.replaceAll("_", " ").replace(/^\w/, (c) => c.toUpperCase()))
    : "Not recorded";
const zone = "Asia/Kolkata";
function eventReason(input: unknown): string | null {
  const parsed = z.object({ reason: z.string().nullable().optional() }).safeParse(input);
  return parsed.success ? (parsed.data.reason ?? null) : null;
}
function dateLabel(iso: string | null) {
  return iso
    ? new Intl.DateTimeFormat("en-IN", {
        timeZone: zone,
        weekday: "short",
        day: "numeric",
        month: "short",
        year: "numeric",
      }).format(new Date(iso))
    : "Time not set";
}
function timeLabel(iso: string | null) {
  return iso
    ? new Intl.DateTimeFormat("en-IN", {
        timeZone: zone,
        hour: "numeric",
        minute: "2-digit",
      }).format(new Date(iso))
    : "";
}
function when(row: VisitOperation) {
  return row.starts_at
    ? dateLabel(row.starts_at) +
        " · " +
        timeLabel(row.starts_at) +
        (row.ends_at ? "–" + timeLabel(row.ends_at) : "") +
        " IST"
    : "Time not set";
}
function CallContact({
  role,
  name,
  phone,
}: {
  role: string;
  name: string | null;
  phone: string | null;
}) {
  const recipient = normalizeWhatsAppRecipient(phone ?? "");
  return (
    <div className="min-w-0 flex items-center justify-between gap-2">
      <div className="min-w-0">
        <p className="text-xs text-muted-foreground">{role}</p>
        <p className="truncate text-sm font-medium" title={name || "Not provided"}>
          {name || "Not provided"}
        </p>
      </div>
      {recipient && (
        <Button asChild size="icon" variant="outline" className="shrink-0 min-h-11 min-w-11">
          <a href={"tel:" + recipient} aria-label={"Call " + role.toLowerCase()}>
            <Phone className="size-4" aria-hidden="true" />
          </a>
        </Button>
      )}
    </div>
  );
}
function WhatsAppLink({ row, kind }: { row: VisitOperation; kind: "feedback" | "owner" }) {
  const phone = normalizeWhatsAppRecipient(
    (kind === "owner" ? row.owner_phone : row.seeker_phone) ?? "",
  );
  if (!phone) return null;
  const message =
    kind === "feedback"
      ? "Hello " +
        (row.seeker_name || "there") +
        ", thank you for visiting " +
        row.property_title +
        " with Nimra Properties. Are you interested in this property? Reply: 1. Yes, interested; 2. No, please suggest similar properties; 3. Need more details or another visit. Thank you!"
      : "Hello " +
        (row.owner_name || "there") +
        ", the guided visit for " +
        row.property_title +
        " is scheduled for " +
        when(row) +
        ". Thank you, Nimra Properties.";
  const url = whatsappDraft(phone, message);
  if (!url) return null;
  return (
    <Button variant="outline" asChild size="sm">
      <a href={url} target="_blank" rel="noreferrer">
        {kind === "feedback" ? "Send feedback on WhatsApp" : "Notify owner on WhatsApp"}
      </a>
    </Button>
  );
}
function PropertyImage({ path, title }: { path: string | null; title: string }) {
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    let alive = true;
    setUrl(undefined);
    if (path && !path.startsWith("https://"))
      void supabase.storage
        .from("property-photos")
        .createSignedUrl(path, 600)
        .then(({ data }) => {
          if (alive && data?.signedUrl) setUrl(data.signedUrl);
        });
    else if (path?.startsWith("https://")) setUrl(path);
    return () => {
      alive = false;
    };
  }, [path]);
  return url ? (
    <img
      src={url}
      alt={title}
      className="size-20 rounded-lg object-cover"
      onError={() => setUrl(undefined)}
    />
  ) : (
    <div
      className="flex size-20 shrink-0 items-center justify-center rounded-lg bg-secondary text-primary"
      aria-label="No property photo"
    >
      <MapPin aria-hidden="true" />
    </div>
  );
}
function PropertySummary({ row }: { row: VisitOperation }) {
  const photo = <PropertyImage path={row.property_image} title={row.property_title} />;
  const title = (
    <h3 className="break-words text-base font-semibold text-primary">{row.property_title}</h3>
  );
  return (
    <div className="flex items-start gap-3">
      <div className="shrink-0">
        {row.property_slug ? (
          <Link
            to="/properties/$slug"
            params={{ slug: row.property_slug }}
            target="_blank"
            rel="noreferrer"
            aria-label={`Open public property photo and listing: ${row.property_title}`}
            tabIndex={-1}
            className="block rounded-lg"
          >
            {photo}
          </Link>
        ) : (
          photo
        )}
      </div>
      <div className="min-w-0 flex-1 space-y-2">
        <div>
          {row.property_slug ? (
            <Link
              to="/properties/$slug"
              params={{ slug: row.property_slug }}
              target="_blank"
              rel="noreferrer"
              aria-label={`Open public property listing: ${row.property_title}`}
              className="flex min-w-0 items-center gap-1 rounded-sm outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
            >
              {title}
              <ExternalLink
                className="size-3.5 shrink-0 text-muted-foreground"
                aria-hidden="true"
              />
            </Link>
          ) : (
            title
          )}
          <p className="text-sm text-muted-foreground">
            {row.locality || "Location not specified"}
          </p>
          {row.participant_count > 1 && (
            <p className="mt-1 text-xs font-medium text-primary">
              {row.participant_count} seekers at this slot · {row.group_capacity} capacity
            </p>
          )}
        </div>
        <div className="grid gap-1 sm:grid-cols-2 sm:gap-3">
          <CallContact role="Seeker" name={row.seeker_name} phone={row.seeker_phone} />
          <CallContact role="Owner" name={row.owner_name} phone={row.owner_phone} />
        </div>
      </div>
    </div>
  );
}
function OutcomeLabel({ value }: { value: string | null }) {
  return (
    <span
      className={
        value === "interested"
          ? "rounded-md bg-emerald-50 px-2 py-1 text-xs font-medium text-emerald-900"
          : value === "not_interested"
            ? "rounded-md bg-secondary px-2 py-1 text-xs font-medium text-muted-foreground"
            : "rounded-md bg-secondary px-2 py-1 text-xs font-medium text-primary"
      }
    >
      {pretty(value)}
    </span>
  );
}
type Mode = "cancel" | "reschedule" | "complete" | "outcome" | "response" | "followup";
function VisitActionDialog({
  row,
  mode,
  close,
  refresh,
}: {
  row: VisitOperation;
  mode: Mode;
  close: () => void;
  refresh: () => void;
}) {
  const [date, setDate] = useState(
    mode === "reschedule"
      ? row.starts_at
        ? appointmentDay(new Date(row.starts_at))
        : appointmentDay(new Date())
      : (row.follow_up_date ?? ""),
  );
  const [time, setTime] = useState("");
  const [slots, setSlots] = useState<z.infer<typeof slotSchema>>([]);
  const [slotLoading, setSlotLoading] = useState(false);
  const [slotError, setSlotError] = useState(false);
  const [assessment, setAssessment] = useState(row.assessment ?? "");
  const [response, setResponse] = useState(row.actual_response ?? "");
  const [notes, setNotes] = useState(row.notes ?? "");
  const [responseNotes, setResponseNotes] = useState(row.response_comment ?? "");
  const [reason, setReason] = useState("");
  const [other, setOther] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    if (mode !== "reschedule" || !date) return;
    let active = true;
    setTime("");
    setSlots([]);
    setSlotLoading(true);
    setSlotError(false);
    void visitRpc("guided_visit_slots", {
      property: row.property_id,
      visit_date: date,
      exclude_appointment: row.id,
    })
      .then(({ data, error }) => {
        if (!active) return;
        const parsed = slotSchema.safeParse(data);
        setSlotError(Boolean(error) || !parsed.success);
        if (parsed.success) setSlots(parsed.data);
        setSlotLoading(false);
      })
      .catch(() => {
        if (active) {
          setSlotLoading(false);
          setSlotError(true);
        }
      });
    return () => {
      active = false;
    };
  }, [mode, date, row.id, row.property_id]);
  const needsOutcome = mode === "complete" || mode === "outcome" || mode === "followup";
  const title = {
    cancel: "Cancel this visit",
    reschedule: "Reschedule this visit",
    complete: "Mark visit completed",
    outcome: "Edit visit outcome",
    response: "Record seeker response",
    followup: "Edit follow-up",
  }[mode];
  const mayRecordNoShow =
    row.status === "scheduled" && !!row.starts_at && Date.parse(row.starts_at) <= Date.now();
  const valid =
    (!needsOutcome || Boolean(assessment)) &&
    (!(needsOutcome && assessment === "follow_up_required") || !!date) &&
    (mode !== "reschedule" ||
      Boolean(date && time && reason && (reason !== "Other" || other.trim()))) &&
    (mode !== "cancel" ||
      Boolean(
        reason && (reason !== "Other" || other.trim()) && (reason !== "No-show" || mayRecordNoShow),
      )) &&
    (mode !== "response" || Boolean(response));
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!valid || busy) return;
    setBusy(true);
    setError("");
    const operation =
      mode === "outcome" || mode === "followup"
        ? "update_outcome"
        : mode === "response"
          ? "record_response"
          : mode === "cancel" && reason === "No-show"
            ? "no_show"
            : mode;
    const args: Record<string, unknown> = { appointment: row.id, operation };
    if (mode === "reschedule") {
      args["visit_date"] = date;
      args["visit_time"] = time;
    }
    if (["cancel", "reschedule"].includes(mode))
      args["reason"] = reason === "Other" ? other.trim() : reason;
    if (needsOutcome) {
      args["assessment"] = assessment;
      args["follow_up_date"] = date || null;
      args["notes"] = notes.trim();
    }
    if (mode === "response") {
      args["actual_response"] = response;
      args["response_comment"] = responseNotes.trim();
    }
    const recipient =
      mode === "complete" ? normalizeWhatsAppRecipient(row.seeker_phone ?? "") : null;
    const url = recipient
      ? whatsappDraft(
          recipient,
          "Hello " +
            (row.seeker_name || "there") +
            ", thank you for visiting " +
            row.property_title +
            " with Nimra Properties. Are you interested? Reply 1. Yes, interested; 2. No, suggest similar properties; 3. Need more details or another visit.",
        )
      : null;
    // Open a window during the user's click and navigate only AFTER the server saves.
    const handoff = url ? window.open("about:blank", "_blank") : null;
    if (handoff) handoff.opener = null;
    try {
      const result = await visitRpc("admin_visit_operation_action", args);
      if (result.error) {
        handoff?.close();
        setError("Couldn't save. This slot or visit may have changed. Refresh and try again.");
        return;
      }
      if (handoff && url) handoff.location.href = url;
      toast.success(
        mode === "complete"
          ? "Visit completed. Review and send the WhatsApp draft."
          : operation === "no_show"
            ? "Seeker marked as no-show."
            : "Visit updated.",
      );
      refresh();
      close();
    } catch {
      handoff?.close();
      setError("Could not save the visit. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !busy) close();
      }}
    >
      <DialogContent className="max-h-[85dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>
            {row.property_title} · {row.seeker_name || "Seeker"} · {when(row)}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-4">
          {mode === "reschedule" && (
            <>
              <label className="block space-y-1">
                <span className="text-sm font-medium">Choose a date</span>
                <Input
                  type="date"
                  value={date}
                  min={appointmentDay(new Date())}
                  required
                  onChange={(e) => setDate(e.target.value)}
                />
              </label>
              <fieldset>
                <legend className="mb-2 text-sm font-medium">
                  Available 30-minute slots (IST)
                </legend>
                {slotLoading ? (
                  <p role="status">Checking available slots…</p>
                ) : slotError ? (
                  <p role="alert">Could not load available slots.</p>
                ) : !slots.length ? (
                  <p>No slots available. Try another date.</p>
                ) : (
                  <div className="grid grid-cols-3 gap-2">
                    {slots.map((slot) => (
                      <Button
                        key={slot.time}
                        variant={time === slot.time ? "default" : "outline"}
                        type="button"
                        aria-pressed={time === slot.time}
                        onClick={() => setTime(slot.time)}
                      >
                        {timeLabel(slot.starts_at)}
                      </Button>
                    ))}
                  </div>
                )}
              </fieldset>
            </>
          )}
          {["cancel", "reschedule", "no_show", "skip"].includes(mode) && (
            <>
              <label className="block space-y-1">
                <span className="text-sm font-medium">Reason</span>
                <select
                  required
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  className="h-11 w-full rounded-md border bg-background px-3"
                >
                  <option value="">Select a reason</option>
                  {mode === "cancel" && (
                    <option value="No-show" disabled={!mayRecordNoShow}>
                      No-show{!mayRecordNoShow ? " (after visit starts)" : ""}
                    </option>
                  )}
                  {[
                    "Owner unavailable",
                    "Seeker unavailable",
                    "Seeker changed their mind",
                    "Schedule conflict",
                    "Property unavailable",
                    "Other",
                  ].map((v) => (
                    <option key={v}>{v}</option>
                  ))}
                </select>
              </label>
              {reason === "Other" && (
                <Textarea
                  aria-label="Other reason"
                  value={other}
                  onChange={(e) => setOther(e.target.value)}
                  required
                  maxLength={500}
                />
              )}
              {mode === "cancel" && (
                <p className="text-sm text-muted-foreground">
                  {reason === "No-show"
                    ? "Only this Seeker is marked as a no-show. Other booked Seekers retain their slot."
                    : "Only this Seeker's visit is cancelled. Other booked Seekers retain their slot."}
                </p>
              )}
            </>
          )}
          {needsOutcome && (
            <>
              <fieldset>
                <legend className="text-sm font-medium mb-2">Azhar's assessment</legend>
                <div className="grid gap-2">
                  {["interested", "not_interested", "follow_up_required"].map((v) => (
                    <Button
                      type="button"
                      key={v}
                      variant={assessment === v ? "default" : "outline"}
                      aria-pressed={assessment === v}
                      onClick={() => setAssessment(v)}
                      className="justify-start"
                    >
                      {assessment === v && <Check className="size-4" />}
                      {pretty(v)}
                    </Button>
                  ))}
                </div>
              </fieldset>
              <label className="block space-y-1">
                <span className="text-sm font-medium">
                  Follow-up date {assessment === "follow_up_required" ? "(required)" : "(optional)"}
                </span>
                <Input
                  type="date"
                  value={date}
                  required={assessment === "follow_up_required"}
                  onChange={(e) => setDate(e.target.value)}
                />
              </label>
              <label className="block space-y-1">
                <span className="text-sm font-medium">Internal note (optional)</span>
                <Textarea
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Documents, questions or next actions"
                  maxLength={2000}
                />
              </label>
            </>
          )}
          {mode === "response" && (
            <>
              <fieldset>
                <legend className="mb-2 text-sm font-medium">Seeker's actual response</legend>
                <div className="grid gap-2">
                  {["interested", "not_interested", "follow_up_required"].map((v) => (
                    <Button
                      type="button"
                      key={v}
                      variant={response === v ? "default" : "outline"}
                      aria-pressed={response === v}
                      onClick={() => setResponse(v)}
                    >
                      {pretty(v)}
                    </Button>
                  ))}
                </div>
              </fieldset>
              <label className="block space-y-1">
                <span className="text-sm font-medium">Response note (optional)</span>
                <Textarea
                  value={responseNotes}
                  onChange={(e) => setResponseNotes(e.target.value)}
                  maxLength={2000}
                />
              </label>
            </>
          )}
          {mode === "complete" && (
            <p className="text-sm text-muted-foreground">
              We'll save the outcome first, then open a prefilled WhatsApp message if the seeker has
              a valid number. Tap Send in WhatsApp to share it.
            </p>
          )}
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" disabled={busy} onClick={close}>
              Back
            </Button>
            <Button disabled={!valid || busy} type="submit">
              {busy
                ? "Saving…"
                : mode === "complete"
                  ? "Complete & open WhatsApp"
                  : mode === "cancel"
                    ? reason === "No-show"
                      ? "Record no-show"
                      : "Cancel visit"
                    : "Save changes"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
export function VisitOperationsCard({
  row,
  refresh,
  detail = false,
}: {
  row: VisitOperation;
  refresh: () => void;
  detail?: boolean;
}) {
  const [mode, setMode] = useState<Mode | null>(null);
  const [confirming, setConfirming] = useState(false);
  async function confirm() {
    setConfirming(true);
    try {
      const res = await visitRpc("admin_visit_operation_action", {
        appointment: row.id,
        operation: "confirm",
      });
      if (res.error) toast.error("Could not confirm this visit. Refresh and check the slot.");
      else {
        toast.success("Visit confirmed. Send the notifications using WhatsApp.");
        refresh();
      }
    } finally {
      setConfirming(false);
    }
  }
  const closed = terminal.has(row.status);
  const started = !!row.starts_at && Date.parse(row.starts_at) <= Date.now();
  return (
    <article className="rounded-xl border bg-card p-4 space-y-4">
      <header className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="font-semibold text-primary">Visit request</p>
          <p className="text-xs text-muted-foreground">{row.reference || row.id}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge status={row.status} />
          {!detail && (
            <Button size="icon" variant="ghost" asChild className="min-h-11 min-w-11">
              <Link
                to="/admin/visits/$visitId"
                params={{ visitId: row.id }}
                search={true}
                aria-label={`Visit details: ${row.reference || row.id}`}
                title="Visit details"
              >
                <Info className="size-5" aria-hidden="true" />
              </Link>
            </Button>
          )}
        </div>
      </header>
      <PropertySummary row={row} />
      <div className="flex min-h-11 items-center gap-2 rounded-lg bg-secondary px-3 py-2 text-sm font-medium text-primary">
        <CalendarDays className="size-4 shrink-0" aria-hidden="true" /> {when(row)}
      </div>
      {!closed && (
        <>
          {row.status !== "scheduled" &&
            (detail ? (
              <div className="rounded-lg border bg-secondary/30 p-3">
                <p className="mb-2 text-sm text-muted-foreground">
                  Confirm Owner availability before marking the visit completed.
                </p>
                <Button size="sm" disabled={confirming} onClick={() => void confirm()}>
                  Confirm owner availability
                </Button>
              </div>
            ) : (
              <p className="text-xs text-muted-foreground">
                Owner confirmation pending. Open visit details to confirm.
              </p>
            ))}
          <div aria-label="Visit actions" className="grid grid-cols-3 gap-2">
            <Button
              size="sm"
              className="flex h-auto min-h-14 min-w-0 flex-col justify-center gap-1 whitespace-normal px-1.5 py-2 text-center text-[11px] sm:min-h-11 sm:flex-row sm:gap-2 sm:px-2 sm:text-xs"
              disabled={row.status !== "scheduled" || !started}
              aria-label="Mark completed"
              onClick={() => setMode("complete")}
            >
              <CircleCheck className="size-5 shrink-0 sm:size-4" aria-hidden="true" />{" "}
              <span className="sm:hidden">Complete</span>
              <span className="hidden sm:inline">Mark completed</span>
            </Button>
            <Button
              size="sm"
              variant="outline"
              className="flex h-auto min-h-14 min-w-0 flex-col justify-center gap-1 whitespace-normal px-1.5 py-2 text-center text-[11px] sm:min-h-11 sm:flex-row sm:gap-2 sm:px-2 sm:text-xs"
              onClick={() => setMode("reschedule")}
            >
              <CalendarClock className="size-5 shrink-0 sm:size-4" aria-hidden="true" /> Reschedule
            </Button>
            <Button
              size="sm"
              variant="outline"
              className="flex h-auto min-h-14 min-w-0 flex-col justify-center gap-1 whitespace-normal px-1.5 py-2 text-center text-[11px] text-destructive hover:text-destructive sm:min-h-11 sm:flex-row sm:gap-2 sm:px-2 sm:text-xs"
              onClick={() => setMode("cancel")}
            >
              <CircleX className="size-5 shrink-0 sm:size-4" aria-hidden="true" /> Cancel
            </Button>
          </div>
          {row.status === "scheduled" && !started && (
            <p className="text-xs text-muted-foreground">
              Mark attendance once the scheduled visit begins.
            </p>
          )}
        </>
      )}
      {row.status === "scheduled" && detail && (
        <div className="flex flex-wrap gap-2">
          <WhatsAppLink row={row} kind="owner" />
        </div>
      )}
      {row.status === "completed" && (
        <>
          <div className="flex flex-wrap gap-2">
            <OutcomeLabel value={row.assessment} />
            <span className="text-xs text-muted-foreground">
              Seeker response: {pretty(row.actual_response)}
            </span>
          </div>
          <div className="flex flex-wrap gap-2">
            <WhatsAppLink row={row} kind="feedback" />
            <Button size="sm" variant="outline" onClick={() => setMode("response")}>
              Record seeker response
            </Button>
            <Button size="sm" variant="outline" onClick={() => setMode("outcome")}>
              Edit outcome
            </Button>
          </div>
        </>
      )}
      {detail && row.requirement_id && (
        <Button asChild variant="outline" size="sm">
          <Link
            to="/admin/requirements/$requirementId"
            params={{ requirementId: row.requirement_id }}
            hash="similar-matches"
          >
            Cross-pitch similar properties
          </Link>
        </Button>
      )}
      {detail && (
        <>
          <details className="rounded-md border p-3">
            <summary className="cursor-pointer text-sm font-medium">
              Private property details
            </summary>
            <Button asChild variant="outline" size="sm" className="mt-2">
              <Link to="/admin/properties/$propertyId" params={{ propertyId: row.property_id }}>
                Open Admin property record
              </Link>
            </Button>
          </details>
          {row.history.length > 0 && (
            <details className="rounded-md border p-3">
              <summary className="cursor-pointer text-sm font-medium">
                Visit activity history
              </summary>
              <ul className="mt-2 space-y-2 text-sm">
                {row.history.map((entry, index) => (
                  <li key={index} className="flex flex-wrap justify-between gap-2 border-t pt-2">
                    <span>
                      {pretty(entry.action.replace(/^guided_visit_/, ""))}
                      {eventReason(entry.details) && (
                        <small className="block text-muted-foreground">
                          {eventReason(entry.details)}
                        </small>
                      )}
                    </span>
                    <time>
                      {dateLabel(entry.created_at)} · {timeLabel(entry.created_at)} IST
                    </time>
                  </li>
                ))}
              </ul>
            </details>
          )}
          {(row.notes || row.follow_up_date || row.response_comment) && (
            <section className="rounded-lg bg-secondary p-3 text-sm">
              <p className="font-medium">Follow-up and notes</p>
              {row.follow_up_date && <p>Follow-up: {row.follow_up_date}</p>}
              {row.notes && <p className="whitespace-pre-wrap break-words">{row.notes}</p>}
              {row.response_comment && <p>Seeker response note: {row.response_comment}</p>}
            </section>
          )}
        </>
      )}
      {mode && (
        <VisitActionDialog row={row} mode={mode} refresh={refresh} close={() => setMode(null)} />
      )}
    </article>
  );
}
export function useVisitOperations(appointment?: string) {
  const [rows, setRows] = useState<VisitOperation[] | null>(null);
  const [error, setError] = useState(false);
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    let alive = true;
    setError(false);
    void visitRpc("admin_visit_operations", appointment ? { appointment } : {})
      .then(({ data, error }) => {
        if (!alive) return;
        const parsed = visitOperationSchema.array().safeParse(data);
        if (error || !parsed.success) setError(true);
        else setRows(parsed.data);
      })
      .catch(() => {
        if (alive) setError(true);
      });
    return () => {
      alive = false;
    };
  }, [appointment, revision]);
  return { rows, error, refresh: () => setRevision((r) => r + 1) };
}
export function VisitOperationsWorkspace({
  mode,
  query,
  period,
  status,
  onFilter,
}: {
  mode: "outcomes" | "schedule" | "calendar";
  query: string;
  period: string;
  status: string;
  onFilter: (update: { query?: string; period?: string; status?: string }) => void;
}) {
  const { rows, error, refresh } = useVisitOperations();
  const [legacy, setLegacy] = useState<Legacy[]>([]);
  const [legacyError, setLegacyError] = useState(false);
  const [editing, setEditing] = useState<VisitOperation | null>(null);
  useEffect(() => {
    let active = true;
    void supabase.rpc("admin_appointment_register").then(({ data, error }) => {
      if (!active) return;
      const parsed = legacySchema.safeParse(data);
      if (error || !parsed.success) setLegacyError(true);
      else setLegacy(parsed.data.filter((r) => r.kind === "visit"));
    });
    return () => {
      active = false;
    };
  }, []);
  const matches = (row: VisitOperation) =>
    [row.reference, row.property_title, row.locality, row.seeker_name, row.owner_name].some((v) =>
      (v ?? "").toLowerCase().includes(query.trim().toLowerCase()),
    );
  const legacyRows = legacy.filter((row) => !rows?.some((r) => r.id === row.id));
  const outcomesRows = (rows ?? [])
    .filter((r) => terminal.has(r.status) && matches(r))
    .sort((a, b) => (b.starts_at ?? "").localeCompare(a.starts_at ?? ""));
  const followUps = (rows ?? [])
    .filter((r) => r.follow_up_date && matches(r))
    .sort((a, b) => (a.follow_up_date ?? "").localeCompare(b.follow_up_date ?? ""));
  const schedule = (rows ?? [])
    .filter(
      (r) =>
        !terminal.has(r.status) &&
        matches(r) &&
        (status === "all" || r.status === status) &&
        (period === "all" ||
          (period === "today"
            ? !!r.starts_at && appointmentDay(new Date(r.starts_at)) === appointmentDay(new Date())
            : !r.starts_at || new Date(r.starts_at) >= new Date())),
    )
    .sort((a, b) => (a.starts_at ?? "9999").localeCompare(b.starts_at ?? "9999"));
  const legacyActive = legacyRows.filter(
    (r) =>
      !terminal.has(r.status) &&
      [r.title, r.reference, r.buyer, r.owner, r.locality].some((v) =>
        (v ?? "").toLowerCase().includes(query.toLowerCase()),
      ) &&
      (status === "all" || status === r.status) &&
      (period === "all" ||
        (period === "today"
          ? !!r.start && appointmentDay(new Date(r.start)) === appointmentDay(new Date())
          : !r.start || new Date(r.start) >= new Date())),
  );
  const merged = [
    ...schedule.map((r) => ({ time: r.starts_at, modern: r, old: null })),
    ...legacyActive.map((r) => ({ time: r.start, modern: null, old: r })),
  ].sort((a, b) => (a.time ?? "9999").localeCompare(b.time ?? "9999"));
  const schedulePage = useRecordPage(merged, 15);
  const outcomesPage = useRecordPage(outcomesRows, 25);
  async function exportExcel() {
    const XLSX = await import("xlsx");
    const data = outcomesRows.map((r) => ({
      "Visit ID": r.reference ?? r.id,
      "Record ID": r.id,
      Property: r.property_title,
      Locality: r.locality,
      "Visit date/time (IST)": when(r),
      Seeker: r.seeker_name,
      Owner: r.owner_name,
      Status: pretty(r.status),
      "Cancellation or reschedule reason":
        r.history.map((entry) => eventReason(entry.details)).find(Boolean) ?? "",
      "Admin assessment": pretty(r.assessment),
      "Seeker response": pretty(r.actual_response),
      "Follow-up date": r.follow_up_date,
      "Internal note": r.notes,
      "Response note": r.response_comment,
    }));
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet(data), "Visit outcomes");
    XLSX.writeFile(workbook, "nimra-visit-outcomes.xlsx");
  }
  if (mode === "calendar")
    return (
      <div className="mt-5">
        <AppointmentCalendar kind="visit" />
      </div>
    );
  return (
    <div className="mt-5 space-y-5">
      {error && (
        <p role="alert" className="rounded-lg border border-destructive/30 p-3 text-destructive">
          Could not load the new visit records. Refresh to try again. Older appointments are still
          listed below.
        </p>
      )}
      {!rows && !error && (
        <p role="status" className="text-muted-foreground">
          Loading visit records…
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-52">
          <Search className="absolute left-3 top-3 size-4 text-muted-foreground" />
          <Input
            className="pl-9"
            aria-label="Search visits"
            placeholder="Search by property, visit ID or person"
            value={query}
            onChange={(e) => onFilter({ query: e.target.value })}
          />
        </div>
        {mode === "schedule" ? (
          <>
            <select
              aria-label="Visit period"
              value={period}
              onChange={(e) => onFilter({ period: e.target.value })}
              className="h-10 rounded-md border bg-background px-3"
            >
              <option value="upcoming">Upcoming</option>
              <option value="today">Today</option>
              <option value="all">All active</option>
            </select>
            <select
              aria-label="Visit status"
              value={status}
              onChange={(e) => onFilter({ status: e.target.value })}
              className="h-10 rounded-md border bg-background px-3"
            >
              <option value="all">All statuses</option>
              <option value="requested">Requested</option>
              <option value="scheduled">Confirmed</option>
              <option value="reschedule_requested">Reschedule requested</option>
            </select>
          </>
        ) : (
          <Button
            variant="outline"
            disabled={!outcomesRows.length}
            onClick={() => void exportExcel().catch(() => toast.error("Could not export Excel."))}
          >
            <Download className="size-4" /> Export Excel
          </Button>
        )}
        <Button variant="outline" size="icon" onClick={refresh} aria-label="Refresh visits">
          <RefreshCw className="size-4" />
        </Button>
      </div>
      {mode === "schedule" ? (
        <>
          {!merged.length && rows && (
            <p className="rounded-xl border bg-card p-5 text-muted-foreground">
              No active visits match your filters.
            </p>
          )}
          {schedulePage.items.map((item) =>
            item.modern ? (
              <VisitOperationsCard key={item.modern.id} row={item.modern} refresh={refresh} />
            ) : item.old ? (
              <article key={item.old.id} className="rounded-xl border bg-card p-4 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-xs text-muted-foreground">{item.old.reference}</p>
                    <h3 className="font-semibold text-primary">{item.old.title || "Site visit"}</h3>
                    <p className="text-sm text-muted-foreground">
                      {item.old.start
                        ? dateLabel(item.old.start) + " · " + timeLabel(item.old.start) + " IST"
                        : "Time not set"}
                    </p>
                  </div>
                  <StatusBadge status={item.old.status} />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <CallContact role="Seeker" name={item.old.buyer} phone={null} />
                  <CallContact role="Owner" name={item.old.owner} phone={null} />
                </div>
                <Button variant="outline" asChild>
                  <Link to="/admin/visits/$visitId" params={{ visitId: item.old.id }} search={true}>
                    View existing visit
                  </Link>
                </Button>
              </article>
            ) : null,
          )}
        </>
      ) : (
        <>
          <section className="rounded-xl border bg-card p-4">
            <h2 className="text-lg font-semibold text-primary">Upcoming follow-ups</h2>
            <p className="text-sm text-muted-foreground">Scheduled follow-up calls and notes.</p>
            {rows && !followUps.length && (
              <p className="mt-4 text-sm text-muted-foreground">No follow-ups scheduled.</p>
            )}
            <div className="mt-3 space-y-2">
              {followUps.map((row) => (
                <article
                  key={row.id}
                  className="flex flex-wrap items-center gap-3 rounded-lg border p-3"
                >
                  <CalendarDays className="size-5 text-primary" />
                  <div className="flex-1 min-w-40">
                    <p className="font-medium">
                      {row.seeker_name || "Seeker"} · {row.property_title}
                    </p>
                    <p className="text-sm text-muted-foreground">
                      {row.follow_up_date}
                      {row.follow_up_date && row.follow_up_date < appointmentDay(new Date())
                        ? " · Overdue"
                        : ""}
                    </p>
                    {row.notes && <p className="mt-1 text-sm break-words">{row.notes}</p>}
                  </div>
                  <CallContact role="Seeker" name={row.seeker_name} phone={row.seeker_phone} />
                  <Button variant="outline" size="sm" onClick={() => setEditing(row)}>
                    Edit follow-up
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={async () => {
                      const res = await visitRpc("admin_visit_operation_action", {
                        appointment: row.id,
                        operation: "complete_follow_up",
                      });
                      if (res.error) toast.error("Could not mark follow-up complete.");
                      else {
                        toast.success("Follow-up complete");
                        refresh();
                      }
                    }}
                  >
                    Done
                  </Button>
                </article>
              ))}
            </div>
          </section>
          <section className="rounded-xl border bg-card p-4">
            <h2 className="text-lg font-semibold text-primary">Visit outcomes</h2>
            <p className="text-sm text-muted-foreground">
              Azhar's assessment and the seeker's own response remain separate.
            </p>
            <div className="mt-3 space-y-3 lg:hidden">
              {outcomesPage.items.map((row) => (
                <article key={row.id} className="space-y-3 rounded-lg border p-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-xs text-muted-foreground">{row.reference || "Visit"}</p>
                      <h3 className="font-medium text-primary">{row.property_title}</h3>
                      <p className="text-xs text-muted-foreground">
                        {row.starts_at ? dateLabel(row.starts_at) : "Date not set"}
                      </p>
                    </div>
                    <StatusBadge status={row.status} />
                  </div>
                  <div>
                    <CallContact role="Seeker" name={row.seeker_name} phone={row.seeker_phone} />
                  </div>
                  <dl className="grid grid-cols-2 gap-2 text-sm">
                    <div>
                      <dt className="text-xs text-muted-foreground">Azhar's assessment</dt>
                      <dd className="mt-1">
                        <OutcomeLabel value={row.assessment} />
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs text-muted-foreground">Seeker's response</dt>
                      <dd className="mt-1">{pretty(row.actual_response)}</dd>
                    </div>
                    <div>
                      <dt className="text-xs text-muted-foreground">Follow-up</dt>
                      <dd className="mt-1">{row.follow_up_date || "Not set"}</dd>
                    </div>
                  </dl>
                  <Button asChild variant="outline" size="sm" className="w-full">
                    <Link to="/admin/visits/$visitId" params={{ visitId: row.id }} search={true}>
                      View visit details
                    </Link>
                  </Button>
                </article>
              ))}
              {rows && !outcomesRows.length && (
                <p className="p-4 text-muted-foreground">No completed visit outcomes yet.</p>
              )}
            </div>
            <div className="hidden lg:block overflow-x-auto mt-3">
              <table className="min-w-[650px] w-full text-sm text-left">
                <thead className="bg-secondary">
                  <tr>
                    {[
                      "Visit / property",
                      "Seeker",
                      "Visit date",
                      "Assessment",
                      "Seeker response",
                      "Follow-up",
                      "Action",
                    ].map((h) => (
                      <th className="p-3 font-medium" key={h}>
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {outcomesPage.items.map((row) => (
                    <tr className="border-t" key={row.id}>
                      <td className="p-3">
                        <Link
                          className="font-medium text-primary underline"
                          to="/admin/visits/$visitId"
                          params={{ visitId: row.id }}
                        >
                          {row.reference || "Visit"}
                        </Link>
                        <p>{row.property_title}</p>
                      </td>
                      <td className="p-3">{row.seeker_name}</td>
                      <td className="p-3">{row.starts_at ? dateLabel(row.starts_at) : "—"}</td>
                      <td className="p-3">
                        <OutcomeLabel value={row.assessment} />
                      </td>
                      <td className="p-3">{pretty(row.actual_response)}</td>
                      <td className="p-3">{row.follow_up_date || "—"}</td>
                      <td className="p-3">
                        <Button asChild size="sm" variant="outline">
                          <Link
                            to="/admin/visits/$visitId"
                            params={{ visitId: row.id }}
                            search={true}
                          >
                            View
                          </Link>
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {rows && !outcomesRows.length && (
                <p className="p-4 text-muted-foreground">No completed visit outcomes yet.</p>
              )}
            </div>
          </section>
          {legacyRows.filter((r) => terminal.has(r.status)).length > 0 && (
            <details className="rounded-xl border bg-card p-4">
              <summary className="cursor-pointer font-medium text-primary">
                Previous visit history
              </summary>
              <div className="mt-2 space-y-2">
                {legacyRows
                  .filter((r) => terminal.has(r.status))
                  .map((row) => (
                    <div
                      key={row.id}
                      className="flex flex-wrap gap-2 justify-between border-t pt-2"
                    >
                      <Link
                        className="text-primary underline"
                        to="/admin/visits/$visitId"
                        params={{ visitId: row.id }}
                      >
                        {row.reference} · {row.title}
                      </Link>
                      <StatusBadge status={row.status} />
                    </div>
                  ))}
              </div>
            </details>
          )}
        </>
      )}
      {mode === "schedule" ? (
        <RecordPagination {...schedulePage} />
      ) : (
        <RecordPagination {...outcomesPage} />
      )}
      {legacyError && (
        <p role="alert" className="text-sm text-destructive">
          Could not load existing visit history.
        </p>
      )}
      {editing && (
        <VisitActionDialog
          row={editing}
          mode="followup"
          close={() => setEditing(null)}
          refresh={refresh}
        />
      )}
    </div>
  );
}
