import { useQuery } from "@tanstack/react-query";
import { listPublicServices } from "./public.functions";
import {
  Camera,
  Paintbrush,
  Wrench,
  Sparkles,
  Truck,
  Building2,
  FileText,
  Star,
  House,
} from "lucide-react";

export const services = [
  {
    code: "photography",
    title: "Professional photoshoot",
    icon: Camera,
    description: "A 30-minute on-site photography session.",
    includes: "Arrange a session to photograph your property for its listing.",
  },
  {
    code: "painting",
    title: "Painting",
    icon: Paintbrush,
    description: "Refresh rooms before listing or handover.",
    includes: "Describe the rooms or surfaces that need painting so Nimra can discuss the scope.",
  },
  {
    code: "plumbing",
    title: "Plumbing",
    icon: Wrench,
    description: "Help arranging plumbing work.",
    includes: "Share the issue or work needed so Nimra can discuss next steps.",
  },
  {
    code: "cleaning",
    title: "Cleaning",
    icon: Sparkles,
    description: "Prepare a property for viewings or handover.",
    includes: "Tell Nimra which areas need cleaning and when you need the work done.",
  },
  {
    code: "moving",
    title: "Packers & movers",
    icon: Truck,
    description: "Help planning a property move.",
    includes: "Share the pickup area, destination and preferred move date to discuss options.",
  },
  {
    code: "remote_management",
    title: "Property management",
    icon: Building2,
    description: "Help looking after a property from afar.",
    includes: "Discuss ongoing property care and the tasks you need help coordinating.",
  },
  {
    code: "rental_agreement",
    title: "Agreement assistance",
    icon: FileText,
    description: "Guidance on preparing rental paperwork.",
    includes: "Discuss the documents and details needed to prepare your rental agreement.",
  },
  {
    code: "promotion",
    title: "Listing promotion",
    icon: Star,
    description: "Explore optional visibility for an eligible listing.",
    includes: "Ask about current promotion options for an existing listing.",
  },
];

export function catalogue(
  config:
    | {
        items: { code: string; title: string; description: string; fee_paise?: number | null }[];
        failed: boolean;
      }
    | undefined,
) {
  if (!config || config.failed)
    return services.map((service) => ({ ...service, fee: null, configured: false }));
  return config.items
    .filter((item) => item.code !== "video")
    .map((item) => {
      const known = services.find((service) => service.code === item.code);
      return {
        ...item,
        ...known,
        icon: known?.icon ?? House,
        includes: known?.includes ?? item.description,
        fee: item.fee_paise ?? null,
        configured: true,
      };
    });
}

export function usePublicServices() {
  const { data } = useQuery({
    queryKey: ["public-owner-services"],
    queryFn: () => listPublicServices(),
  });
  return catalogue(data);
}
