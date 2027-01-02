import { useEffect, useState } from "react";
import { Eye, Users } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
export function Engagement({
  id,
  publicPage = false,
  cards = false,
}: {
  id: string;
  publicPage?: boolean;
  cards?: boolean;
}) {
  const [counts, set] = useState<{
    views: number;
    interests: number;
    shares?: number;
    saved?: number;
    enquiries?: number;
    signed_in_viewers?: number;
    confirmed_visits?: number;
    visited_stops?: number;
    active_deals?: number;
    successful_deals?: number;
  } | null>(null);
  useEffect(() => {
    let active = true;
    set(null);
    const params: { pid: string; event_type?: string; token?: string } = { pid: id };
    if (publicPage) {
      try {
        const key = "nimra.view." + id;
        const token = sessionStorage.getItem(key) ?? crypto.randomUUID();
        sessionStorage.setItem(key, token);
        params.event_type = "view";
        params.token = token;
      } catch {
        /* A browser blocking storage can still read the counts. */
      }
    }
    void supabase.rpc("property_activity", params).then(({ data, error }) => {
      if (active && !error) set(data as typeof counts);
    });
    return () => {
      active = false;
    };
  }, [id, publicPage]);
  if (!counts)
    return cards ? (
      <p className="mt-3 text-xs text-muted-foreground">Activity metrics not available yet.</p>
    ) : null;
  if (cards)
    return (
      <dl className="mt-3 grid grid-cols-2 gap-2">
        {(
          [
            ["Views", counts.views],
            ["Interested", counts.interests],
            ["Saved", counts.saved],
            ["Enquiries", counts.enquiries],
            ["Confirmed visits", counts.confirmed_visits],
            ["Completed stops", counts.visited_stops],
            ["Shares", counts.shares],
            ["Active deals", counts.active_deals],
            ["Successful deals", counts.successful_deals],
            ["Identified Seekers", counts.signed_in_viewers],
          ] as const
        )
          .filter((item) => item[1] != null)
          .map(([label, value]) => (
            <div key={label} className="rounded-md border bg-secondary/30 p-3">
              <dt className="text-xs text-muted-foreground">{label}</dt>
              <dd className="text-xl font-semibold text-primary">{value}</dd>
            </div>
          ))}
      </dl>
    );
  return (
    <div className="flex flex-wrap items-center gap-3 text-sm text-muted-foreground">
      <span className="inline-flex items-center gap-1">
        <Users className="size-4" />
        {counts.interests} {counts.interests === 1 ? "buyer" : "buyers"} interested
      </span>
      <span className="inline-flex items-center gap-1">
        <Eye className="size-4" />
        {counts.views} views
      </span>
      {!publicPage && counts.signed_in_viewers != null && (
        <span>{counts.signed_in_viewers} identified Seeker accounts</span>
      )}
      {!publicPage && counts.confirmed_visits != null && (
        <span>
          {counts.confirmed_visits} upcoming confirmed visits · {counts.visited_stops} completed
          stops
        </span>
      )}
      {!publicPage && counts.active_deals != null && (
        <span>
          {counts.active_deals} active deals · {counts.successful_deals} successful deals
        </span>
      )}
      {!publicPage && counts.saved != null && (
        <span>
          {counts.saved} saved · {counts.shares} shares · {counts.enquiries} enquiries
        </span>
      )}
    </div>
  );
}
export function shared(id: string) {
  void supabase
    .rpc("property_activity", { pid: id, event_type: "share", token: crypto.randomUUID() })
    .then(() => {});
}
