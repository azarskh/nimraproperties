import { Link } from "@tanstack/react-router";
import { addDays, addMonths, format, startOfMonth, startOfWeek } from "date-fns";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/ui/status-badge";

type CalendarItem = {
  id: string;
  kind: string;
  title: string;
  status: string;
  start: string | null;
  finish: string | null;
  reservation?: string | null;
};
const zone = "Asia/Kolkata";
function istDate(iso: string) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: zone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date(iso));
  const part = (type: string) => parts.find((value) => value.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}`;
}
function istTime(iso: string) {
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: zone,
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(iso));
}
function istMinutes(iso: string) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: zone,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(iso));
  return (
    Number(parts.find((part) => part.type === "hour")?.value ?? 0) * 60 +
    Number(parts.find((part) => part.type === "minute")?.value ?? 0)
  );
}
function todayIst() {
  return new Date(`${istDate(new Date().toISOString())}T12:00:00`);
}
function isoDay(date: Date) {
  return format(date, "yyyy-MM-dd");
}
function itemLink(item: CalendarItem, serviceParents: Record<string, string>) {
  if (item.kind === "visit")
    return (
      <Link
        to="/admin/visits/$visitId"
        params={{ visitId: item.id }}
        className="font-medium underline-offset-2 hover:underline"
      >
        {item.title || "Site visit"}
      </Link>
    );
  if (item.kind === "assistance" && serviceParents[item.id])
    return (
      <Link
        to="/admin/service-requests/$requestId"
        params={{ requestId: serviceParents[item.id]! }}
        className="font-medium underline-offset-2 hover:underline"
      >
        {item.title || "Service appointment"}
      </Link>
    );
  if (item.kind === "assistance")
    return (
      <Link
        to="/admin/service-appointments/$appointmentId"
        params={{ appointmentId: item.id }}
        className="font-medium underline-offset-2 hover:underline"
      >
        {item.title || "Service appointment"}
      </Link>
    );
  if (item.kind === "shoot")
    return (
      <Link
        to="/admin/photoshoots/$shootId"
        params={{ shootId: item.id }}
        className="font-medium underline-offset-2 hover:underline"
      >
        {item.title || "Photoshoot"}
      </Link>
    );
  return <span className="font-medium">Admin unavailable</span>;
}

export function AppointmentCalendar({
  kind,
  serviceParents = {},
  refreshTick = 0,
}: {
  kind: "visit" | "shoot" | "assistance";
  serviceParents?: Record<string, string>;
  refreshTick?: number;
}) {
  const [items, setItems] = useState<CalendarItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [view, setView] = useState<"day" | "week" | "month">("week");
  const [activity, setActivity] = useState(kind === "assistance" ? "assistance" : "all");
  const [activityStatus, setActivityStatus] = useState("all");
  const [anchor, setAnchor] = useState(todayIst);
  useEffect(() => {
    let active = true;
    void Promise.all([
      supabase.rpc("calendar_items"),
      supabase.rpc("admin_operational_holds"),
    ]).then(([calendar, holds]) => {
      const { data, error: fetchError } = calendar;
      const provisional = new Set(
        (Array.isArray(holds.data) ? holds.data : []).flatMap((value) =>
          value &&
          typeof value === "object" &&
          !Array.isArray(value) &&
          typeof value["appointment"] === "string"
            ? [value["appointment"]]
            : [],
        ),
      );
      if (!active) return;
      setLoading(false);
      setError(!!fetchError);
      setItems(
        ((data as CalendarItem[] | null) ?? []).map((item) =>
          provisional.has(item.id) ? { ...item, status: "payment_hold" } : item,
        ),
      );
    });
    return () => {
      active = false;
    };
  }, [refreshTick]);
  const first =
    view === "month"
      ? startOfWeek(startOfMonth(anchor), { weekStartsOn: 1 })
      : view === "week"
        ? startOfWeek(anchor, { weekStartsOn: 1 })
        : anchor;
  const days = Array.from({ length: view === "month" ? 42 : view === "week" ? 7 : 1 }, (_, index) =>
    addDays(first, index),
  );
  const events = items.filter(
    (item) =>
      (item.kind !== "blocked" || item.status === "scheduled") &&
      (activity === "all" || item.kind === activity) &&
      (activityStatus === "all" || item.status === activityStatus),
  );
  const pending = events.filter(
    (item) =>
      item.kind === kind &&
      !item.start &&
      !item.reservation &&
      !["cancelled", "completed"].includes(item.status),
  );
  function move(amount: number) {
    setAnchor((current) =>
      view === "month"
        ? addMonths(current, amount)
        : addDays(current, amount * (view === "week" ? 7 : 1)),
    );
  }
  return (
    <section className="mt-6 space-y-4" aria-label="Appointment calendar">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-1" aria-label="Calendar view">
          {(["day", "week", "month"] as const).map((option) => (
            <Button
              key={option}
              size="sm"
              variant={view === option ? "default" : "outline"}
              aria-pressed={view === option}
              onClick={() => setView(option)}
              className="capitalize"
            >
              {option}
            </Button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" variant="outline" onClick={() => move(-1)} aria-label="Previous period">
            Previous
          </Button>
          <Button size="sm" variant="outline" onClick={() => setAnchor(todayIst())}>
            Today
          </Button>
          <Button size="sm" variant="outline" onClick={() => move(1)} aria-label="Next period">
            Next
          </Button>
          <input
            type="date"
            aria-label="Calendar date"
            className="h-9 rounded-md border bg-background px-2 text-sm"
            value={isoDay(anchor)}
            onChange={(event) => {
              if (event.target.value) setAnchor(new Date(`${event.target.value}T12:00:00`));
            }}
          />
        </div>
      </div>
      <h2 className="text-lg font-semibold text-primary">
        {view === "month"
          ? format(anchor, "MMMM yyyy")
          : view === "week"
            ? `${format(days[0]!, "d MMM")} – ${format(days[6]!, "d MMM yyyy")}`
            : format(anchor, "EEEE, d MMMM yyyy")}{" "}
        <span className="text-sm font-normal text-muted-foreground">(IST)</span>
      </h2>
      <div className="flex flex-wrap gap-3 text-xs text-muted-foreground">
        <span className="rounded bg-emerald-100 px-2 py-1">Confirmed</span>
        <span className="rounded bg-amber-100 px-2 py-1">Tentative</span>
        <span className="rounded bg-slate-200 px-2 py-1">Admin unavailable</span>
      </div>
      <div className="flex flex-wrap gap-2">
        <select
          aria-label="Calendar activity"
          value={activity}
          onChange={(event) => setActivity(event.target.value)}
          className="h-9 rounded border bg-background px-3 pr-8"
        >
          <option value="all">All activity</option>
          <option value="visit">Visits and tours</option>
          <option value="shoot">Photoshoots</option>
          <option value="assistance">Services</option>
          <option value="blocked">Admin unavailable</option>
        </select>
        <select
          aria-label="Calendar status"
          value={activityStatus}
          onChange={(event) => setActivityStatus(event.target.value)}
          className="h-9 rounded border bg-background px-3 pr-8"
        >
          <option value="all">All statuses</option>
          <option value="scheduled">Confirmed</option>
          <option value="proposed">Proposed</option>
          <option value="awaiting_confirmation">Awaiting confirmation</option>
          <option value="payment_hold">Payment hold</option>
          <option value="reschedule_requested">Reschedule requested</option>
        </select>
      </div>
      {loading ? (
        <p>Loading appointments…</p>
      ) : error ? (
        <p role="alert">Unable to load the calendar.</p>
      ) : view === "month" ? (
        <div className="grid grid-cols-2 overflow-hidden rounded-xl border bg-card md:grid-cols-7">
          {days.map((day) => {
            const date = isoDay(day);
            const dayEvents = events.filter(
              (item) =>
                (item.start && istDate(item.start) === date) ||
                (item.reservation &&
                  istDate(item.reservation) === date &&
                  item.start !== item.reservation),
            );
            return (
              <div
                key={date}
                className={`min-h-36 border-b border-r p-2 ${view === "month" && day.getMonth() !== anchor.getMonth() ? "bg-muted/40" : ""}`}
              >
                <button
                  className="mb-2 text-sm font-semibold text-primary hover:underline"
                  onClick={() => {
                    setAnchor(day);
                    setView("day");
                  }}
                >
                  {format(day, view === "month" ? "d EEE" : "EEE d MMM")}
                </button>
                <div className="space-y-2">
                  {dayEvents
                    .sort((a, b) =>
                      (a.start ?? a.reservation ?? "").localeCompare(
                        b.start ?? b.reservation ?? "",
                      ),
                    )
                    .map((item) => {
                      const retained =
                        item.reservation &&
                        istDate(item.reservation) === date &&
                        item.start !== item.reservation;
                      const time = retained ? item.reservation! : item.start!;
                      return (
                        <div
                          key={`${item.id}-${retained}`}
                          className={`rounded-md border p-2 text-xs ${item.kind === "blocked" ? "bg-slate-100" : retained || item.status !== "scheduled" ? "bg-amber-50" : "bg-emerald-50"}`}
                        >
                          <div>
                            {istTime(time)} ·{" "}
                            {item.kind === "visit"
                              ? "Visit"
                              : item.kind === "blocked"
                                ? "Blocked"
                                : "Photoshoot"}
                          </div>
                          <div className="mt-1 break-words">{itemLink(item, serviceParents)}</div>
                          {retained ? (
                            <span>Original slot retained</span>
                          ) : (
                            <StatusBadge status={item.status} className="mt-1" />
                          )}
                        </div>
                      );
                    })}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <>
          {view === "week" && (
            <div className="space-y-2 lg:hidden" aria-label="Weekly appointments">
              {days.map((day) => {
                const date = isoDay(day);
                const entries = events
                  .flatMap((item) => {
                    const times = [];
                    if (item.start && istDate(item.start) === date)
                      times.push({ item, time: item.start, retained: false });
                    if (
                      item.reservation &&
                      item.reservation !== item.start &&
                      istDate(item.reservation) === date
                    ) {
                      times.push({ item, time: item.reservation, retained: true });
                    }
                    return times;
                  })
                  .sort((a, b) => a.time.localeCompare(b.time));
                return (
                  <section key={date} className="rounded-xl border bg-card p-3">
                    <button
                      type="button"
                      className="flex min-h-9 w-full items-center justify-between gap-3 text-left text-sm font-semibold text-primary"
                      onClick={() => {
                        setAnchor(day);
                        setView("day");
                      }}
                    >
                      {format(day, "EEEE, d MMM")}
                      <span className="font-normal text-muted-foreground">Day view</span>
                    </button>
                    {entries.length > 0 ? (
                      <ol className="divide-y">
                        {entries.map(({ item, time, retained }) => (
                          <li
                            key={item.id + time}
                            className="grid grid-cols-[5rem_minmax(0,1fr)] gap-2 py-2 text-sm"
                          >
                            <time dateTime={time} className="text-muted-foreground">
                              {istTime(time)}
                            </time>
                            <div className="space-y-1 break-words">
                              {itemLink(item, serviceParents)}
                              {retained ? (
                                <p className="text-xs">Original slot retained</p>
                              ) : (
                                <div>
                                  <StatusBadge status={item.status} />
                                </div>
                              )}
                            </div>
                          </li>
                        ))}
                      </ol>
                    ) : (
                      <p className="text-xs text-muted-foreground">No calendar events</p>
                    )}
                  </section>
                );
              })}
            </div>
          )}
          <div
            className={`max-h-[720px] overflow-auto rounded-xl border bg-card ${view === "week" ? "hidden lg:block" : ""}`}
          >
            <div className={view === "week" ? "min-w-[760px]" : "min-w-0"}>
              <div
                className="grid border-b bg-secondary/50"
                style={{ gridTemplateColumns: `4rem repeat(${days.length}, minmax(0, 1fr))` }}
              >
                <span className="p-2 text-xs">IST</span>
                {days.map((day) => (
                  <button
                    key={isoDay(day)}
                    className="border-l p-2 text-center text-sm font-semibold text-primary"
                    onClick={() => {
                      setAnchor(day);
                      setView("day");
                    }}
                  >
                    {format(day, "EEE d MMM")}
                  </button>
                ))}
              </div>
              <div
                className="grid"
                style={{ gridTemplateColumns: `4rem repeat(${days.length}, minmax(0, 1fr))` }}
              >
                <div className="relative" style={{ height: 1440 }}>
                  {Array.from({ length: 24 }, (_, hour) => (
                    <span
                      key={hour}
                      className="absolute right-2 text-xs text-muted-foreground"
                      style={{ top: hour * 60 }}
                    >
                      {String(hour).padStart(2, "0")}:00
                    </span>
                  ))}
                </div>
                {days.map((day) => {
                  const date = isoDay(day);
                  const dayEvents = events.flatMap((item) => {
                    const entries: { time: string; retained: boolean }[] = [];
                    if (item.start && istDate(item.start) === date)
                      entries.push({ time: item.start, retained: false });
                    if (
                      item.reservation &&
                      istDate(item.reservation) === date &&
                      item.reservation !== item.start
                    )
                      entries.push({ time: item.reservation, retained: true });
                    return entries.map((entry) => ({ item, ...entry }));
                  });
                  return (
                    <div
                      key={date}
                      className="relative border-l"
                      style={{
                        height: 1440,
                        backgroundImage:
                          "repeating-linear-gradient(to bottom, transparent 0, transparent 59px, var(--border) 59px, var(--border) 60px)",
                      }}
                    >
                      {dayEvents.map(({ item, time, retained }) => {
                        const minutes = istMinutes(time);
                        const length =
                          item.finish && !retained
                            ? Math.max(
                                40,
                                (new Date(item.finish).getTime() - new Date(time).getTime()) /
                                  60000,
                              )
                            : 60;
                        return (
                          <div
                            key={`${item.id}-${retained}`}
                            className={`absolute inset-x-1 z-10 overflow-hidden rounded-md border px-2 py-1 text-xs shadow-sm ${item.kind === "blocked" ? "bg-slate-100" : retained || item.status !== "scheduled" ? "bg-amber-50" : "bg-emerald-50"}`}
                            style={{
                              top: minutes,
                              minHeight: 40,
                              height: Math.min(length, 1440 - minutes),
                            }}
                          >
                            <div>
                              {istTime(time)} ·{" "}
                              {item.kind === "visit"
                                ? "Visit"
                                : item.kind === "blocked"
                                  ? "Blocked"
                                  : item.kind === "assistance"
                                    ? "Assistance"
                                    : "Photoshoot"}
                            </div>
                            <div className="truncate">{itemLink(item, serviceParents)}</div>
                            {retained && <span>Original slot retained</span>}
                          </div>
                        );
                      })}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </>
      )}
      {!loading && !error && (
        <section className="rounded-xl border bg-card p-4">
          <h3 className="font-semibold">
            Pending requests without a scheduled time ({pending.length})
          </h3>
          {pending.length ? (
            <ul className="mt-3 space-y-2">
              {pending.map((item) => (
                <li
                  key={item.id}
                  className="flex flex-wrap items-center justify-between gap-2 border-t pt-2 text-sm"
                >
                  {itemLink(item, serviceParents)}
                  <StatusBadge status={item.status} />
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-2 text-sm text-muted-foreground">No pending requests.</p>
          )}
        </section>
      )}
    </section>
  );
}
