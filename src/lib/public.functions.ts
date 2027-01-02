import { amenityAliases, isDiscoveryType } from "./property-discovery";
import { visualPreview, isolatedReview } from "./visual-preview";
import { previewProperties, filterPreviewProperties } from "./preview-properties";
import { createServerFn } from "@tanstack/react-start";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import type { Database, Json } from "@/integrations/supabase/types";

function publicClient() {
  const key = process.env["SUPABASE_PUBLISHABLE_KEY"]!;
  return createClient<Database>(process.env["SUPABASE_URL"]!, key, {
    auth: { persistSession: false, autoRefreshToken: false, storage: undefined },
    global: {
      fetch: (input, init) => {
        const h = new Headers(init?.headers);
        if (key.startsWith("sb_") && h.get("Authorization") === `Bearer ${key}`)
          h.delete("Authorization");
        h.set("apikey", key);
        return fetch(input, { ...init, headers: h });
      },
    },
  });
}

const PUBLIC_COLS =
  "id, ref_code, slug, title, category, purpose, property_type, bhk, project_name, description, city, locality, latitude:public_latitude, longitude:public_longitude, carpet_area, builtup_area, total_floors, floor_number, property_age, parking, facing, possession_status, furnishing, price, price_negotiable, listing_terms, maintenance, deposit, amenities, landmarks, photos, photo_metadata, video_url, featured, interest_count, published_at, created_at";

export type PublicProperty = {
  id: string;
  ref_code: string | null;
  slug: string;
  title: string;
  category: string;
  purpose: string;
  property_type: string;
  bhk: string | null;
  project_name: string | null;
  description: string | null;
  city: string;
  locality: string;

  latitude: number | null;
  longitude: number | null;
  carpet_area: number | null;
  builtup_area: number | null;
  total_floors: number | null;
  floor_number: number | null;
  property_age: string | null;
  parking: string | null;
  facing: string | null;
  possession_status: string | null;
  furnishing: string | null;
  price: number;
  price_negotiable: boolean;
  listing_terms: Json;
  maintenance: number | null;
  deposit: number | null;
  amenities: string[];
  landmarks: { name: string; distance: string }[];
  photos: string[];
  photo_metadata: Json;
  photo_urls: string[];
  visit_quote?: z.infer<typeof visitQuoteSchema> | undefined;
  video_url: string | null;
  featured: boolean;
  interest_count: number;
  published_at: string | null;
  created_at: string;
};

const visitQuoteSchema = z.object({
  status: z.enum(["unverified", "custom_quote", "priced"]),
  fee_paise: z.number().int().nonnegative().nullable(),
});

async function withSignedPhotos(
  sb: ReturnType<typeof publicClient>,
  rows: Record<string, unknown>[],
  firstOnly = false,
): Promise<PublicProperty[]> {
  const paths = Array.from(
    new Set(
      rows.flatMap((r) => ((r["photos"] as string[]) ?? []).slice(0, firstOnly ? 1 : undefined)),
    ),
  );
  const map = new Map<string, string>();
  if (paths.length) {
    const { data } = await sb.storage.from("property-photos").createSignedUrls(paths, 60 * 60 * 6);
    data?.forEach((d) => d.path && d.signedUrl && map.set(d.path, d.signedUrl));
  }
  return rows.map((r) => ({
    ...(r as unknown as PublicProperty),
    photos: ((r["photos"] as string[]) ?? []).filter((p) => map.has(p)),
    landmarks: Array.isArray(r["landmarks"]) ? (r["landmarks"] as PublicProperty["landmarks"]) : [],
    photo_urls: ((r["photos"] as string[]) ?? [])
      .map((p) => map.get(p))
      .filter(Boolean) as string[],
  }));
}

const filterSchema = z.object({
  ids: z.array(z.string().uuid()).max(100).optional(),
  q: z.string().max(100).optional(),
  purpose: z.enum(["sell", "rent", "lease"]).optional(),
  categories: z
    .array(z.enum(["residential", "commercial", "plot"]))
    .max(3)
    .optional(),
  types: z.array(z.string().max(40)).max(30).optional(),
  bhk: z.array(z.string().max(20)).max(10).optional(),
  furnishing: z.string().max(40).optional(),
  parking: z.enum(["Bike", "Car", "Both", "None"]).optional(),
  availableBy: z.string().date().optional(),
  amenities: z.array(z.string().max(60)).max(50).optional(),
  minPrice: z.number().min(0).optional(),
  maxPrice: z.number().min(0).optional(),
  minArea: z.number().min(0).optional(),
  maxArea: z.number().min(0).optional(),
  sort: z.enum(["newest", "price_asc", "price_desc", "popular"]).optional(),
  page: z.number().int().min(1).max(500).optional(),
  pageSize: z.number().int().min(1).max(100).optional(),
  bounds: z
    .tuple([
      z.number().min(-90).max(90),
      z.number().min(-180).max(180),
      z.number().min(-90).max(90),
      z.number().min(-180).max(180),
    ])
    .optional(),
  featuredFirst: z.boolean().optional(),
  featuredOnly: z.boolean().optional(),
  includeVisitQuotes: z.boolean().optional(),
  vastuAligned: z.boolean().optional(),
  petsAllowed: z.boolean().optional(),
});
export type PropertyFilters = z.infer<typeof filterSchema>;

export const listPublicProperties = createServerFn({ method: "POST" })
  .validator((d: unknown) => filterSchema.parse(d ?? {}))
  .handler(async ({ data: f }) => {
    if (visualPreview || isolatedReview) return filterPreviewProperties(f);
    const sb = publicClient();
    const page = f.page ?? 1;
    const size = f.pageSize ?? 12;
    let q = sb.from("properties").select(PUBLIC_COLS, { count: "exact" }).eq("status", "published");
    if (f.bounds) {
      const [south, west, north, east] = f.bounds;
      q = q
        .gte("public_latitude", south)
        .lte("public_latitude", north)
        .gte("public_longitude", west)
        .lte("public_longitude", east);
    }
    if (f.ids) q = q.in("id", f.ids);
    if (f.q) {
      const s = f.q.replace(/[%,()]/g, " ").trim();
      if (s)
        q = q.or(
          `locality.ilike.%${s}%,city.ilike.%${s}%,title.ilike.%${s}%,project_name.ilike.%${s}%`,
        );
    }
    if (f.purpose) q = q.eq("purpose", f.purpose);
    if (f.categories?.length) q = q.in("category", f.categories);
    if (f.types?.length) {
      const modern = f.types.filter(isDiscoveryType);
      const legacy = f.types.filter((type) => !isDiscoveryType(type));
      if (!modern.length) q = q.in("property_type", legacy);
      else if (!legacy.length) q = q.in("discovery_type", modern);
      else {
        const literal = (values: string[]) =>
          values.map((value) => JSON.stringify(value)).join(",");
        q = q.or(`discovery_type.in.(${literal(modern)}),property_type.in.(${literal(legacy)})`);
      }
    }
    if (f.bhk?.length) q = q.in("bhk", f.bhk);
    if (f.parking) q = q.eq("parking", f.parking);
    if (f.furnishing) q = q.eq("furnishing", f.furnishing);
    if (f.availableBy) q = q.lte("listing_terms->specifications->>available_from", f.availableBy);
    for (const amenity of f.amenities ?? []) {
      const aliases = Object.hasOwn(amenityAliases, amenity) ? amenityAliases[amenity] : undefined;
      if (aliases) q = q.overlaps("amenities", [...aliases]);
      else q = q.contains("amenities", [amenity]);
    }
    if (f.vastuAligned) q = q.eq("listing_terms->>vastu", "Owner declares Vastu aligned");
    if (f.petsAllowed) q = q.eq("listing_terms->rental_use->>pet_policy", "Allowed");
    if (f.minPrice != null) q = q.gte("price", f.minPrice);
    if (f.maxPrice != null) q = q.lte("price", f.maxPrice);
    if (f.minArea != null) q = q.gte("carpet_area", f.minArea);
    if (f.maxArea != null) q = q.lte("carpet_area", f.maxArea);
    if (f.featuredOnly != null) q = q.eq("featured", f.featuredOnly);
    if (f.featuredFirst) q = q.order("featured", { ascending: false });
    switch (f.sort) {
      case "price_asc":
        q = q.order("price", { ascending: true });
        break;
      case "price_desc":
        q = q.order("price", { ascending: false });
        break;
      case "popular":
        q = q.order("interest_count", { ascending: false });
        break;
      default:
        q = q.order("published_at", { ascending: false, nullsFirst: false });
    }
    q = q.order("id").range((page - 1) * size, page * size - 1);
    const { data, count, error } = await q;
    if (error) {
      console.error(error);
      return { items: [] as PublicProperty[], total: 0, error: "Could not load properties" };
    }
    const rows = (data ?? []) as Record<string, unknown>[];
    const items = await withSignedPhotos(sb, rows, true);
    return { items, total: count ?? 0, error: null as string | null };
  });

export const getPublicProperty = createServerFn({ method: "GET" })
  .validator((d: { slug: string }) => z.object({ slug: z.string().min(1).max(120) }).parse(d))
  .handler(async ({ data }) => {
    if (visualPreview || isolatedReview) {
      return {
        property: previewProperties.find((p) => p.slug === data.slug) ?? null,
        similar: previewProperties.filter((p) => p.slug !== data.slug),
        visitQuote: null,
        walkthrough: null,
      };
    }
    const sb = publicClient();
    const { data: row } = await sb
      .from("properties")
      .select(PUBLIC_COLS)
      .eq("slug", data.slug)
      .eq("status", "published")
      .maybeSingle();
    if (!row)
      return {
        property: null,
        similar: [] as PublicProperty[],
        visitQuote: null,
        walkthrough: null,
      };
    const [property] = await withSignedPhotos(sb, [row as Record<string, unknown>]);
    if (!property)
      return {
        property: null,
        similar: [] as PublicProperty[],
        visitQuote: null,
        walkthrough: null,
      };
    const { data: sim } = await sb
      .from("properties")
      .select(PUBLIC_COLS)
      .eq("status", "published")
      .eq("category", property.category)
      .neq("id", property.id)
      .limit(4);
    const similar = await withSignedPhotos(sb, (sim ?? []) as Record<string, unknown>[], true);
    let walkthrough: string | null = null;
    try {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { data: path } = await supabaseAdmin.rpc("published_walkthrough_path", {
        property: property.id,
      });
      if (path) {
        const { data: signed } = await supabaseAdmin.storage
          .from("property-walkthroughs")
          .createSignedUrl(path, 300);
        walkthrough = signed?.signedUrl ?? null;
      }
    } catch {
      // Property details remain available if the walkthrough service is unavailable.
    }
    return { property, similar, visitQuote: null, walkthrough };
  });

export const listPublicServices = createServerFn({ method: "GET" }).handler(async () => {
  if (isolatedReview)
    return {
      items: [
        {
          code: "photography",
          title: "Professional photoshoot",
          description: "Sample photography service",
          fee_paise: null,
        },
        {
          code: "painting",
          title: "Painting",
          description: "Sample painting service",
          fee_paise: null,
        },
        {
          code: "plumbing",
          title: "Plumbing",
          description: "Sample plumbing service",
          fee_paise: null,
        },
        {
          code: "cleaning",
          title: "Cleaning",
          description: "Sample cleaning service",
          fee_paise: null,
        },
      ],
      failed: false,
    };
  if (visualPreview) return { items: [], failed: true };
  const client = publicClient();
  const priced = await client.rpc("public_service_catalogue");
  if (!priced.error) return { items: priced.data ?? [], failed: false };
  const { data, error } = await client.rpc("public_owner_services");
  return {
    items: (data ?? []).map((service) => ({ ...service, fee_paise: null })),
    failed: !!error,
  };
});
