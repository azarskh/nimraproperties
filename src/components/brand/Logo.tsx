import { cn } from "@/lib/utils";

export function Logo({ className, inverse = false }: { className?: string; inverse?: boolean }) {
  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <img
        src="/favicon.png"
        alt=""
        aria-hidden="true"
        className="h-9 w-9 shrink-0 rounded-full object-contain sm:h-10 sm:w-10"
      />
      <span className="flex min-w-0 flex-col leading-tight">
        <span
          className={cn(
            "whitespace-nowrap text-sm font-semibold tracking-tight sm:text-lg",
            inverse ? "text-white" : "text-primary",
          )}
        >
          Nimra Properties
        </span>
        <span
          className={cn(
            "hidden text-[10px] font-medium tracking-wide sm:block",
            inverse ? "text-white/90" : "text-muted-foreground",
          )}
        >
          Your Dream Home • Our Priority
        </span>
      </span>
    </span>
  );
}
