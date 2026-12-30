import { AdminRecordFilters } from "@/components/admin/RecordFilters";
import { RecordPagination } from "@/components/admin/RecordPagination";
import { useAdminRecordFilters, useRecordPage } from "@/lib/admin-record-filters";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { ArrowRight } from "lucide-react";
import { toast } from "sonner";
import { AdminShell } from "@/components/admin/AdminShell";
import { StatusBadge } from "@/components/ui/status-badge";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";
import { Applications } from "./admin.applications.index";

export const Route = createFileRoute("/admin/properties/")({
  head: () => ({ meta: [{ title: "Manage properties | Nimra Properties" }] }),
  validateSearch: (s): { tab?: string } => (typeof s["tab"] === "string" ? { tab: s["tab"] } : {}),
  component: AdminPropertiesRoute,
});

function AdminPropertiesRoute() {
  return Route.useSearch().tab === "applications" ? <Applications /> : <AdminProperties />;
}

function AdminProperties() {
  const dates = useAdminRecordFilters("properties");
  const [properties, setProperties] = useState<Tables<"properties">[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState(""),
    [status, setStatus] = useState("all");
  const [purpose, setPurpose] = useState("");
  const [propertyType, setType] = useState("");
  const [maxPrice, setMaxPrice] = useState("");
  const [availability, setAvailability] = useState("");
  const visible = properties
    .filter(
      (p) =>
        (status === "all" || p.status === status) &&
        dates.matches(p.created_at) &&
        (!purpose || p.purpose === purpose) &&
        (!propertyType || p.property_type === propertyType) &&
        (!maxPrice || Number(p.price) <= Number(maxPrice)) &&
        (!availability || p.possession_status === availability) &&
        `${p.ref_code} ${p.title} ${p.locality} ${p.owner_name ?? ""}`
          .toLowerCase()
          .includes(query.toLowerCase()),
    )
    .sort((left, right) => dates.compare(left.created_at, right.created_at));
  useEffect(() => {
    void (async () => {
      const { data, error } = await supabase
        .from("properties")
        .select("*")
        .order("created_at", { ascending: false });
      if (error) toast.error("Could not load properties.");
      setProperties(data ?? []);
      setLoading(false);
    })();
  }, []);

  const page = useRecordPage(visible);
  return (
    <AdminShell>
      <header className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-gold">Listings</p>
          <h1 className="mt-1 text-3xl font-semibold text-primary">Properties</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Seller submissions and properties managed by Nimra Properties.
          </p>
        </div>
        <Button asChild>
          <Link to="/admin/properties/new">
            Add property <ArrowRight className="ml-2 h-4 w-4" />
          </Link>
        </Button>
      </header>
      <nav aria-label="Property sections" className="mt-6 flex gap-4 border-b text-sm font-medium">
        <Link
          to="/admin/properties"
          search={{ tab: "applications" }}
          className="pb-3 text-muted-foreground hover:text-primary"
        >
          Applications
        </Link>
        <span className="border-b-2 border-primary pb-3 text-primary">Property Listings</span>
      </nav>
      <div className="mt-5 flex flex-wrap items-center gap-3">
        <input
          aria-label="Search properties"
          placeholder="Search reference, title, locality or Owner"
          className="h-10 rounded-md border bg-background px-3"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <select
          aria-label="Property status"
          value={status}
          onChange={(e) => setStatus(e.target.value)}
          className="h-10 rounded-md border bg-background px-3 pr-10"
        >
          {["all", "draft", "published", "sold", "rented", "archived"].map((s) => (
            <option key={s} value={s}>
              {s === "all" ? "All statuses" : s}
            </option>
          ))}
        </select>
        <span className="text-sm text-muted-foreground">{visible.length} records</span>
      </div>
      <details className="my-3">
        <summary className="cursor-pointer font-medium">Property filters</summary>
        <div className="mt-2 flex flex-wrap gap-2">
          <select
            aria-label="Listing purpose"
            className="h-10 rounded border bg-background px-2 pr-8"
            value={purpose}
            onChange={(event) => setPurpose(event.target.value)}
          >
            <option value="">All purposes</option>
            <option value="sell">Sale</option>
            <option value="rent">Rent</option>
            <option value="lease">Lease</option>
          </select>
          <select
            aria-label="Property type"
            className="h-10 rounded border bg-background px-2 pr-8"
            value={propertyType}
            onChange={(event) => setType(event.target.value)}
          >
            <option value="">All types</option>
            {Array.from(new Set(properties.map((row) => row.property_type)))
              .sort()
              .map((type) => (
                <option key={type}>{type}</option>
              ))}
          </select>
          <select
            aria-label="Possession or availability"
            className="h-10 rounded border bg-background px-2 pr-8"
            value={availability}
            onChange={(event) => setAvailability(event.target.value)}
          >
            <option value="">All possession statuses</option>
            {Array.from(
              new Set(
                properties.flatMap((row) => (row.possession_status ? [row.possession_status] : [])),
              ),
            )
              .sort()
              .map((value) => (
                <option key={value}>{value}</option>
              ))}
          </select>
          <input
            type="number"
            min="0"
            aria-label="Maximum price in rupees"
            placeholder="Max price (₹)"
            className="h-10 rounded border bg-background px-2"
            value={maxPrice}
            onChange={(event) => setMaxPrice(event.target.value)}
          />
        </div>
      </details>
      <div className="my-3">
        <AdminRecordFilters
          filters={dates}
          label="Listed"
          onReset={() => {
            setStatus("all");
            setQuery("");
            setPurpose("");
            setType("");
            setMaxPrice("");
            setAvailability("");
          }}
        />
      </div>
      {loading ? (
        <p className="mt-8 text-sm text-muted-foreground">Loading properties…</p>
      ) : visible.length === 0 ? (
        <div className="mt-7 rounded-xl border border-dashed bg-card p-10 text-center text-sm text-muted-foreground">
          No properties match these filters.
        </div>
      ) : (
        <div className="mt-6 overflow-hidden rounded-xl border bg-card">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-left text-sm">
              <thead className="bg-secondary/60 text-xs uppercase tracking-wide text-muted-foreground">
                <tr>
                  <th className="px-4 py-3 font-medium">Reference</th>
                  <th className="px-4 py-3 font-medium">Property</th>
                  <th className="px-4 py-3 font-medium">Location</th>
                  <th className="px-4 py-3 font-medium">Purpose</th>
                  <th className="px-4 py-3 font-medium">Price</th>
                  <th className="px-4 py-3 font-medium">Source</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                  <th className="px-4 py-3 font-medium">Updated (IST)</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {page.items.map((property) => (
                  <tr key={property.id} className="transition-colors hover:bg-secondary/30">
                    <td className="whitespace-nowrap px-4 py-4">
                      <Link
                        to="/admin/properties/$propertyId"
                        params={{ propertyId: property.id }}
                        className="font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        {property.ref_code || property.id.slice(0, 8).toUpperCase()}
                      </Link>
                    </td>
                    <td className="px-4 py-4 font-medium">{property.title}</td>
                    <td className="px-4 py-4 text-muted-foreground">
                      {[property.locality, property.city].filter(Boolean).join(", ")}
                    </td>
                    <td className="px-4 py-4 capitalize">{property.purpose}</td>
                    <td className="whitespace-nowrap px-4 py-4">
                      ₹{Number(property.price).toLocaleString("en-IN")}
                    </td>
                    <td className="px-4 py-4 text-muted-foreground">
                      {property.source_type === "manual_entry" ? "Nimra managed" : "Seller"}
                    </td>
                    <td className="px-4 py-4">
                      <StatusBadge status={property.deleted_at ? "archived" : property.status} />
                    </td>
                    <td className="px-4 py-4">
                      {new Date(property.updated_at).toLocaleString("en-IN", {
                        timeZone: "Asia/Kolkata",
                      })}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
      <RecordPagination page={page.page} pages={page.pages} select={page.select} />
    </AdminShell>
  );
}
