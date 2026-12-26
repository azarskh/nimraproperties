export type PropertyCategory = "residential" | "commercial" | "plot";

type PropertyDetailFieldCopy = {
  label: string;
  placeholder: string;
};

export function propertyDetailFieldCopy(category: string): PropertyDetailFieldCopy {
  if (category === "commercial") {
    return { label: "Units or layout", placeholder: "For example: 3 offices or 2 shops" };
  }

  if (category === "plot") {
    return { label: "Plot dimensions", placeholder: "For example: 30 × 40 ft" };
  }

  return { label: "Home layout (RK / BHK)", placeholder: "Choose the home layout" };
}
