import { visualPreview, visualPreviewNotice } from "@/lib/visual-preview";
import type { ReactNode } from "react";
import { PublicHeader } from "./PublicHeader";
import { PublicFooter } from "./PublicFooter";

export function PublicLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col">
      <PublicHeader />
      {visualPreview && (
        <p className="relative z-20 bg-secondary px-4 py-1.5 text-center text-xs text-foreground">
          {visualPreviewNotice}
        </p>
      )}
      <main className="flex-1">{children}</main>
      <PublicFooter />
    </div>
  );
}

export function EmptyState({
  title,
  text,
  children,
}: {
  title: string;
  text?: string;
  children?: ReactNode;
}) {
  return (
    <div className="rounded-xl border border-dashed bg-card px-6 py-14 text-center">
      <h3 className="text-base font-semibold text-primary">{title}</h3>
      {text && <p className="mx-auto mt-1 max-w-md text-sm text-muted-foreground">{text}</p>}
      {children && <div className="mt-4">{children}</div>}
    </div>
  );
}
