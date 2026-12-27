import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";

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
}: {
  role: "admin" | "buyer" | "seller";
  properties?: { id: string; title: string }[];
}) {
  const [items, set] = useState<Item[] | null>(null),
    [busy, wait] = useState(false),
    [date, filter] = useState(""),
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
  const visible = items?.filter(
    (i) =>
      !date ||
      (i.start &&
        new Date(i.start).toLocaleDateString("sv-SE", { timeZone: "Asia/Kolkata" }) === date),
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
          {admin
            ? "Appointment calendar"
            : role === "seller"
              ? "Visits & listing help"
              : "My Visits"}
        </h2>
        <Button variant="outline" size="sm" onClick={() => refresh((n) => n + 1)}>
          Refresh
        </Button>
      </header>
      {admin && (
        <>
          <div className="flex flex-wrap items-end gap-2">
            <label>
              Calendar date (IST)
              <Input type="date" value={date} onChange={(e) => filter(e.target.value)} />
            </label>
            <Button variant="outline" onClick={() => filter("")}>
              All requests
            </Button>
          </div>
          <details>
            <summary className="cursor-pointer">Set admin unavailable</summary>
            {times("block")}
          </details>
        </>
      )}
      {role === "seller" && (
        <details>
          <summary className="cursor-pointer font-semibold">
            Get Help Listing Your Property · Professional Photoshoot ₹999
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
              <option value="assistance">Get Help Listing Your Property</option>
              <option value="shoot">Request Professional Photoshoot — ₹999</option>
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
                <span className="rounded bg-secondary px-2 capitalize">
                  {i.status.replaceAll("_", " ")}
                </span>
              </div>
              {i.start && i.finish && (
                <p>
                  {timing(i.start)} – {timing(i.finish)} IST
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
                  {admin && times("propose", i)}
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
                        placeholder="Alternative dates and times"
                        aria-label="Alternative dates and times"
                      />
                      <Button disabled={busy} variant="outline">
                        Request rescheduling
                      </Button>
                    </form>
                  )}
                </>
              )}
              {admin && open && action("cancel", "Cancel appointment")}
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
