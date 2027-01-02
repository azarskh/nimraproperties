import { useCallback, useEffect, useState } from "react";
import { z } from "zod";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { documentLabels, type DocumentKey } from "@/lib/private-listing-intake";

const documents = z.record(
  z.string(),
  z.object({
    answer: z.string(),
    state: z.enum(["owner_declared", "verification_needed", "verified"]),
    recorded_at: z.string().nullable(),
  }),
);

export function AdminDocumentVerification({ property }: { property: string }) {
  const [items, setItems] = useState<z.infer<typeof documents>>();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ error: boolean; text: string }>();
  const load = useCallback(
    async (current: () => boolean = () => true) => {
      const result = await supabase.rpc("admin_property_document_state", { property });
      if (!current()) return;
      const parsed = documents.safeParse(result.data);
      if (result.error || !parsed.success)
        setNotice({ error: true, text: "Could not load document checks." });
      else setItems(parsed.data);
    },
    [property],
  );
  useEffect(() => {
    let active = true;
    void load(() => active);
    return () => {
      active = false;
    };
  }, [load]);

  async function save(key: string, answer: string, decision: string) {
    if (busy) return;
    setBusy(true);
    setNotice(undefined);
    try {
      const result = await supabase.rpc("admin_record_document_verification", {
        property,
        item: key,
        answer,
        decision,
      });
      if (result.error) throw result.error;
      await load();
      setNotice({ error: false, text: "Document check recorded." });
    } catch {
      setNotice({
        error: true,
        text: "Could not record the check. Reload and review the latest Owner declaration.",
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="space-y-3 rounded-xl border bg-card p-4">
      <h2 className="font-semibold text-primary">Private documentation checks</h2>
      <p className="text-sm text-muted-foreground">
        Record verification only after checking the documents independently. These checks are not
        legal clearance.
      </p>
      {!items && !notice && <p role="status">Loading checks…</p>}
      {items && !Object.keys(items).length && (
        <p className="text-sm text-muted-foreground">
          The Owner has not declared any documents yet.
        </p>
      )}
      {items &&
        Object.entries(items).map(([key, item]) => (
          <div
            key={key}
            className="grid gap-2 border-t pt-3 sm:grid-cols-[1fr_auto] sm:items-center"
          >
            <div>
              <p className="text-sm font-medium">{documentLabels[key as DocumentKey] ?? key}</p>
              <p className="mt-1 text-xs text-muted-foreground">Owner declaration: {item.answer}</p>
              <Badge className="mt-1" variant="secondary">
                {item.state === "verified"
                  ? "Verified"
                  : item.state === "verification_needed" ||
                      item.answer === "No" ||
                      item.answer === "Not sure"
                    ? "Verification needed"
                    : "Owner-declared"}
              </Badge>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                size="sm"
                type="button"
                variant="outline"
                disabled={busy || item.state === "verification_needed"}
                onClick={() => void save(key, item.answer, "verification_needed")}
              >
                Flag for follow-up
              </Button>
              {item.answer === "Yes" && (
                <Button
                  size="sm"
                  type="button"
                  disabled={busy || item.state === "verified"}
                  onClick={() => void save(key, item.answer, "verified")}
                >
                  Mark verified
                </Button>
              )}
            </div>
          </div>
        ))}
      {notice && (
        <p role={notice.error ? "alert" : "status"} className="text-sm">
          {notice.text}
        </p>
      )}
    </section>
  );
}
