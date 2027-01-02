import { useEffect, useState } from "react";
import { z } from "zod";
import { AdminEmailAcknowledgement } from "./AdminEmailAcknowledgement";
import { supabase } from "@/integrations/supabase/client";
const rowsSchema = z.array(
  z.object({
    id: z.string(),
    action: z.string(),
    version: z.string(),
    accepted_at: z.string(),
    actor_id: z.string().nullable(),
    actor_role: z.string(),
    source: z.string(),
    assisted: z.boolean(),
    document_sha256: z.string().optional(),
    subject_matches_current_owner: z.boolean().nullable().optional(),
  }),
);
const actionNames: Record<string, string> = {
  property_listing_submit: "Listing submitted",
  property_listing_resubmit: "Listing resubmitted",
  property_revision_submit: "Property revision submitted",
  owner_listing_terms_attested: "Owner terms consent attested",
  owner_review_submit: "Owner review submitted",
  guided_visit_request: "Guided visit requested",
  service_request_submit: "Service request submitted",
  service_quote_accept: "Quotation accepted",
};
export function AdminTermsAudit({
  recordKind,
  recordId,
}: {
  recordKind: string;
  recordId: string;
}) {
  const [rows, setRows] = useState<z.infer<typeof rowsSchema>>();
  const [error, setError] = useState(false);
  useEffect(() => {
    let current = true;
    setRows(undefined);
    setError(false);
    void supabase
      .rpc("admin_nimra_terms", { record_kind: recordKind, record_id: recordId })
      .then(({ data, error }) => {
        if (!current) return;
        const parsed = rowsSchema.safeParse(data);
        if (error || !parsed.success) setError(true);
        else setRows(parsed.data);
      });
    return () => {
      current = false;
    };
  }, [recordKind, recordId]);
  return (
    <section className="mt-4 space-y-2 rounded-xl border bg-card p-4">
      <h2 className="font-semibold text-primary">Terms &amp; Conditions acceptance</h2>
      {error ? (
        <p role="alert" className="text-sm">
          Unable to load acceptance history.
        </p>
      ) : rows === undefined ? (
        <p role="status" className="text-sm">
          Loading acceptance history.
        </p>
      ) : rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          Not recorded. No consent has been inferred from previous activity.
        </p>
      ) : (
        <ul className="grid gap-2">
          {rows.map((row) => (
            <li key={row.id} className="rounded-md border p-3 text-sm">
              <p className="font-medium">
                {actionNames[row.action] ?? row.action.replaceAll("_", " ")}
              </p>
              <p>
                Version {row.version} ·{" "}
                {new Date(row.accepted_at).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })}{" "}
                IST
              </p>
              <p>
                {row.assisted
                  ? "Admin attested to explicit customer consent"
                  : row.actor_role === "guest"
                    ? "Customer accepted via private/public link"
                    : `${row.actor_role} accepted`}{" "}
                · {row.source.replaceAll("_", " ")}
              </p>
              {row.subject_matches_current_owner === false && (
                <p role="status" className="text-sm text-destructive">
                  Historical acceptance belongs to a previous or different Owner; it does not
                  satisfy the current listing.
                </p>
              )}
              {row.actor_id && (
                <p className="break-all text-xs text-muted-foreground">Actor ID: {row.actor_id}</p>
              )}
              {row.document_sha256 && (
                <details className="mt-1 text-xs text-muted-foreground">
                  <summary>Document integrity hash</summary>
                  <code className="break-all">{row.document_sha256}</code>
                </details>
              )}
              <AdminEmailAcknowledgement
                acceptanceId={row.id}
                disabled={row.subject_matches_current_owner === false}
              />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
