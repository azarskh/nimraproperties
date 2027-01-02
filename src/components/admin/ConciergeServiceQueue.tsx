import { ServiceLineCard } from "./QueueCards";
import { loadServiceLines, type ServiceLine } from "./queue-card-model";
import { useEffect, useState } from "react";
import { useNavigate } from "@tanstack/react-router";

import { productionOrigin } from "@/lib/production-url";
import { Button } from "@/components/ui/button";
import { ServiceRequestForm } from "@/components/concierge/ServiceRequestForm";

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
  const [items, setItems] = useState<ServiceLine[]>();
  const [failed, setFailed] = useState(false);
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("all");
  const visible = items?.filter(
    (item) =>
      (status === "all" || status === item.status) &&
      [
        item.title,
        item.parent.reference,
        item.parent.full_name,
        item.parent.location,
        item.parent.phone,
      ].some((value) => value.toLowerCase().includes(query.trim().toLowerCase())),
  );
  const [copied, setCopied] = useState("");
  const publicForm = new URL("/request-service?via=whatsapp", productionOrigin).href;
  useEffect(() => {
    if (!open && !alwaysOpen) return;
    let active = true;
    void loadServiceLines().then(
      (rows) => {
        if (active) setItems(rows);
      },
      () => {
        if (active) setFailed(true);
      },
    );
    return () => {
      active = false;
    };
  }, [open, alwaysOpen]);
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
            <div className="flex flex-wrap gap-2">
              <input
                aria-label="Search service requests"
                placeholder="Search service, reference or contact"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                className="min-h-11 min-w-0 flex-1 rounded-md border bg-background px-3 text-sm"
              />
              <select
                aria-label="Service request status"
                value={status}
                onChange={(e) => setStatus(e.target.value)}
                className="min-h-11 rounded-md border bg-background px-3 text-sm"
              >
                <option value="all">All statuses</option>
                {["new", "contacted", "quoted", "closed", "cancelled"].map((value) => (
                  <option key={value} value={value}>
                    {value}
                  </option>
                ))}
              </select>
            </div>
            {failed ? (
              <p role="alert">Services could not load.</p>
            ) : !visible ? (
              <p role="status">Loading requests…</p>
            ) : visible.length === 0 ? (
              <p>No service requests match these filters.</p>
            ) : (
              <ul className="grid gap-3 lg:grid-cols-2">
                {visible.map((item) => (
                  <li key={item.id}>
                    <ServiceLineCard item={item} />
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
