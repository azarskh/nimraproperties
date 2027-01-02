import { customerRoleFor } from "@/lib/customer-access";
import { key, guestIds } from "@/lib/guest-saves";
import { useContext, useEffect, useState, type ReactNode } from "react";
import { Heart } from "lucide-react";
import { PropertyPhotoPlaceholder } from "./PropertyPhotoPlaceholder";
import { RepresentativePhotoLabel, isRepresentativePhoto } from "./RepresentativePhotoLabel";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { listPublicProperties, type PublicProperty } from "@/lib/public.functions";
import { ManagedVisitRequest } from "./ManagedVisitRequest";
import { PropertyCard } from "./PropertyCard";
import { Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { formatPrice } from "@/lib/format";

import { Context } from "./saved-context";
export function SavedProvider({ children }: { children: ReactNode }) {
  const [name, rename] = useState("");
  const [ids, setIds] = useState<string[]>([]),
    [account, setAccount] = useState(""),
    [busy, wait] = useState(true);
  useEffect(() => {
    let revision = 0;
    let activeId: string | undefined;
    async function refresh(id?: string) {
      const current = ++revision;
      wait(true);
      setAccount("");
      rename("");
      setIds([]);
      try {
        const guest = guestIds();
        if (!id) {
          setIds(guest);
          return;
        }
        const kind = await customerRoleFor("buyer");
        if (current !== revision) return;
        if (kind.error) throw kind.error;
        if (kind.data !== "buyer") {
          setIds(guest);
          return;
        }
        const profile = await supabase
          .from("buyer_profiles")
          .select("full_name")
          .eq("user_id", id)
          .single();
        if (current !== revision) return;
        if (profile.error) throw profile.error;
        rename(profile.data.full_name);
        setAccount(id);
        const saved = new Set<string>();
        const pageSize = 200;
        for (let offset = 0; ; offset += pageSize) {
          const existing = await supabase
            .from("buyer_favourites")
            .select("property_id")
            .eq("buyer_id", id)
            .order("created_at", { ascending: false })
            .order("property_id")
            .range(offset, offset + pageSize - 1);
          if (current !== revision) return;
          if (existing.error) throw existing.error;
          for (const item of existing.data) saved.add(item.property_id);
          if (existing.data.length < pageSize) break;
        }
        const pending: string[] = [];
        for (const pid of guest) {
          if (current !== revision) return;
          if (saved.has(pid)) continue;
          const { error } = await supabase
            .from("buyer_favourites")
            .insert({ buyer_id: id, property_id: pid });
          if (!error || error.code === "23505") saved.add(pid);
          else pending.push(pid);
        }
        if (current !== revision) return;
        setAccount(id);
        setIds([...saved]);
        if (guest.length) localStorage.setItem(key, JSON.stringify(pending));
        if (pending.length) toast.error("Some saved listings are unavailable. We’ll retry later.");
      } catch {
        if (current === revision) {
          activeId = undefined;
          toast.error("Could not load saved properties. Please refresh.");
        }
      } finally {
        if (current === revision) wait(false);
      }
    }
    let timer: ReturnType<typeof setTimeout>;
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      if (
        event === "TOKEN_REFRESHED" ||
        (event === "SIGNED_IN" && activeId && activeId === session?.user.id)
      )
        return;
      activeId = session?.user.id;
      clearTimeout(timer);
      revision++;
      setIds([]);
      wait(true);
      timer = setTimeout(() => void refresh(session?.user.id), 0);
    });
    const portalChanged = () => { clearTimeout(timer); timer=setTimeout(()=>void refresh(activeId),0); };
    window.addEventListener("nimra-customer-portal-changed",portalChanged);
    return () => {
      clearTimeout(timer);
      revision++;
      data.subscription.unsubscribe();
      window.removeEventListener("nimra-customer-portal-changed",portalChanged);
    };
  }, []);
  async function toggle(id: string) {
    if (busy) return;
    const add = !ids.includes(id),
      next = add ? [id, ...ids] : ids.filter((x) => x !== id);
    wait(true);
    try {
      if (account) {
        const { error } = add
          ? await supabase.from("buyer_favourites").insert({ property_id: id, buyer_id: account })
          : await supabase
              .from("buyer_favourites")
              .delete()
              .eq("property_id", id)
              .eq("buyer_id", account);
        if (error && error.code !== "23505") throw error;
      } else localStorage.setItem(key, JSON.stringify(next));
      setIds(next);
      toast.success(add ? "Property saved" : "Removed from saved properties");
    } catch {
      toast.error("Couldn't update saved properties. Please try again.");
    } finally {
      wait(false);
    }
  }
  return (
    <Context.Provider value={{ name, rename, ids, busy, toggle }}>{children}</Context.Provider>
  );
}
export function SaveHeart({ id }: { id: string }) {
  const { ids, busy, toggle } = useContext(Context),
    saved = ids.includes(id);
  return (
    <button
      type="button"
      aria-label={saved ? "Remove saved property" : "Save property"}
      aria-pressed={saved}
      disabled={busy}
      className="inline-flex size-10 items-center justify-center rounded-full border bg-card text-primary shadow-sm hover:bg-secondary focus-visible:ring-2 active:scale-95 motion-safe:transition"
      onClick={() => toggle(id)}
    >
      <Heart
        className={
          saved
            ? "size-5 fill-current text-destructive motion-safe:transition-colors"
            : "size-5 motion-safe:transition-colors"
        }
      />
    </button>
  );
}
export function SavedList({ limit }: { limit?: number }) {
  const { ids, busy, name, toggle } = useContext(Context);
  const selectionKey = "nimra-shortlist-selection";
  const [selection, select] = useState<string[]>([]);
  useEffect(() => {
    if (limit != null) return;
    try {
      const stored: unknown = JSON.parse(sessionStorage.getItem(selectionKey) ?? "[]");
      if (Array.isArray(stored)) {
        select(
          [...new Set(stored.filter((id): id is string => typeof id === "string"))].slice(0, 3),
        );
      }
    } catch {
      // Selection remains available in memory when browser storage is disabled.
    }
  }, [limit]);
  const [items, set] = useState<PublicProperty[]>([]),
    [loading, wait] = useState(true),
    [failed, fail] = useState(false);
  useEffect(() => {
    let active = true;
    wait(true);
    fail(false);
    void (async () => {
      const rows: PublicProperty[] = [];
      for (let i = 0; i < ids.length; i += 100) {
        const result = await listPublicProperties({
          data: { ids: ids.slice(i, i + 100), pageSize: 100, includeVisitQuotes: false },
        });
        if (result.error) throw Error();
        rows.push(...result.items);
      }
      if (active) {
        const byId = new Map(rows.map((row) => [row.id, row]));
        set(
          ids.flatMap((id) => {
            const row = byId.get(id);
            return row ? [row] : [];
          }),
        );
      }
    })()
      .catch(() => {
        if (active) fail(true);
      })
      .finally(() => {
        if (active) wait(false);
      });
    return () => {
      active = false;
    };
  }, [ids]);
  if (busy || loading) return <p>Loading saved properties…</p>;
  if (failed) return <p>Could not load saved properties. Please refresh.</p>;
  if (!items.length)
    return (
      <p className="rounded-lg border bg-card p-6">
        No saved listings are available.{" "}
        <Link className="underline" to="/properties">
          Browse properties
        </Link>{" "}
        and tap a heart to save one.
      </p>
    );
  if (limit != null)
    return (
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {items.slice(0, limit).map((p) => (
          <PropertyCard key={p.id} p={p} />
        ))}
      </div>
    );

  const selected = selection.flatMap((id) => {
    const item = items.find((property) => property.id === id && !property.slug.startsWith("demo-"));
    return item ? [item] : [];
  });
  function updateSelection(next: string[]) {
    select(next);
    try {
      sessionStorage.setItem(selectionKey, JSON.stringify(next));
    } catch {
      // Navigation within this page still uses the current selection.
    }
  }
  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">
        Select up to three properties for a free guided visit or tour.
      </p>
      <ul className="divide-y rounded-xl border bg-card">
        {items.map((p) => {
          const checked = selected.some((property) => property.id === p.id);
          const unavailable = p.slug.startsWith("demo-");
          return (
            <li
              key={p.id}
              className="grid grid-cols-[auto_4rem_minmax(0,1fr)] items-center gap-3 p-3 sm:grid-cols-[auto_7rem_minmax(0,1fr)_auto]"
            >
              <label className="flex size-10 items-center justify-center">
                <input
                  type="checkbox"
                  className="size-5 accent-primary"
                  aria-label={`Select ${p.title}`}
                  checked={checked}
                  disabled={unavailable || (!checked && selected.length >= 3)}
                  onChange={(event) =>
                    updateSelection(
                      event.target.checked
                        ? [...selected.map(({ id }) => id), p.id]
                        : selected.filter(({ id }) => id !== p.id).map(({ id }) => id),
                    )
                  }
                />
              </label>
              <Link
                to="/properties/$slug"
                params={{ slug: p.slug }}
                aria-label={p.title}
                className="relative grid aspect-square place-items-center overflow-hidden rounded-lg bg-secondary sm:aspect-[4/3]"
              >
                {p.photo_urls[0] ? (
                  <img
                    className="size-full object-cover"
                    alt={
                      isRepresentativePhoto(p.photos[0])
                        ? "Representative image, not actual property"
                        : ""
                    }
                    loading="lazy"
                    src={p.photo_urls[0]}
                  />
                ) : (
                  <PropertyPhotoPlaceholder property={p} size="thumbnail" />
                )}
                {p.photo_urls[0] && <RepresentativePhotoLabel path={p.photos[0]} small />}
              </Link>
              <div className="min-w-0">
                <Link
                  to="/properties/$slug"
                  params={{ slug: p.slug }}
                  className="font-semibold text-primary hover:underline"
                >
                  {p.title}
                </Link>
                <p className="text-sm text-muted-foreground">
                  {[p.locality, p.city].filter(Boolean).join(", ")}
                </p>
                <p className="text-sm font-medium">
                  {formatPrice(p.price, p.purpose, p.listing_terms)}
                </p>
                {unavailable && (
                  <p className="text-xs text-muted-foreground">Sample property · Unavailable</p>
                )}
              </div>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="col-start-3 justify-self-start sm:col-start-auto"
                aria-label={`Remove ${p.title} from shortlist`}
                onClick={() => {
                  if (checked) updateSelection(selection.filter((id) => id !== p.id));
                  void toggle(p.id);
                }}
              >
                Remove
              </Button>
            </li>
          );
        })}
      </ul>
      {selected.length > 1 && (
        <details className="rounded-xl border bg-card p-4">
          <summary className="cursor-pointer font-medium">Compare selected properties</summary>
          <dl className="mt-3 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {selected.map((p) => (
              <div key={p.id}>
                <dt className="font-semibold">{p.title}</dt>
                <dd className="text-sm">{formatPrice(p.price, p.purpose, p.listing_terms)}</dd>
                <dd className="text-sm text-muted-foreground">
                  {[
                    p.locality,
                    p.bhk === "Not applicable" ? null : p.bhk,
                    p.carpet_area == null ? null : `${p.carpet_area} sq. ft. carpet`,
                    p.furnishing,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </dd>
              </div>
            ))}
          </dl>
        </details>
      )}
      <div
        className={`sticky z-20 flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-card p-3 shadow-sm md:bottom-4 ${name ? "bottom-[calc(4.75rem+env(safe-area-inset-bottom))]" : "bottom-2"}`}
      >
        <span aria-live="polite" className="text-sm font-medium">
          {selected.length} of 3 selected
        </span>
        {selected.length ? (
          <ManagedVisitRequest
            choices={selected}
            trigger={<Button type="button">Continue</Button>}
          />
        ) : (
          <Button type="button" disabled>
            Continue
          </Button>
        )}
      </div>
    </div>
  );
}
