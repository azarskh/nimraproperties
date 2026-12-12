import { cn } from "@/lib/utils";

export function Logo({ className }: { className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <img
        src="/favicon.png"
        alt=""
        aria-hidden="true"
        className="h-9 w-9 shrink-0 rounded-full object-contain sm:h-10 sm:w-10"
      />
      <span className="flex min-w-0 flex-col leading-tight">
        <span className="whitespace-nowrap text-sm font-semibold tracking-tight text-primary sm:text-lg">
          Nimra Properties
        </span>
        <span className="hidden text-[10px] font-medium tracking-wide text-muted-foreground sm:block">
          Your Dream Home • Our Priority
        </span>
      </span>
    </span>
  );
}

