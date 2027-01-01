import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import type { z } from "zod";
import { serviceQueueEntry } from "@/lib/concierge";
import { Button } from "@/components/ui/button";
import { ServiceRequestForm } from "@/components/concierge/ServiceRequestForm";
import { supabase } from "@/integrations/supabase/client";

export function ConciergeServiceQueue() {
  const [open, setOpen] = useState(false);
  const [adding, setAdding] = useState(false);
  const [items, setItems] = useState<z.infer<typeof serviceQueueEntry>[]>();
  const [failed, setFailed] = useState(false);
  const [revision, refresh] = useState(0);
  useEffect(() => {
    if (!open) return;
    let active = true;
    void supabase.rpc("admin_concierge_service_queue").then(
      ({ data, error }) => {
        if (!active) return;
        const parsed = serviceQueueEntry.array().safeParse(data);
        setFailed(!!error || !parsed.success);
        setItems(parsed.success ? parsed.data : []);
      },
      () => {
        if (active) setFailed(true);
      },
    );
    return () => {
      active = false;
    };
  }, [open, revision]);
  return (
    <details
      className="my-5 rounded-xl border bg-card p-4"
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <summary className="cursor-pointer font-semibold text-primary">
        Concierge service requests
      </summary>
      <div className="mt-3 space-y-3">
        <Button onClick={() => setAdding(!adding)} variant={adding ? "outline" : "default"}>
          {adding ? "Close intake" : "New service request"}
        </Button>
        {adding && (
          <ServiceRequestForm
            staff
            onSaved={() => {
              setAdding(false);
              refresh((value) => value + 1);
            }}
          />
        )}
        {failed ? (
          <p role="alert">Services could not load.</p>
        ) : !items ? (
          <p role="status">Loading requests…</p>
        ) : items.length === 0 ? (
          <p>No concierge service requests.</p>
        ) : (
          <ul className="divide-y">
            {items.map((item) => (
              <li key={item.id} className="flex flex-wrap justify-between gap-2 py-2 text-sm">
                <Link
                  to="/admin/service-requests/$requestId"
                  params={{ requestId: item.id }}
                  className="font-medium text-primary underline"
                >
                  {item.reference} · {item.full_name}
                </Link>
                <span>
                  {item.location} · <span className="capitalize">{item.source}</span>
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </details>
  );
}
