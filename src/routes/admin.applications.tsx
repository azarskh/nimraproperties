import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Check, Eye, LoaderCircle, X } from "lucide-react";
import { toast } from "sonner";
import { AdminShell } from "@/components/admin/AdminShell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/integrations/supabase/client";
import type { Tables, Json } from "@/integrations/supabase/types";
import { propertyDetailFieldCopy } from "@/lib/property-detail-field";

export const Route = createFileRoute("/admin/applications")({
  head: () => ({ meta: [{ title: "Seller applications | Nimra Properties" }] }),
  component: Applications,
});

type App = Tables<"seller_applications">;
type Detail = {
  description?: string;
  address?: string;
  carpet_area?: number | string | null;
  bhk?: string;
  [key: string]: Json | undefined;
};

function Applications() {
  const [apps, setApps] = useState<App[]>([]);
  const [photos, setPhotos] = useState<Record<string, string[]>>({});
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState("all");

  async function load() {
    const { data, error } = await supabase
      .from("seller_applications")
      .select("*")
      .order("created_at", { ascending: false });
    if (error) {
      toast.error("Could not load seller applications.");
      setLoading(false);
      return;
    }
    setApps(data ?? []);
    const paths = [...new Set((data ?? []).flatMap((app) => app.photo_paths ?? []))];
    if (paths.length) {
      const { data: signed } = await supabase.storage
        .from("property-photos")
        .createSignedUrls(paths, 3600);
      const map = new Map(signed?.map((x) => [x.path, x.signedUrl]) ?? []);
      setPhotos(
        Object.fromEntries(
          (data ?? []).map((app) => [
            app.id,
            (app.photo_paths ?? []).map((p) => map.get(p)).filter(Boolean) as string[],
          ]),
        ),
      );
    }
    setLoading(false);
  }
  useEffect(() => {
    void load();
  }, []);

  const visibleApps =
    statusFilter === "all" ? apps : apps.filter((app) => app.status === statusFilter);
  const pendingCount = apps.filter((app) =>
    ["pending_review", "under_verification", "changes_requested"].includes(app.status),
  ).length;

  async function setStatus(app: App, status: string) {
    setBusyId(app.id);
    const { error } = await supabase
      .from("seller_applications")
      .update({ status, admin_notes: notes[app.id] ?? app.admin_notes })
      .eq("id", app.id);
    setBusyId(null);
    if (error) {
      toast.error("Could not update the application.");
      return;
    }
    toast.success(
      status === "ready_to_publish"
        ? "Application approved. Create a property draft when ready."
        : `Application marked ${status.replaceAll("_", " ")}.`,
    );
    await load();
  }

  async function createDraft(app: App) {
    if (app.property_id) {
      toast.error("This application already has a property record.");
      return;
    }
    setBusyId(app.id);
    const d = (app.details ?? {}) as Detail;
    const base =
      app.title
        .toLowerCase()
        .normalize("NFKD")
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "")
        .slice(0, 80) || "property";
    const { data: property, error } = await supabase
      .from("properties")
      .insert({
        title: app.title,
        slug: `${base}-${app.id.slice(0, 8)}`,
        category: app.category as "residential" | "commercial" | "plot",
        purpose: app.purpose as "sell" | "rent" | "lease",
        property_type: app.property_type,
        description: d.description ?? null,
        city: app.city || "Pune",
        locality: app.locality ?? "",
        address: d.address ?? null,
        carpet_area: d.carpet_area == null || d.carpet_area === "" ? null : Number(d.carpet_area),
        bhk: d.bhk ?? null,
        price: app.expected_price ?? 0,
        photos: app.photo_paths ?? [],
        owner_name: app.owner_name,
        owner_phone: app.owner_phone,
        owner_email: app.owner_email,
        seller_user_id: app.owner_user_id,
        application_id: app.id,
        status: "draft",
      })
      .select("id")
      .single();
    if (error || !property) {
      setBusyId(null);
      toast.error(error?.message ?? "Could not create the property draft.");
      return;
    }
    const { error: appError } = await supabase
      .from("seller_applications")
      .update({ status: "converted", property_id: property.id })
      .eq("id", app.id);
    setBusyId(null);
    if (appError) {
      toast.error(
        "The property draft was created, but the application link did not update. Refresh before retrying.",
      );
      await load();
      return;
    }
    toast.success("Property draft created. Publish it from Properties when ready.");
    await load();
  }

  return (
    <AdminShell>
      <div>
        <p className="text-xs font-semibold uppercase tracking-widest text-gold">Review queue</p>
        <h1 className="mt-1 text-3xl font-semibold text-primary">Seller applications</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Review seller and property details. Approval creates a draft; publishing is a separate
          step.
        </p>
      </div>
      <section className="mt-6 rounded-xl border bg-card p-4 sm:p-5" aria-label="Application list">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-lg font-semibold text-primary">All applications</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              {apps.length} {apps.length === 1 ? "submission" : "submissions"} · {pendingCount}{" "}
              awaiting review
            </p>
          </div>
          <label className="flex items-center gap-2 text-sm">
            <span className="text-muted-foreground">Show</span>
            <select
              value={statusFilter}
              onChange={(event) => setStatusFilter(event.target.value)}
              className="h-10 min-w-40 rounded-md border bg-background px-3 text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <option value="all">All applications</option>
              <option value="pending_review">Pending review</option>
              <option value="under_verification">Under verification</option>
              <option value="changes_requested">Changes requested</option>
              <option value="ready_to_publish">Approved</option>
              <option value="converted">Draft created</option>
              <option value="rejected">Rejected</option>
            </select>
          </label>
        </div>
      </section>
      {loading ? (
        <p className="mt-8 text-sm text-muted-foreground">Loading applications…</p>
      ) : apps.length === 0 ? (
        <div className="mt-7 rounded-xl border border-dashed bg-card p-10 text-center text-sm text-muted-foreground">
          No applications yet. New seller submissions will appear here.
        </div>
      ) : visibleApps.length === 0 ? (
        <div className="mt-4 rounded-xl border border-dashed bg-card p-8 text-center text-sm text-muted-foreground">
          No applications match this status.
        </div>
      ) : (
        <div className="mt-4 grid gap-4">
          {visibleApps.map((app) => {
            const detail = (app.details ?? {}) as Detail;
            const working = busyId === app.id;
            return (
              <article key={app.id} className="rounded-xl border bg-card p-5 md:p-6">
                <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
                  <div>
                    <p className="text-xs text-muted-foreground">
                      {app.ref_code ?? "Seller submission"} ·{" "}
                      {new Date(app.created_at).toLocaleDateString()}
                    </p>
                    <h2 className="mt-1 text-xl font-semibold text-primary">{app.title}</h2>
                    <p className="mt-1 text-sm text-muted-foreground">
                      {app.category} · {app.purpose} · {app.property_type} · {app.locality},{" "}
                      {app.city}
                    </p>
                  </div>
                  <Badge
                    variant={
                      app.status === "rejected"
                        ? "destructive"
                        : app.status === "converted"
                          ? "default"
                          : "secondary"
                    }
                  >
                    {app.status.replaceAll("_", " ")}
                  </Badge>
                </div>
                <div className="mt-5 grid gap-5 md:grid-cols-[1fr_1fr]">
                  <div className="space-y-2 text-sm">
                    <h3 className="font-semibold text-primary">Seller contact</h3>
                    <p>{app.owner_name}</p>
                    <p>
                      <a className="text-primary underline" href={`tel:${app.owner_phone}`}>
                        {app.owner_phone}
                      </a>
                    </p>
                    <p className="break-all">{app.owner_email ?? "No email supplied"}</p>
                    <p className="border-t pt-2 text-muted-foreground">
                      Expected price:{" "}
                      {app.expected_price == null
                        ? "Not provided"
                        : `₹${Number(app.expected_price).toLocaleString("en-IN")}`}
                    </p>
                    <p className="whitespace-pre-wrap text-muted-foreground">
                      {detail.description || "No description provided."}
                    </p>
                    {detail.address && (
                      <p className="text-muted-foreground">Address: {detail.address}</p>
                    )}
                    {detail.carpet_area && (
                      <p className="text-muted-foreground">
                        Carpet area: {detail.carpet_area} sq ft
                      </p>
                    )}
                    {detail.bhk && (
                      <p className="text-muted-foreground">
                        {propertyDetailFieldCopy(app.category).label}: {detail.bhk}
                      </p>
                    )}
                  </div>
                  <div>
                    <h3 className="mb-2 text-sm font-semibold text-primary">Photos</h3>
                    {photos[app.id]?.length ? (
                      <div className="grid grid-cols-2 gap-2">
                        {photos[app.id]?.map((src) => (
                          <a key={src} href={src} target="_blank" rel="noreferrer">
                            <img
                              src={src}
                              alt={`Photo for ${app.title}`}
                              className="aspect-[4/3] w-full rounded-lg object-cover"
                            />
                          </a>
                        ))}
                      </div>
                    ) : (
                      <p className="rounded-lg border border-dashed p-5 text-sm text-muted-foreground">
                        No photos attached.
                      </p>
                    )}
                  </div>
                </div>
                <div className="mt-5 border-t pt-4">
                  <label className="mb-1.5 block text-sm font-medium" htmlFor={`notes-${app.id}`}>
                    Admin note / seller update
                  </label>
                  <Textarea
                    id={`notes-${app.id}`}
                    rows={2}
                    value={notes[app.id] ?? app.admin_notes ?? ""}
                    onChange={(e) => setNotes({ ...notes, [app.id]: e.target.value })}
                    placeholder="Add a note before requesting changes or rejecting."
                  />
                  <div className="mt-3 flex flex-wrap gap-2">
                    {app.status === "pending_review" ||
                    app.status === "under_verification" ||
                    app.status === "changes_requested" ? (
                      <>
                        <Button
                          disabled={working}
                          onClick={() => void setStatus(app, "ready_to_publish")}
                        >
                          <Check className="mr-2 h-4 w-4" />
                          Approve
                        </Button>
                        <Button
                          variant="outline"
                          disabled={working}
                          onClick={() => void setStatus(app, "changes_requested")}
                        >
                          <Eye className="mr-2 h-4 w-4" />
                          Request changes
                        </Button>
                        <Button
                          variant="destructive"
                          disabled={working}
                          onClick={() => void setStatus(app, "rejected")}
                        >
                          <X className="mr-2 h-4 w-4" />
                          Reject
                        </Button>
                      </>
                    ) : app.status === "ready_to_publish" ? (
                      <Button disabled={working} onClick={() => void createDraft(app)}>
                        {working && <LoaderCircle className="mr-2 h-4 w-4 animate-spin" />}Create
                        property draft
                      </Button>
                    ) : app.status === "converted" ? (
                      <span className="text-sm text-muted-foreground">
                        Property is linked. Publish it from the Properties section.
                      </span>
                    ) : (
                      <span className="text-sm text-muted-foreground">
                        This application is {app.status.replaceAll("_", " ")}.
                      </span>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </AdminShell>
  );
}

