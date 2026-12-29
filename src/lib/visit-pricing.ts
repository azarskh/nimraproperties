// Default visit fees in paise. Keep the distance unrounded at each boundary.
export function defaultVisitFee(distanceKm: number | null) {
  if (distanceKm === null || !Number.isFinite(distanceKm) || distanceKm < 0) {
    return { kind: "unverified" } as const;
  }
  const tier = [
    { through: 10, paise: 0 },
    { through: 15, paise: 15_000 },
    { through: 20, paise: 25_000 },
    { through: 25, paise: 35_000 },
    { through: 30, paise: 45_000 },
  ].find(({ through }) => distanceKm <= through);
  return tier ? ({ kind: "priced", paise: tier.paise } as const) : ({ kind: "quote" } as const);
}

export function defaultTourFee(properties: { id: string; distanceKm: number | null }[]) {
  if (
    properties.length < 1 ||
    properties.length > 3 ||
    new Set(properties.map(({ id }) => id)).size !== properties.length
  ) {
    return { kind: "invalid_itinerary" } as const;
  }
  const distances = properties.map(({ distanceKm }) => distanceKm);
  if (distances.some((value) => defaultVisitFee(value).kind === "unverified")) {
    return { kind: "unverified" } as const;
  }
  return defaultVisitFee(Math.max(...distances.map((value) => value ?? 0)));
}
