export type MapBounds = [number, number, number, number];
type Coordinates = { latitude: number | null; longitude: number | null };

export function hasMapCoordinates<T extends Coordinates>(
  property: T,
): property is T & { latitude: number; longitude: number } {
  const { latitude, longitude } = property;
  return (
    latitude !== null &&
    longitude !== null &&
    Number.isFinite(latitude) &&
    Number.isFinite(longitude) &&
    Math.abs(latitude) <= 90 &&
    Math.abs(longitude) <= 180
  );
}

/** Only the map's accompanying cards follow the viewport. Listings without a
 * verified location remain visible; Grid and List never inherit map bounds. */
export function visiblePropertiesForView<T extends Coordinates>(
  items: T[],
  view: "grid" | "list" | "map",
  bounds?: MapBounds,
): T[] {
  if (view !== "map" || !bounds) return items;
  const [south, west, north, east] = bounds;
  return items.filter(
    (property) =>
      !hasMapCoordinates(property) ||
      (property.latitude >= south &&
        property.latitude <= north &&
        (west <= east
          ? property.longitude >= west && property.longitude <= east
          : property.longitude >= west || property.longitude <= east)),
  );
}
