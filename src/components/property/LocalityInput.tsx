import { useId, type ComponentProps } from "react";
import { Input } from "@/components/ui/input";
import { puneLocalities } from "@/lib/property-discovery";

export function LocalityInput({
  city = "Pune",
  ...props
}: ComponentProps<typeof Input> & { city?: string }) {
  const id = useId();
  const usePune = city.trim().toLowerCase() === "pune";
  return (
    <>
      <Input {...props} list={usePune ? id : undefined} />
      {usePune && (
        <datalist id={id}>
          {puneLocalities.map((locality) => (
            <option key={locality} value={locality} />
          ))}
        </datalist>
      )}
    </>
  );
}
