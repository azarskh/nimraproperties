import { useEffect, useRef } from "react";
import type * as L from "leaflet";

export const PUNE_CENTER: [number, number] = [18.5204, 73.8567];

export type MapMarker = {
  id: string;
  lat: number;
  lng: number;
  label: string;
  href?: string;
  price?: string;
  image?: string;
  representativeImage?: boolean;
};

/** Browser-only map. Leaflet is imported dynamically after mount so SSR never touches it. */
export function LeafletMap({
  markers = [],
  pin,
  onPinChange,
  onBoundsChange,
  initialBounds,
  className,
  zoom = 12,
}: {
  markers?: MapMarker[];
  pin?: { lat: number; lng: number } | null;
  initialBounds?: [number, number, number, number] | undefined;
  onBoundsChange?: (bounds: [number, number, number, number]) => void;
  onPinChange?: (p: { lat: number; lng: number }) => void;
  className?: string;
  zoom?: number;
}) {
  const el = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerRef = useRef<L.LayerGroup | null>(null);
  const pinRef = useRef<L.Marker | null>(null);
  const initialFitRef = useRef(Boolean(initialBounds));
  const libRef = useRef<typeof L | null>(null);
  const latest = useRef(sync);
  latest.current = sync;
  const boundsCallback = useRef(onBoundsChange);
  boundsCallback.current = onBoundsChange;
  const cbRef = useRef(onPinChange);
  cbRef.current = onPinChange;

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const lib = (await import("leaflet")).default;
      if (cancelled || !el.current || mapRef.current) return;
      libRef.current = lib;
      const center = pin ? [pin.lat, pin.lng] : PUNE_CENTER;
      const map = lib.map(el.current, { minZoom: 6 }).setView(center as [number, number], zoom);
      if (initialBounds) {
        const [south, west, north, east] = initialBounds;
        map.fitBounds(
          [
            [south, west],
            [north, east],
          ],
          { animate: false },
        );
      }
      lib
        .tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
          attribution: "&copy; OpenStreetMap contributors",
          maxZoom: 19,
        })
        .addTo(map);
      layerRef.current = lib.layerGroup().addTo(map);
      mapRef.current = map;
      if (cbRef.current) {
        map.on("click", (e: L.LeafletMouseEvent) =>
          cbRef.current?.({ lat: e.latlng.lat, lng: e.latlng.lng }),
        );
      }
      const reportBounds = () => {
        if (!boundsCallback.current) return;
        const bounds = map.getBounds();
        boundsCallback.current([
          Math.max(-90, bounds.getSouth()),
          Math.max(-180, bounds.getWest()),
          Math.min(90, bounds.getNorth()),
          Math.min(180, bounds.getEast()),
        ]);
      };
      if (boundsCallback.current)
        map.on("moveend", () => {
          reportBounds();
          latest.current();
        });
      reportBounds();
      latest.current();
    })();
    return () => {
      cancelled = true;
      mapRef.current?.remove();
      mapRef.current = null;
      pinRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function icon(lib: typeof L) {
    return lib.divIcon({
      className: "",
      html: '<div style="width:22px;height:22px;border-radius:50% 50% 50% 0;transform:rotate(-45deg);background:var(--destructive);border:3px solid white;box-shadow:0 2px 6px rgba(0,0,0,.3)"></div>',
      iconSize: [22, 22],
      iconAnchor: [11, 22],
    });
  }

  function sync() {
    const lib = libRef.current;
    const map = mapRef.current;
    if (!lib || !map || !layerRef.current) return;
    layerRef.current.clearLayers();
    if (boundsCallback.current) {
      if (!initialFitRef.current && markers.length) {
        initialFitRef.current = true;
        const points = markers.map((marker) => [marker.lat, marker.lng] as [number, number]);
        if (points.length === 1) map.setView(points[0]!, 14, { animate: false });
        else map.fitBounds(points, { padding: [32, 32], maxZoom: 14, animate: false });
        layerRef.current.clearLayers();
      }
      const groups = new Map<string, MapMarker[]>();
      for (const marker of markers) {
        const point = map.latLngToLayerPoint([marker.lat, marker.lng]);
        const key = [Math.floor(point.x / 64), Math.floor(point.y / 64)].join(":");
        const group = groups.get(key) ?? [];
        group.push(marker);
        groups.set(key, group);
      }
      for (const group of groups.values()) {
        const first = group[0]!;
        const badge = document.createElement("span");
        badge.className =
          "inline-block whitespace-nowrap rounded-full border bg-card px-2 py-1 font-semibold text-primary shadow";
        badge.textContent =
          group.length > 1 ? String(group.length) + " properties" : (first.price ?? first.label);
        const popup = document.createElement("div");
        popup.className = "max-h-64 space-y-3 overflow-auto";
        for (const property of group) {
          const link = document.createElement("a");
          link.className = "block";
          if (property.href?.startsWith("/properties/")) link.href = property.href;
          if (property.image) {
            const photo = document.createElement("img");
            photo.src = property.image;
            photo.alt = property.representativeImage
              ? "Representative image, not actual property"
              : "";
            photo.className = "aspect-video w-40 rounded object-cover";
            if (property.representativeImage) {
              const frame = document.createElement("div");
              frame.className = "relative mb-1";
              const disclosure = document.createElement("span");
              disclosure.className =
                "absolute bottom-1 left-1 rounded bg-[#17382f] px-1.5 py-0.5 text-[10px] font-semibold text-white";
              disclosure.textContent = "Representative image";
              frame.append(photo, disclosure);
              link.append(frame);
            } else {
              photo.classList.add("mb-1");
              link.append(photo);
            }
          }
          link.append(
            document.createTextNode([property.label, property.price].filter(Boolean).join(" · ")),
          );
          popup.append(link);
        }
        lib
          .marker([first.lat, first.lng], {
            icon: lib.divIcon({
              html: badge,
              className: "text-center",
              iconSize: [88, 30],
              iconAnchor: [44, 15],
            }),
          })
          .addTo(layerRef.current)
          .bindPopup(popup, { autoPan: false });
      }
      return;
    }
    const pts: [number, number][] = [];
    markers.forEach((m) => {
      const mk = lib.marker([m.lat, m.lng], { icon: icon(lib) }).addTo(layerRef.current!);
      mk.bindPopup(
        m.href
          ? `<a href="${m.href}" style="font-weight:600">${escapeHtml(m.label)}</a>`
          : escapeHtml(m.label),
      );
      pts.push([m.lat, m.lng]);
    });
    if (pts.length > 1) map.fitBounds(pts, { padding: [30, 30] });
    else if (pts[0]) map.setView(pts[0], 14);

    if (onPinChange !== undefined || pin) {
      if (pin) {
        if (!pinRef.current) {
          pinRef.current = lib
            .marker([pin.lat, pin.lng], { icon: icon(lib), draggable: !!cbRef.current })
            .addTo(map);
          pinRef.current.on("dragend", () => {
            const ll = pinRef.current!.getLatLng();
            cbRef.current?.({ lat: ll.lat, lng: ll.lng });
          });
        } else pinRef.current.setLatLng([pin.lat, pin.lng]);
      }
    }
  }

  useEffect(() => {
    sync();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [markers, pin?.lat, pin?.lng]);

  return <div ref={el} className={className ?? "h-72 w-full rounded-lg"} style={{ zIndex: 0 }} />;
}

function escapeHtml(s: string) {
  return s.replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!,
  );
}

/** Search an address with OpenStreetMap's geocoder. */
export async function geocode(q: string): Promise<{ lat: number; lng: number } | null> {
  const r = await fetch(
    `https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(q + ", Pune")}`,
  );
  const j = (await r.json()) as { lat: string; lon: string }[];
  return j[0] ? { lat: Number(j[0].lat), lng: Number(j[0].lon) } : null;
}
