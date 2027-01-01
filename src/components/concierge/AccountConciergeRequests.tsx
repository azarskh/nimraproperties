import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { z } from "zod";
import { conciergeStatuses, requirementReceipt } from "@/lib/concierge";
import { supabase } from "@/integrations/supabase/client";

const summary = requirementReceipt.extend({ status: z.string() });
export function AccountConciergeRequests() {
  const [items, setItems] = useState<z.infer<typeof summary>[]>([]);
  useEffect(() => {
    let active = true;
    void supabase.rpc("my_concierge_requirements").then(({ data }) => {
      if (!active) return;
      const parsed = summary.array().safeParse(data);
      if (parsed.success) setItems(parsed.data);
    });
    return () => {
      active = false;
    };
  }, []);
  if (items.length === 0) return null;
  return (
    <section className="mb-5 space-y-2 rounded-xl border bg-card p-4">
      <h2 className="font-semibold text-primary">Property requests</h2>
      <ul className="divide-y">
        {items.map((item) => (
          <li key={item.id} className="py-2 text-sm">
            <Link
              to="/request-status/$requirementId"
              params={{ requirementId: item.id }}
              search={{ properties: "" }}
              className="font-medium text-primary underline"
            >
              {item.reference}
            </Link>
            {" · "}
            {conciergeStatuses[item.status]}
          </li>
        ))}
      </ul>
    </section>
  );
}
