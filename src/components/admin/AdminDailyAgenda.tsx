import { appointmentDay, appointmentDayAfter } from "@/lib/appointment-dates";
import { Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";
import { Input } from "@/components/ui/input";
import { StatusBadge } from "@/components/ui/status-badge";

const appointments = z.array(
  z.object({
    id: z.string(),
    kind: z.string(),
    status: z.string(),
    start: z.string().nullable(),
    title: z.string().nullable(),
    reference: z.string().nullable(),
    stops: z.number().nullable(),
    property_id: z.string().nullable(),
    locality: z.string().nullable(),
    payment: z.string().nullable(),
    owner: z.string().nullable(),
    buyer: z.string().nullable(),
    seeker_id: z.string().nullable(),
  }),
);
const metrics = z.object({
  confirmations: z.number(),
  payment_review: z.number(),
  refunds: z.number(),
  brokerage: z.number(),
  services: z.number(),
  followups: z.number(),
});
const ist = "Asia/Kolkata";
export function AdminDailyAgenda() {
  const [rows, setRows] = useState<z.infer<typeof appointments> | null>(null);
  const [counts, setCounts] = useState<z.infer<typeof metrics> | null>(null);
  const [failed, setFailed] = useState(false);
  const [window, setWindow] = useState("today");
  const [custom, setCustom] = useState("");
  const [today, setToday] = useState(() => appointmentDay(new Date()));

  useEffect(() => {
    let current = true;
    const refresh = () => {
      setToday(appointmentDay(new Date()));
      void Promise.all([
        supabase.rpc("admin_appointment_register"),
        supabase.rpc("admin_daily_operation_counts"),
      ]).then(([schedule, summary]) => {
        if (!current) return;
        const parsed = appointments.safeParse(schedule.data);
        const stats = metrics.safeParse(summary.data);
        setFailed(!!schedule.error || !parsed.success || !!summary.error || !stats.success);
        if (parsed.success) setRows(parsed.data);
        if (stats.success) setCounts(stats.data);
      });
    };
    refresh();
    const tick = globalThis.setInterval(refresh, 60_000);
    return () => {
      current = false;
      globalThis.clearInterval(tick);
    };
  }, []);

  const date =
    window === "tomorrow" ? appointmentDayAfter(today, 1) : window === "custom" ? custom : today;
  const weekday = (new Date(today + "T12:00:00Z").getUTCDay() + 6) % 7;
  const monday = appointmentDayAfter(today, -weekday);
  const sunday = appointmentDayAfter(monday, 6);
  const scheduled = (rows ?? [])
    .filter((row) => {
      if (!row.start || row.status !== "scheduled") return false;
      const start = appointmentDay(new Date(row.start));
      if (window === "week") return start >= monday && start <= sunday;
      if (window === "upcoming") return Date.parse(row.start) >= Date.now();
      return start === date;
    })
    .sort((left, right) => Date.parse(left.start!) - Date.parse(right.start!));

  return (
    <section className="mt-5 space-y-4 rounded-xl border bg-card p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold text-primary">Operations schedule (IST)</h2>
        <label className="flex items-center gap-2">
          <span className="sr-only">Schedule period</span>
          <select
            className="h-10 rounded border bg-background px-3 pr-8"
            value={window}
            onChange={(event) => setWindow(event.target.value)}
          >
            <option value="today">Today</option>
            <option value="tomorrow">Tomorrow</option>
            <option value="upcoming">Upcoming</option>
            <option value="week">This week</option>
            <option value="custom">Specific date</option>
          </select>
        </label>
        {window === "custom" && (
          <Input
            aria-label="Schedule date"
            type="date"
            className="w-fit"
            value={custom}
            onChange={(event) => setCustom(event.target.value)}
          />
        )}
      </div>
      {failed && <p role="alert">Some operational records could not be loaded.</p>}
      {!rows && !failed && <p role="status">Loading appointments…</p>}
      {counts && (
        <dl className="grid gap-3 sm:grid-cols-3">
          {[
            ["Pending confirmations", counts.confirmations],
            ["Payment verification", counts.payment_review],
            ["Pending refunds", counts.refunds],
            ["Service enquiries needing attention", counts.services],
            ["Follow-ups due", counts.followups],
            [
              "Outstanding brokerage",
              new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" }).format(
                counts.brokerage / 100,
              ),
            ],
          ].map(([text, value]) => (
            <div key={text} className="rounded border p-2">
              <dt>
                {text === "Payment verification" ||
                text === "Pending refunds" ||
                text === "Outstanding brokerage" ? (
                  <Link to="/admin/finances" className="text-primary underline">
                    {text}
                  </Link>
                ) : (
                  text
                )}
              </dt>
              <dd className="font-semibold">{value}</dd>
            </div>
          ))}
        </dl>
      )}
      {rows && !scheduled.length && <p>No confirmed appointments in this period.</p>}
      <ol className="divide-y">
        {scheduled.map((row) => (
          <li key={row.id} className="space-y-2 py-3 text-sm">
            <div className="flex flex-wrap items-center gap-2">
              {new Date(row.start!).toLocaleString("en-IN", { timeZone: ist })}
              <StatusBadge status={row.status} />
              {row.payment && <StatusBadge status={row.payment} />}
            </div>
            <p>
              <strong>
                {row.kind === "shoot"
                  ? "Photoshoot"
                  : row.kind === "assistance"
                    ? "Service appointment"
                    : (row.stops ?? 0) > 1
                      ? "Property Tour"
                      : "Site visit"}
              </strong>
              {" · "}
              {row.reference || row.title || "Appointment"}
              {row.title && row.reference && " · " + row.title}
              {row.locality && " · " + row.locality}
            </p>
            {(row.owner || row.buyer) && (
              <p>
                {row.buyer && "Seeker: " + row.buyer}
                {row.owner && " · Owner: " + row.owner}
              </p>
            )}
            <div className="flex flex-wrap gap-3 text-primary underline">
              {row.kind === "visit" ? (
                <Link to="/admin/visits/$visitId" params={{ visitId: row.id }}>
                  Open visit
                </Link>
              ) : row.kind === "assistance" ? (
                <Link
                  to="/admin/service-appointments/$appointmentId"
                  params={{ appointmentId: row.id }}
                >
                  Open service request
                </Link>
              ) : (
                <Link to="/admin/photoshoots/$shootId" params={{ shootId: row.id }}>
                  Open photoshoot
                </Link>
              )}
              {row.property_id && (
                <Link to="/admin/properties/$propertyId" params={{ propertyId: row.property_id }}>
                  Open property
                </Link>
              )}
              {row.seeker_id && (
                <Link to="/admin/buyers/$buyerId" params={{ buyerId: row.seeker_id }}>
                  Open Seeker
                </Link>
              )}
              {row.locality && (
                <a
                  href={
                    "https://www.google.com/maps/search/?api=1&query=" +
                    encodeURIComponent(row.locality + ", Pune")
                  }
                  target="_blank"
                  rel="noreferrer"
                >
                  Map of locality
                </a>
              )}
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}
