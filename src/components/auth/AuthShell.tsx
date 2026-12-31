import type { ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { visualPreview, visualPreviewNotice } from "@/lib/visual-preview";
import { Logo } from "@/components/brand/Logo";

export function AuthShell({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children: ReactNode;
}) {
  return (
    <main className="flex min-h-screen items-center justify-center bg-background px-4 py-10">
      <div className="w-full max-w-md">
        <Link to="/" className="mx-auto mb-8 flex w-fit">
          <Logo />
        </Link>
        <section className="rounded-2xl border bg-card p-6 shadow-card sm:p-8">
          <h1 className="text-2xl font-semibold text-primary">{title}</h1>
          <p className="mt-2 text-sm text-muted-foreground">{description}</p>
          {visualPreview ? (
            <p role="status" className="mt-4 rounded-lg border bg-secondary p-4 text-sm">
              {visualPreviewNotice}
            </p>
          ) : (
            children
          )}
        </section>
        <p className="mt-5 text-center text-xs text-muted-foreground">Nimra Properties · Pune</p>
      </div>
    </main>
  );
}
