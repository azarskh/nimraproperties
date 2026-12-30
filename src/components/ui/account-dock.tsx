import type { ReactNode } from "react";
import { Ellipsis } from "lucide-react";
import { Sheet, SheetClose, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "./sheet";

export const dockLinkClass =
  "flex min-h-12 min-w-0 flex-col items-center justify-center gap-1 rounded-lg px-1 text-center text-xs font-medium text-muted-foreground aria-[current=page]:bg-accent aria-[current=page]:text-primary";

export function AccountDock({
  label,
  children,
  more,
}: {
  label: string;
  children: ReactNode;
  more: ReactNode[];
}) {
  return (
    <nav
      aria-label={label}
      className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-4 gap-1 border-t bg-card/95 px-2 pt-1 pb-[max(env(safe-area-inset-bottom),0.25rem)] shadow-card backdrop-blur-sm md:hidden"
    >
      {children}
      <Sheet>
        <SheetTrigger className={dockLinkClass}>
          <Ellipsis className="size-5" aria-hidden="true" /> More
        </SheetTrigger>
        <SheetContent
          side="bottom"
          className="max-h-[80dvh] overflow-y-auto pb-[max(env(safe-area-inset-bottom),1rem)]"
        >
          <SheetHeader>
            <SheetTitle>{label}</SheetTitle>
          </SheetHeader>
          <div className="grid gap-1 pt-3">
            {more.map((item, index) => (
              <SheetClose key={index} asChild>
                {item}
              </SheetClose>
            ))}
          </div>
        </SheetContent>
      </Sheet>
    </nav>
  );
}
