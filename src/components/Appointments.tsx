import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";
import { Link } from "@tanstack/react-router";
import { StatusBadge } from "@/components/ui/status-badge";

type Item = {
  id: string;
  version: string;
  kind: string;
  status: string;
  title: string;
  start: string | null;
  finish: string | null;
  buyerConfirmed: string | null;
  sellerConfirmed: string | null;
  payment: string | null;
  reservation?: string | null;
  history?: { action: string; at: string; actor: string; details?: string }[];
  preferences: string | null;
  admin?: {
    notes: string;
    availability: {
      days?: Record<string, string[]>;
      duration?: string;
      dates?: string[];
      instructions?: string;
    };
    contact: string;
  };
};
function timing(iso: string) {
  return new Date(iso).toLocaleString("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Kolkata",
  });
}
function TimeFields() {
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
          defaultValue={30}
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
}: {
  role: "admin" | "buyer" | "seller";
  properties?: { id: string; title: string }[];
  kind?: "visit" | "shoot" | "assistance";
  focusId?: string;
}) {
  const [items, set] = useState<Item[] | null>(null),
    [busy, wait] = useState(false),
    [date, filter] = useState(""),
    [period, setPeriod] = useState<"day" | "week" | "month">("week"),
    [revision, refresh] = useState(0),
    [failed, fail] = useState(false);
  const admin = role === "admin";
  useEffect(() => {
    let active = true;
    void supabase.rpc("calendar_items").then(({ data, error }) => {
      if (active) {
        fail(!!error);
        if (!error) set(data as unknown as Item[]);
      }
    });
    return () => {
      active = false;
    };
  }, [revision]);
  async function send(action: string, item?: Item, form?: HTMLFormElement) {
    if (busy) return;
    wait(true);
    try {
      const fields = form ? Object.fromEntries(new FormData(form).entries()) : {};
      const { error } = await supabase.rpc("calendar_action", {
        payload: {
          ...fields,
          property: fields["property"] || null,
          action,
          id: item?.id,
          version: item?.version,
        } as Record<string, string | null>,
      });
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
  const visible = items?.filter(
    (i) =>
      (!kind || i.kind === kind || (!!focusId && i.id === focusId)) &&
      (!focusId || i.id === focusId) &&
      (!date || !!(i.start && inPeriod(i.start))),
  );
  function times(action: string, item?: Item) {
    return (
      <form
        className="my-3 flex flex-wrap items-end gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          void send(action, item, e.currentTarget);
        }}
      >
        <TimeFields />
        <Button disabled={busy}>{item ? "Propose time" : "Block admin time"}</Button>
      </form>
    );
  }
  return (
    <section id="appointments" className="my-6 space-y-4 rounded-xl border bg-card p-5 text-sm">
      <header className="flex flex-wrap items-center justify-between gap-2">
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
      {role === "seller" && kind !== "visit" && (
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
      {failed ? (
        <p role="alert">Unable to load appointments. Please refresh.</p>
      ) : !visible ? (
        <p>Loading…</p>
      ) : !visible.length ? (
        <p>No appointments or requests {date ? "on this date" : "yet"}.</p>
      ) : (
        visible.map((i) => {
          const open = !["completed", "no_show", "cancelled"].includes(i.status);
          const proposal = ["proposed", "awaiting_confirmation"].includes(i.status);
          const ready = i.sellerConfirmed && (i.kind !== "visit" || i.buyerConfirmed);
          const availability = i.admin?.availability;
          function action(key: string, label: string) {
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
                        assistance: "Listing assistance",
                        blocked: "Admin unavailable",
                      } as Record<string, string>
                    )[i.kind]
                  }{" "}
                  · {i.title}
                </strong>
                <StatusBadge status={i.status} />
              </div>
              {i.start && i.finish && (
                <p>
                  {["proposed", "awaiting_confirmation"].includes(i.status)
                    ? "Tentative proposal"
                    : "Appointment"}{" "}
                  · {timing(i.start)} – {timing(i.finish)} IST
                </p>
              )}
              {i.reservation &&
                ["reschedule_requested", "proposed", "awaiting_confirmation"].includes(
                  i.status,
                ) && (
                  <p className="rounded-md bg-secondary px-3 py-2">
                    Original appointment still reserved · {timing(i.reservation)} IST
                  </p>
                )}
              {i.preferences && <p className="break-words">{i.preferences}</p>}
              {admin && (
                <>
                  <p>{i.admin?.contact}</p>
                  {availability && (
                    <p>
                      Seller availability ·{" "}
                      {Object.entries(availability.days ?? {})
                        .filter(([, v]) => v.length)
                        .map(([k, v]) => k + " " + v.join(", "))
                        .join(" · ")}{" "}
                      {availability.duration && availability.duration + " min"}{" "}
                      {availability.dates?.length
                        ? "Unavailable " + availability.dates.join(", ")
                        : ""}{" "}
                      {availability.instructions}
                    </p>
                  )}
                </>
              )}
              {i.kind !== "blocked" && open && (
                <>
                  <p>
                    {i.kind === "visit" && "Buyer " + (i.buyerConfirmed || "pending") + " · "}Seller{" "}
                    {i.sellerConfirmed || "pending"}
                  </p>
                  {admin &&
                    ["requested", "reschedule_requested"].includes(i.status) &&
                    times("propose", i)}
                  <div className="flex flex-wrap gap-2">
                    {proposal &&
                      admin &&
                      i.kind === "visit" &&
                      !i.buyerConfirmed &&
                      action("buyer", "Record buyer confirmation")}
                    {proposal &&
                      admin &&
                      !i.sellerConfirmed &&
                      action("seller", "Record seller confirmation")}
                    {proposal && admin && ready && action("schedule", "Finalize appointment")}
                    {proposal &&
                      !admin &&
                      !(role === "seller" ? i.sellerConfirmed : i.buyerConfirmed) &&
                      action("confirm", "Confirm time")}
                    {admin &&
                      (i.status === "scheduled" || i.kind === "assistance") &&
                      action("completed", "Complete")}
                    {admin && i.status === "scheduled" && action("no_show", "Mark no-show")}
                  </div>
                  {(proposal || i.status === "scheduled") && (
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
                  )}
                  {i.status === "reschedule_requested" && (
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
                    Cancel appointment
                  </Button>
                </form>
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
                <p>
                  Payment · {i.payment}{" "}
                  {admin && i.payment === "unpaid" && (
                    <Button
                      variant="outline"
                      disabled={busy}
                      onClick={() => {
                        if (window.confirm("Confirm offline payment received?"))
                          void send("paid", i);
                      }}
                    >
                      Record offline payment
                    </Button>
                  )}
                </p>
              )}
              {admin && (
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
              )}
            </article>
          );
        })
      )}
    </section>
  );
}
