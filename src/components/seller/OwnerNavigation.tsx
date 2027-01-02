import { Link, useLocation } from "@tanstack/react-router";

const sections = [
  { to: "/seller/dashboard", title: "Dashboard" },
  { to: "/seller/my-properties", title: "My Properties" },
  { to: "/seller/visits", title: "Visits" },
  { to: "/seller/assistance", title: "Services" },
] as const;

export function OwnerNavigation() {
  const pathname = useLocation({ select: (location) => location.pathname });
  const active =
    pathname.startsWith("/seller/property/") || pathname === "/seller/availability"
      ? "/seller/my-properties"
      : pathname.startsWith("/seller/photoshoots") || pathname.startsWith("/seller/assistance/")
        ? "/seller/assistance"
        : pathname;
  return (
    <nav
      aria-label="Owner workspace"
      className="order-last flex w-full flex-wrap gap-x-1 gap-y-1 border-t pt-2 md:order-none md:w-auto md:border-0 md:pt-0"
    >
      {sections.map(({ to, title }) => (
        <Link
          key={to}
          to={to}
          aria-current={active === to ? "page" : undefined}
          className="inline-flex min-h-10 items-center rounded-lg px-2.5 text-sm font-semibold text-muted-foreground hover:bg-secondary focus-visible:outline-2 focus-visible:outline-primary aria-[current=page]:bg-secondary aria-[current=page]:text-primary"
        >
          {title}
        </Link>
      ))}
    </nav>
  );
}
