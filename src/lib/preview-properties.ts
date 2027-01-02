import { isolatedReview } from "./visual-preview";
import { amenityAliases, discoveryType, isDiscoveryType } from "./property-discovery";
import sampleVilla from "@/assets/hero-villa.jpg";
import type { PropertyFilters, PublicProperty } from "./public.functions";

const sampleHome = "/review-media/hero-home.jpg";
const sampleInterior = "/review-media/hero-login.jpg";

const example: PublicProperty = {
  id: "fd014445-928f-4e83-8268-9984cb2daca6",
  ref_code: "PREVIEW-1",
  slug: "preview-dhanori-apartment",
  title: "Dhanori Apartment",
  category: "residential",
  purpose: "sell",
  property_type: "Apartment",
  bhk: "2 BHK",
  project_name: null,
  description:
    "A synthetic listing for reviewing the catalogue, gallery and guided visit experience in this preview.",
  city: "Pune",
  locality: "Dhanori",
  latitude: 18.58,
  longitude: 73.901,
  carpet_area: 850,
  builtup_area: 1050,
  total_floors: 7,
  floor_number: 3,
  property_age: null,
  parking: "Covered parking",
  facing: null,
  possession_status: "Ready to Move",
  furnishing: "Semi-Furnished",
  price: 7000000,
  price_negotiable: false,
  listing_terms: {},
  maintenance: null,
  deposit: null,
  amenities: ["Lift / Elevator", "Covered Parking"],
  landmarks: [],
  photos: [],
  photo_metadata: [],
  photo_urls: [sampleHome, sampleInterior, sampleVilla],
  video_url: null,
  featured: false,
  interest_count: 0,
  published_at: null,
  created_at: "2026-01-01T00:00:00Z",
};

export const previewProperties: PublicProperty[] = [
  isolatedReview
    ? {
        ...example,
        id: "00000000-0000-4000-8000-000000000101",
        ref_code: "PR-QA-01",
        slug: "local-review-home",
        title: "Synthetic Review Example Apartment",
        price: 5000000,
        featured: true,
        photo_urls: ["/review-media/hero-home.jpg"],
      }
    : example,
  {
    ...example,
    id: "1f3673f8-8e9d-4ae7-a24c-3a380f64c08b",
    ref_code: "PREVIEW-2",
    slug: "preview-wagholi-villa",
    title: "Wagholi Villa",
    locality: "Wagholi",
    property_type: "Villa",
    bhk: "3 BHK",
    latitude: 18.584,
    longitude: 73.982,
    carpet_area: 1550,
    builtup_area: 1800,
    price: 12500000,
    floor_number: null,
    total_floors: null,
    photo_urls: [sampleVilla, sampleInterior],
  },
  {
    ...example,
    id: "369eeb6d-0848-4f47-84ea-1e1d68083a0f",
    ref_code: "PREVIEW-3",
    slug: "demo-preview-kharadi",
    title: "Kharadi Apartment",
    locality: "Kharadi",
    purpose: "rent",
    price: 23000,
    latitude: 18.55,
    longitude: 73.94,
    photo_urls: [sampleInterior],
  },
];

export function filterPreviewProperties(filters: PropertyFilters) {
  const query = filters.q?.toLowerCase().trim();
  const items = previewProperties.filter((p) => {
    const [s, w, n, e] = filters.bounds ?? [-90, -180, 90, 180];
    return (
      (!query || [p.title, p.locality, p.city].some((v) => v.toLowerCase().includes(query))) &&
      (filters.featuredOnly == null || filters.featuredOnly === p.featured) &&
      (!filters.purpose || filters.purpose === p.purpose) &&
      (!filters.ids || filters.ids.includes(p.id)) &&
      (!filters.categories?.length || filters.categories.some((c) => c === p.category)) &&
      (!filters.types?.length ||
        filters.types.some((type) =>
          isDiscoveryType(type)
            ? type === discoveryType(p.category, p.property_type, p.bhk)
            : type === p.property_type,
        )) &&
      (!filters.bhk?.length || (!!p.bhk && filters.bhk.includes(p.bhk))) &&
      (!filters.parking || filters.parking === p.parking) &&
      (!filters.furnishing || filters.furnishing === p.furnishing) &&
      !filters.availableBy &&
      !filters.vastuAligned &&
      !filters.petsAllowed &&
      (filters.amenities ?? []).every((name) =>
        (Object.hasOwn(amenityAliases, name) ? (amenityAliases[name] ?? [name]) : [name]).some(
          (alias) => p.amenities.includes(alias),
        ),
      ) &&
      p.price >= (filters.minPrice ?? 0) &&
      p.price <= (filters.maxPrice ?? Infinity) &&
      (p.carpet_area ?? 0) >= (filters.minArea ?? 0) &&
      (p.carpet_area ?? 0) <= (filters.maxArea ?? Infinity) &&
      p.latitude! >= s &&
      p.latitude! <= n &&
      p.longitude! >= w &&
      p.longitude! <= e
    );
  });
  if (filters.sort === "price_asc") items.sort((a, b) => a.price - b.price);
  if (filters.sort === "price_desc") items.sort((a, b) => b.price - a.price);
  const pageSize = filters.pageSize ?? 12;
  const offset = ((filters.page ?? 1) - 1) * pageSize;
  return { items: items.slice(offset, offset + pageSize), total: items.length, error: null };
}
