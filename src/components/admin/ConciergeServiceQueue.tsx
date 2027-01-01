import { AdminContactActions } from "@/components/admin/AdminContactActions";
import { useEffect, useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import type { z } from "zod";
import { serviceQueueEntry } from "@/lib/concierge";
import { Button } from "@/components/ui/button";
import { ServiceRequestForm } from "@/components/concierge/ServiceRequestForm";
import { supabase } from "@/integrations/supabase/client";

export function ConciergeServiceQueue({
  initiallyOpen = false,
  alwaysOpen = false,
  startCreating = initiallyOpen,
}: {
  initiallyOpen?: boolean;
  alwaysOpen?: boolean;
  startCreating?: boolean;
}) {
  const navigate = useNavigate();
  const [open, setOpen] = useState(initiallyOpen);
  const [adding, setAdding] = useState(startCreating);
  const [items, setItems] = useState<z.infer<typeof serviceQueueEntry>[]>();
  const [failed, setFailed] = useState(false);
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
  }, [open]);
  return (
    <section className="my-5 rounded-xl border bg-card p-4">
      {alwaysOpen ? (
        <h2 className="font-semibold text-primary">Concierge service requests</h2>
      ) : (
        <button
          className="font-semibold text-primary"
          onClick={() => setOpen(!open)}
          aria-expanded={open}
        >
          Concierge service requests
        </button>
      )}
      {(alwaysOpen || open) && (
        <>
          <div className="mt-3 space-y-3">
            <Button onClick={() => setAdding(!adding)} variant={adding ? "outline" : "default"}>
              {adding ? "Close intake" : "New service request"}
            </Button>
            {adding && (
              <ServiceRequestForm
                staff
                onSaved={(id) => {
                  void navigate({
                    to: "/admin/service-requests/$requestId",
                    params: { requestId: id },
                  });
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
                    <AdminContactActions
                      phone={item.phone}
                      path="/request-service"
                      message="Hello! Nimra Properties has received your service request. We will review it and share your quotation shortly."
                    />
                  </li>
                ))}
              </ul>
            )}
          </div>
        </>
      )}
    </section>
  );
}
