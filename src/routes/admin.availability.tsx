import { createFileRoute, Link } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { AdminShell } from "@/components/admin/AdminShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/admin/availability")({ component: AdminAvailability });
type Block = {
  id: string;
  status: string;
  kind: string;
  start: string | null;
  finish: string | null;
  admin?: { notes?: string };
};
function localTime(iso: string) {
  return new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  })
    .format(new Date(iso))
    .replace(" ", "T");
}
function AdminAvailability() {
  const [blocks, setBlocks] = useState<Block[]>([]);
  const [editing, setEditing] = useState<Block | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const load = useCallback(async () => {
    const result = await supabase.rpc("calendar_items");
    setFailed(!!result.error);
    if (!result.error)
      setBlocks(
        ((result.data ?? []) as unknown as Block[])
          .filter((item) => item.kind === "blocked" && item.status === "scheduled")
          .sort((a, b) => (a.start ?? "").localeCompare(b.start ?? "")),
      );
  }, []);
  useEffect(() => {
    void load();
  }, [load]);
  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    const fullDay = data.get("full_day") === "on";
    const raw = String(data.get("start") ?? "");
    const start = fullDay ? `${raw.slice(0, 10)}T00:00` : raw;
    const minutes = fullDay ? 1440 : Number(data.get("minutes"));
    if (!start || !Number.isInteger(minutes) || minutes < 5 || minutes > 1440)
      return void toast.error("Choose a valid future time and duration.");
    setBusy(true);
    const result = await supabase.rpc("manage_admin_block", {
      block_id: editing?.id ?? null,
      action: editing ? "edit" : "create",
      local_start: start,
      minutes,
      reason: String(data.get("reason") ?? "").trim(),
    });
    setBusy(false);
    if (result.error)
      return void toast.error(
        result.error.code === "23P01"
          ? "This time conflicts with another appointment or block."
          : "Could not save the blocked time.",
      );
    toast.success("Availability updated.");
    setEditing(null);
    form.reset();
    await load();
  }
  async function remove(block: Block) {
    if (
      busy ||
      !window.confirm("Remove this blocked time? The calendar slot will become available.")
    )
      return;
    setBusy(true);
    const result = await supabase.rpc("manage_admin_block", {
      block_id: block.id,
      action: "remove",
      local_start: null,
      minutes: null,
      reason: "Removed by administrator",
    });
    setBusy(false);
    if (result.error) toast.error("Could not remove the blocked time.");
    else {
      toast.success("Blocked time removed.");
      await load();
    }
  }
  return (
    <AdminShell>
      <Link to="/admin/visits" className="text-sm text-primary underline">
        ← Appointment calendar
      </Link>
      <h1 className="mt-4 text-3xl font-semibold text-primary">Manage Availability</h1>
      <p className="mt-2 text-muted-foreground">
        Blocked time applies to both site visits and photoshoots. Existing appointments are never
        cancelled automatically.
      </p>
      <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_1fr]">
        <section className="rounded-xl border bg-card p-5">
          <h2 className="text-lg font-semibold text-primary">
            {editing ? "Edit blocked time" : "Block time"}
          </h2>
          <form
            key={editing?.id ?? "new"}
            onSubmit={(event) => void save(event)}
            className="mt-4 grid gap-4"
          >
            <div>
              <label htmlFor="block-start" className="text-sm font-medium">
                Start date and time (IST)
              </label>
              <Input
                id="block-start"
                name="start"
                type="datetime-local"
                required
                defaultValue={editing?.start ? localTime(editing.start) : ""}
                className="mt-1"
              />
            </div>
            <div>
              <label htmlFor="block-duration" className="text-sm font-medium">
                Duration (minutes)
              </label>
              <Input
                id="block-duration"
                name="minutes"
                type="number"
                min={5}
                max={1440}
                defaultValue={
                  editing?.start && editing.finish
                    ? Math.round(
                        (new Date(editing.finish).getTime() - new Date(editing.start).getTime()) /
                          60000,
                      )
                    : 60
                }
                required
                className="mt-1"
              />
            </div>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" name="full_day" /> Full-day unavailability
            </label>
            <div>
              <label htmlFor="block-reason" className="text-sm font-medium">
                Reason (optional)
              </label>
              <Input
                id="block-reason"
                name="reason"
                maxLength={500}
                defaultValue={editing?.admin?.notes ?? ""}
                className="mt-1"
              />
            </div>
            <div className="flex gap-2">
              <Button disabled={busy}>
                {busy ? "Saving…" : editing ? "Save changes" : "Block Time"}
              </Button>
              {editing && (
                <Button type="button" variant="outline" onClick={() => setEditing(null)}>
                  Cancel edit
                </Button>
              )}
            </div>
          </form>
        </section>
        <section className="rounded-xl border bg-card p-5">
          <h2 className="text-lg font-semibold text-primary">Current blocked periods</h2>
          {failed ? (
            <p className="mt-4" role="alert">
              Could not load blocked times.
            </p>
          ) : blocks.length ? (
            <ul className="mt-4 divide-y">
              {blocks.map((block) => (
                <li
                  key={block.id}
                  className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm"
                >
                  <div>
                    <strong>
                      {block.start
                        ? new Date(block.start).toLocaleString("en-IN", {
                            timeZone: "Asia/Kolkata",
                          })
                        : "Unknown time"}
                    </strong>
                    {block.finish && (
                      <span>
                        {" "}
                        –{" "}
                        {new Date(block.finish).toLocaleTimeString("en-IN", {
                          timeZone: "Asia/Kolkata",
                        })}
                      </span>
                    )}
                    {block.admin?.notes && (
                      <p className="text-muted-foreground">{block.admin.notes}</p>
                    )}
                  </div>
                  <div className="flex gap-2">
                    <Button size="sm" variant="outline" onClick={() => setEditing(block)}>
                      Edit
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => void remove(block)}
                      disabled={busy}
                    >
                      Remove
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-4 text-sm text-muted-foreground">No blocked periods.</p>
          )}
        </section>
      </div>
    </AdminShell>
  );
}
