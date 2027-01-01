import { cn } from "@/lib/utils";

export function isRepresentativePhoto(path: string | null | undefined): boolean {
  return Boolean(path?.startsWith("representative/"));
}

/** Keep this disclosure on every surface that renders a representative image. */
export function RepresentativePhotoLabel({
  path,
  small = false,
  className,
}: {
  path: string | null | undefined;
  small?: boolean;
  className?: string;
}) {
  if (!isRepresentativePhoto(path)) return null;
  return (
    <span
      className={cn(
        "pointer-events-none absolute bottom-2 left-2 z-10 max-w-[calc(100%-1rem)] rounded-md bg-[#17382f] px-2 py-1 text-xs font-semibold leading-tight text-white",
        small && "bottom-1 left-1 max-w-[calc(100%-0.5rem)] px-1 py-0.5 text-[10px]",
        className,
      )}
    >
      Representative image
      <span className="sr-only"> (not an actual photograph of this property)</span>
    </span>
  );
}
