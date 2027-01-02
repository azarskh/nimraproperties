export const documentationAnswers = ["Yes", "No", "Not sure", "Not applicable"] as const;
export const documentLabels = {
  sale_deed: "Registered sale deed or agreement for sale",
  index_ii: "Index II",
  property_tax: "Property tax paid",
  occupancy_certificate: "Occupancy certificate",
  share_certificate: "Society share certificate",
  maintenance_clearance: "Maintenance dues cleared",
  land_record: "7/12 extract or property card",
  ownership_proof: "Proof of ownership",
  identity_proof: "Valid Owner identity proof",
  registered_rental: "Ready to sign a registered rental or leave and licence agreement",
  tenancy_agreement: "Existing tenancy agreement available",
  rental_restrictions: "Society rental restrictions checked",
  lender_clearance: "Lender clearance available",
} as const;
export type DocumentKey = keyof typeof documentLabels;
export const documentKeys = Object.keys(documentLabels) as DocumentKey[];

export const ownershipChoices = ["Vacant", "Tenant occupied", "Self occupied"] as const;
export const privateIntakeKeys = [
  "pin_code",
  "maps_url",
  "latitude",
  "longitude",
  "under_loan",
  "occupancy_status",
  "follow_up",
] as const;

export function relevantDocuments(
  category: string,
  purpose: string,
  values: Record<string, string>,
): DocumentKey[] {
  const keys: DocumentKey[] =
    purpose === "sell"
      ? [
          "sale_deed",
          "index_ii",
          "property_tax",
          ...(category === "plot"
            ? ["land_record" as const]
            : (["occupancy_certificate", "share_certificate", "maintenance_clearance"] as const)),
        ]
      : [
          "ownership_proof",
          "identity_proof",
          "property_tax",
          "registered_rental",
          ...(category === "plot" ? [] : ["rental_restrictions" as const]),
          ...(values["occupancy_status"] === "Tenant occupied"
            ? ["tenancy_agreement" as const]
            : []),
        ];
  return values["under_loan"] === "Yes" ? [...keys, "lender_clearance"] : keys;
}

export function privateListingIntake(
  category: string,
  purpose: string,
  values: Record<string, string>,
) {
  const intake: Record<string, string | number | Record<string, string>> = {};
  const pin = values["pin_code"]?.trim();
  const map = values["maps_url"]?.trim();
  if (pin && /^[1-9][0-9]{5}$/.test(pin)) intake["pin_code"] = pin;
  if (
    map &&
    /^https:\/\/(?:www\.google\.com\/maps(?:\/|\?)|maps\.app\.goo\.gl\/|maps\.google\.com\/)/i.test(
      map,
    )
  )
    intake["maps_url"] = map;
  if (values["latitude"] && values["longitude"]) {
    const latitude = Number(values["latitude"]);
    const longitude = Number(values["longitude"]);
    if (Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180) {
      intake["latitude"] = latitude;
      intake["longitude"] = longitude;
    }
  }
  const loan = values["under_loan"];
  const occupancy = values["occupancy_status"];
  const followUp = values["follow_up"];
  if (loan === "Yes" || loan === "No") intake["under_loan"] = loan;
  if (occupancy && ownershipChoices.some((choice) => choice === occupancy))
    intake["occupancy_status"] = occupancy;
  if (followUp === "Yes" || followUp === "No") intake["follow_up"] = followUp;
  const docs = Object.fromEntries(
    relevantDocuments(category, purpose, values).flatMap((key) => {
      const answer = values["doc_" + key];
      return answer && documentationAnswers.some((choice) => choice === answer)
        ? [[key, answer]]
        : [];
    }),
  );
  if (Object.keys(docs).length) intake["documents"] = docs;
  return intake;
}
