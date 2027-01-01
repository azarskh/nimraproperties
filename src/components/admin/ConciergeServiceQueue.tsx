import { AdminContactActions } from "@/components/admin/AdminContactActions";
import { useEffect, useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import type { z } from "zod";
import { serviceQueueEntry } from "@/lib/concierge";
import { productionOrigin } from "@/lib/production-url";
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
  const [copied, setCopied] = useState("");
  const publicForm = new URL("/request-service?via=whatsapp", productionOrigin).href;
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
            <details className="rounded-md border p-2">
              <summary className="cursor-pointer text-sm font-medium text-primary">
                Share blank service request form on WhatsApp
              </summary>
              <div className="mt-2 space-y-2">
                <p className="text-xs text-muted-foreground">
                  For customers who prefer to enter their own request. The same service request form
                  opens on the website with WhatsApp preferred contact preselected. It does not
                  contain any saved customer details.
                </p>
                <p className="select-all break-all text-xs">{publicForm}</p>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() =>
                    void navigator.clipboard.writeText(publicForm).then(
                      () => setCopied("Blank form link copied."),
                      () => setCopied("Copy the form link above."),
                    )
                  }
                >
                  Copy blank form link
                </Button>
                {copied && (
                  <p role="status" className="text-xs">
                    {copied}
                  </p>
                )}
              </div>
            </details>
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
                      message={
                        "Hello! Nimra Properties has received your service request (" +
                        item.reference +
                        "). We will review it and share your quotation shortly."
                      }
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
