import { cn } from "@/lib/utils";

type PlaceholderProperty = {
  category?: string | null;
  property_type?: string | null;
  bhk?: string | null;
};
type Size = "card" | "compact" | "detail" | "thumbnail";

function propertyLabel(property: PlaceholderProperty) {
  const kind = property.property_type?.trim() || "Property";
  const configuration = property.bhk?.trim();
  const meaningful = configuration && !/^(not applicable|n\/a|none|other)$/i.test(configuration);
  return meaningful && !kind.toLowerCase().includes(configuration.toLowerCase())
    ? configuration + " " + kind
    : kind;
}

export function PropertyPhotoPlaceholder({
  property,
  size = "card",
  className,
}: {
  property: PlaceholderProperty;
  size?: Size;
  className?: string;
}) {
  const label = propertyLabel(property);
  const kind = property.property_type?.toLowerCase() ?? "";
  const category = property.category?.toLowerCase() ?? "";
  const motif =
    category === "plot" || /land|plot/.test(kind)
      ? "plot"
      : /house|villa|bungalow|row/.test(kind)
        ? "house"
        : category === "commercial" || /office|shop|commercial|warehouse|showroom/.test(kind)
          ? "commercial"
          : "apartment";
  const small = size === "compact" || size === "thumbnail";
  return (
    <div
      role="img"
      aria-label={
        label + " - Photos coming soon. Architectural illustration, not a property photograph."
      }
      data-motif={motif}
      className={cn(
        "relative isolate flex h-full w-full flex-col justify-end overflow-hidden bg-[#193c32] text-[#fff8ed]",
        size === "detail" ? "p-6 sm:p-8" : small ? "p-1.5 sm:p-2" : "p-4",
        className,
      )}
      style={{ background: "linear-gradient(140deg,#17382f 0%,#244b3f 62%,#15342c 100%)" }}
    >
      <svg
        aria-hidden="true"
        viewBox="0 0 320 160"
        fill="none"
        className={cn(
          "pointer-events-none absolute inset-x-0 top-0 z-[-1] h-[83%] w-full",
          small && "h-[67%]",
        )}
        preserveAspectRatio="xMidYMid meet"
      >
        <g stroke="#e5c38c" strokeWidth="1" opacity=".19">
          <path d="M0 40H320M0 80H320M0 120H320M40 0V160M80 0V160M120 0V160M160 0V160M200 0V160M240 0V160M280 0V160" />
          <circle cx="160" cy="65" r="54" />
          <circle cx="160" cy="65" r="73" />
          <path d="M35 132H285M48 137H272" />
        </g>
        <g stroke="#e5c38c" strokeWidth="1.8" strokeLinejoin="round" strokeLinecap="round">
          {motif === "apartment" && (
            <>
              <path
                d="M99 125V38L142 17 186 38V125M142 17V125M99 38H186M186 55L223 44 248 58V125M223 44V125M186 55H248"
                fill="#c4a069"
                fillOpacity=".09"
              />
              <path d="M113 47V116M128 47V116M157 47V116M172 47V116M200 65V116M235 65V116M99 65H186M99 86H186M99 107H186M186 78H248M186 101H248" />
              <path d="M85 125H262" />
            </>
          )}
          {motif === "house" && (
            <>
              <path
                d="M75 76L145 30 217 76M92 66V125H200V66M145 30V125M163 125V93H185V125M104 86H128V104H104Z"
                fill="#c4a069"
                fillOpacity=".09"
              />
              <path d="M200 77L236 52 260 70V125H200M236 52V125M208 85H252M208 103H252M66 125H270" />
            </>
          )}
          {motif === "commercial" && (
            <>
              <path
                d="M86 125V42H234V125M86 42L160 22 234 42M160 22V125"
                fill="#c4a069"
                fillOpacity=".09"
              />
              <path d="M105 56V114M124 56V114M143 56V114M177 56V114M196 56V114M215 56V114M86 72H234M86 93H234M86 114H234M74 125H246" />
            </>
          )}
          {motif === "plot" && (
            <>
              <path d="M60 73L158 31 261 73 163 122Z" fill="#c4a069" fillOpacity=".12" />
              <path d="M60 73l103 49 98-49M99 56L202 103M129 43L233 89M100 91l99-43M132 107l100-43" />
              <path d="M49 80L163 135 273 80M50 67L160 20 270 67" strokeDasharray="4 5" />
            </>
          )}
        </g>
        <g stroke="#f5e7cc" strokeWidth="1" opacity=".55">
          <path d="M52 26h14m-7-7v14M254 30h14m-7-7v14M52 116h14m-7-7v14" />
        </g>
      </svg>
      {size !== "thumbnail" && (
        <p
          className={cn(
            "relative break-words font-semibold leading-tight text-[#fff8ed]",
            size === "detail"
              ? "text-2xl sm:text-4xl"
              : size === "compact"
                ? "text-[10px] sm:text-xs"
                : "text-base sm:text-lg",
          )}
        >
          {label}
        </p>
      )}
      <p
        className={cn(
          "relative mt-1 font-medium leading-tight text-[#eed8ad]",
          size === "detail"
            ? "text-sm sm:text-base"
            : small
              ? "text-[9px] sm:text-[10px]"
              : "text-xs",
        )}
      >
        Photos coming soon
      </p>
    </div>
  );
}
