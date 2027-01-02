import {
  listingApplicationOrigins,
  listingOriginLabel,
  type ListingOrigin,
} from "@/lib/admin-listing-workflow";
import {
  AdminCustomerContact,
  type AdminOwnerContact,
} from "@/components/admin/AdminCustomerContact";
import { useRecordPreference } from "@/lib/admin-record-filters";
import { RecordTable } from "@/components/ui/record-table";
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
  const [properties, setProperties] = useState<
    (Tables<"properties"> & { owner: AdminOwnerContact | null })[]
  >([]);
  const [loading, setLoading] = useState(true);
  const [origins, setOrigins] = useState<Record<string, ListingOrigin>>({});
  const [query, setQuery] = useRecordPreference("properties:query", ""),
    [status, setStatus] = useRecordPreference("properties:status", "all");
  const [purpose, setPurpose] = useRecordPreference("properties:purpose", "");
  const [propertyType, setType] = useRecordPreference("properties:propertyType", "");
  const [maxPrice, setMaxPrice] = useRecordPreference("properties:maxPrice", "");
  const [availability, setAvailability] = useRecordPreference("properties:availability", "");
  const visible = properties
    .filter(
      (p) =>
        (status === "all" || p.status === status) &&
        dates.matches(p.created_at) &&
        (!purpose || p.purpose === purpose) &&
        (!propertyType || p.property_type === propertyType) &&
        (!maxPrice || Number(p.price) <= Number(maxPrice)) &&
        (!availability || p.possession_status === availability) &&
        `${p.ref_code} ${p.title} ${p.locality} ${p.owner?.full_name ?? p.owner_name ?? ""} ${p.owner?.phone ?? ""}`
          .toLowerCase()
          .includes(query.toLowerCase()),
    )
    .sort((left, right) => dates.compare(left.created_at, right.created_at));
  useEffect(() => {
    void (async () => {
      const { data, error } = await supabase
        .from("properties")
        .select("*,owner:seller_contacts!properties_seller_contact_id_fkey(full_name,phone,email)")
        .order("created_at", { ascending: false });
      if (error) toast.error("Could not load properties.");
      setProperties(data ?? []);
      setOrigins(
        await listingApplicationOrigins(
          (data ?? [])
            .flatMap((row) => (row.application_id ? [row.application_id] : []))
            .slice(0, 1000),
        ),
      );
      setLoading(false);
    })();
  }, []);

  const page = useRecordPage(visible, 30, "properties");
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

        <span className="text-sm text-muted-foreground">{visible.length} records</span>
      </div>

      <div className="my-3">
        <AdminRecordFilters
          fields={
            <>
              <label className="grid gap-1 text-sm">
                Property status
                <select
                  aria-label="Property status"
                  defaultValue={status}
                  name="status"
                  className="min-h-11 w-full rounded-md border bg-background px-3 text-sm"
                >
                  {["all", "draft", "published", "sold", "rented", "archived"].map((s) => (
                    <option key={s} value={s}>
                      {s === "all" ? "All statuses" : s}
                    </option>
                  ))}
                </select>
              </label>
              <label className="grid gap-1 text-sm">
                Listing purpose
                <select
                  aria-label="Listing purpose"
                  className="min-h-11 w-full rounded-md border bg-background px-3 text-sm"
                  defaultValue={purpose}
                  name="purpose"
                >
                  <option value="">All purposes</option>
                  <option value="sell">Sale</option>
                  <option value="rent">Rent</option>
                  <option value="lease">Lease</option>
                </select>
              </label>
              <label className="grid gap-1 text-sm">
                Property type
                <select
                  aria-label="Property type"
                  className="min-h-11 w-full rounded-md border bg-background px-3 text-sm"
                  defaultValue={propertyType}
                  name="propertyType"
                >
                  <option value="">All types</option>
                  {Array.from(new Set(properties.map((row) => row.property_type)))
                    .sort()
                    .map((type) => (
                      <option key={type}>{type}</option>
                    ))}
                </select>
              </label>
              <label className="grid gap-1 text-sm">
                Possession or availability
                <select
                  aria-label="Possession or availability"
                  className="min-h-11 w-full rounded-md border bg-background px-3 text-sm"
                  defaultValue={availability}
                  name="availability"
                >
                  <option value="">All possession statuses</option>
                  {Array.from(
                    new Set(
                      properties.flatMap((row) =>
                        row.possession_status ? [row.possession_status] : [],
                      ),
                    ),
                  )
                    .sort()
                    .map((value) => (
                      <option key={value}>{value}</option>
                    ))}
                </select>
              </label>
              <label className="grid gap-1 text-sm">
                Maximum price in rupees
                <input
                  type="number"
                  min="0"
                  aria-label="Maximum price in rupees"
                  placeholder="Max price (₹)"
                  className="min-h-11 w-full rounded-md border bg-background px-3 text-sm"
                  defaultValue={maxPrice}
                  name="maxPrice"
                />
              </label>
            </>
          }
          onApply={(form) => {
            setStatus(String(form.get("status") ?? "all"));
            setPurpose(String(form.get("purpose") ?? ""));
            setType(String(form.get("propertyType") ?? ""));
            setAvailability(String(form.get("availability") ?? ""));
            setMaxPrice(String(form.get("maxPrice") ?? ""));
          }}
          active={[
            status !== "all"
              ? { label: "Property status · " + status, clear: () => setStatus("all") }
              : null,
            purpose !== ""
              ? { label: "Listing purpose · " + purpose, clear: () => setPurpose("") }
              : null,
            propertyType !== ""
              ? { label: "Property type · " + propertyType, clear: () => setType("") }
              : null,
            availability !== ""
              ? {
                  label: "Possession or availability · " + availability,
                  clear: () => setAvailability(""),
                }
              : null,
            maxPrice !== ""
              ? { label: "Maximum price in rupees · " + maxPrice, clear: () => setMaxPrice("") }
              : null,
          ].filter((item) => item !== null)}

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
            <RecordTable
              labels={[
                "Property",
                "Owner contact",
                "Location",
                "Purpose",
                "Price",
                "Source",
                "Status",
                "Updated (IST)",
              ]}
            >
              <thead
                role="rowgroup"
                className="bg-secondary/60 text-xs uppercase tracking-wide text-muted-foreground"
              >
                <tr role="row">
                  <th role="columnheader" className="px-4 py-3 font-medium">
                    Property
                  </th>
                  <th role="columnheader" className="px-4 py-3 font-medium">
                    Owner contact
                  </th>
                  <th role="columnheader" className="px-4 py-3 font-medium">
                    Location
                  </th>
                  <th role="columnheader" className="px-4 py-3 font-medium">
                    Purpose
                  </th>
                  <th role="columnheader" className="px-4 py-3 font-medium">
                    Price
                  </th>
                  <th role="columnheader" className="px-4 py-3 font-medium">
                    Source
                  </th>
                  <th role="columnheader" className="px-4 py-3 font-medium">
                    Status
                  </th>
                  <th role="columnheader" className="px-4 py-3 font-medium">
                    Updated (IST)
                  </th>
                </tr>
              </thead>
              <tbody role="rowgroup" className="divide-y">
                {page.items.map((property) => (
                  <tr
                    role="row"
                    key={property.id}
                    className="transition-colors hover:bg-secondary/30"
                  >
                    <td role="cell" className="px-4 py-4">
                      <div className="min-w-0 break-words">
                        <Link
                          to="/admin/properties/$propertyId"
                          params={{ propertyId: property.id }}
                          className="font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          {property.title}
                        </Link>
                        <span className="block text-xs text-muted-foreground">
                          {property.ref_code || property.id.slice(0, 8).toUpperCase()}
                        </span>
                      </div>
                    </td>
                    <td role="cell" className="px-4 py-4 font-medium">
                      <AdminCustomerContact
                        name={property.owner?.full_name || property.owner_name}
                        phone={property.owner?.phone}
                        email={property.owner?.email}
                      />
                    </td>
                    <td role="cell" className="px-4 py-4 text-muted-foreground">
                      <div className="min-w-0">
                        {[property.locality, property.city].filter(Boolean).join(", ")}
                      </div>
                    </td>
                    <td role="cell" className="px-4 py-4 capitalize">
                      <div className="min-w-0">{property.purpose}</div>
                    </td>
                    <td role="cell" className="whitespace-nowrap px-4 py-4">
                      <div className="min-w-0">
                        ₹{Number(property.price).toLocaleString("en-IN")}
                      </div>
                    </td>
                    <td role="cell" className="px-4 py-4 text-muted-foreground">
                      <div className="min-w-0">
                        {listingOriginLabel(
                          property.application_id
                            ? origins[property.application_id]
                            : "admin_assisted",
                        )}
                      </div>
                    </td>
                    <td role="cell" className="px-4 py-4">
                      <div className="min-w-0">
                        <StatusBadge status={property.deleted_at ? "archived" : property.status} />
                      </div>
                    </td>
                    <td role="cell" className="px-4 py-4">
                      <div className="min-w-0">
                        {new Date(property.updated_at).toLocaleString("en-IN", {
                          timeZone: "Asia/Kolkata",
                        })}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </RecordTable>
          </div>
        </div>
      )}
      <RecordPagination page={page.page} pages={page.pages} select={page.select} />
    </AdminShell>
  );
}
