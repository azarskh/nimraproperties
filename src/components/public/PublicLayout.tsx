import { visualPreview, visualPreviewNotice } from "@/lib/visual-preview";
import { useEffect, useRef, type ReactNode } from "react";
import { PublicHeader } from "./PublicHeader";
import { PublicFooter } from "./PublicFooter";

const revealSelector = ".home-section-reveal, [data-public-reveal]";

export function PublicLayout({ children }: { children: ReactNode }) {
  const content = useRef<HTMLElement>(null);
  useEffect(() => {
    const root = content.current;
    if (
      !root ||
      typeof IntersectionObserver === "undefined" ||
      typeof MutationObserver === "undefined" ||
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
    )
      return;
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          entry.target.setAttribute("data-public-revealed", "true");
          observer.unobserve(entry.target);
        }
      },
      { threshold: 0.08, rootMargin: "0px 0px -24px 0px" },
    );
    const observe = (element: Element) => {
      if (element.matches(revealSelector) && !element.hasAttribute("data-public-revealed"))
        observer.observe(element);
      element.querySelectorAll(revealSelector).forEach((item) => {
        if (!item.hasAttribute("data-public-revealed")) observer.observe(item);
      });
    };
    observe(root);
    // Query-driven card lists mount after the initial page render. Never hide content before JS loads.
    const changes = new MutationObserver((records) => {
      for (const record of records) {
        record.addedNodes.forEach((node) => {
          if (node instanceof Element) observe(node);
        });
      }
    });
    changes.observe(root, { childList: true, subtree: true });
    return () => {
      changes.disconnect();
      observer.disconnect();
    };
  }, []);
  return (
    <div className="flex min-h-screen flex-col">
      <PublicHeader />
      {visualPreview && (
        <p className="relative z-20 bg-secondary px-4 py-1.5 text-center text-xs text-foreground">
          {visualPreviewNotice}
        </p>
      )}
      <main ref={content} className="flex-1">
        {children}
      </main>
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
