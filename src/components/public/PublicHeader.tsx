import { CustomerPortalSwitch,useCustomerPortalAccess } from "@/components/auth/CustomerPortalSwitch";
import { hasPortal } from "@/lib/customer-access";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { SearchBar } from "./SearchBar";
import { usePwaInstall, shareNimraApp, showInstallHelp, PwaCustomerMenuItems } from "./PwaInstallProvider";
import { useSaved } from "@/components/public/saved-context";
import { supabase } from "@/integrations/supabase/client";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  DropdownMenuLabel,
} from "@/components/ui/dropdown-menu";
import { Link, useLocation } from "@tanstack/react-router";
import { ArrowRight, Menu, ChevronDown, Search, Download, Share2 } from "lucide-react";
import { useEffect, useState } from "react";
import { Logo } from "@/components/brand/Logo";
import { WhatsAppIcon } from "@/components/brand/WhatsAppIcon";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { CONTACT, waHref } from "@/lib/constants";
import { CustomerNotifications } from "@/components/CustomerNotifications";

const NAV = [
  { to: "/", label: "Home" },
  { to: "/properties", label: "Properties" },
  { to: "/about", label: "About" },
  { to: "/contact", label: "Contact" },
] as const;

export function PublicHeader() {
  const { name: seekerName } = useSaved();
  const portal=useCustomerPortalAccess();
  const { ready: installReady, installed, requestInstall } = usePwaInstall();
  const returnTo = useLocation({ select: (l) => l.href });
  const auth = (
    <>
      <Link to="/buyer/login" search={{ returnTo }}>
        Seeker Sign In
      </Link>
      <Link to="/seller/login">Owner Sign In</Link>
    </>
  );
  const pathname = useLocation({ select: (l) => l.pathname });
  const ownerMode=!!portal?.access.dual_enabled && hasPortal(portal.access,"seller") && !/^\/(buyer|seeker)(?:\/|$)/.test(pathname) && (portal.last==="seller"||!hasPortal(portal.access,"buyer"));
  const name=ownerMode?"Owner account":seekerName;
  const [heroVisible, setHeroVisible] = useState(pathname === "/");
  const [searchOpen, setSearchOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const update = () => setScrolled(window.scrollY > 32);
    update();
    window.addEventListener("scroll", update, { passive: true });
    return () => window.removeEventListener("scroll", update);
  }, [pathname]);
  useEffect(() => {
    const hero = pathname === "/" && document.getElementById("home-hero");
    if (!hero || typeof IntersectionObserver === "undefined") {
      setHeroVisible(pathname === "/");
      return;
    }
    const observer = new IntersectionObserver(
      ([entry]) => setHeroVisible(!!entry?.isIntersecting),
      {
        rootMargin: "-72px 0px 0px 0px",
      },
    );
    observer.observe(hero);
    return () => observer.disconnect();
  }, [pathname]);
  const glass = pathname === "/" && heroVisible && !scrolled;
  const navText = glass
    ? "text-white hover:text-white/85 focus-visible:ring-white"
    : "text-foreground hover:text-primary";
  const activeNavText = glass
    ? "text-white underline underline-offset-8 decoration-white/75"
    : "text-primary underline underline-offset-8 decoration-gold";
  const showSearch = pathname !== "/" || !heroVisible || searchOpen;
  const searchControl = (
    <Dialog open={searchOpen} onOpenChange={setSearchOpen}>
      <DialogTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          aria-label="Search properties"
          className={!showSearch ? "invisible" : ""}
        >
          <Search className="size-5" aria-hidden="true" />
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90dvh] w-[calc(100%-1.5rem)] overflow-y-auto rounded-xl">
        <DialogHeader>
          <DialogTitle>Search properties</DialogTitle>
          <DialogDescription>Choose a location and narrow down your search.</DialogDescription>
        </DialogHeader>
        <SearchBar onSearch={() => setSearchOpen(false)} />
      </DialogContent>
    </Dialog>
  );
  const [open, setOpen] = useState(false);
  return (
    <header
      className={
        "sticky top-0 z-40 motion-safe:transition-colors motion-safe:duration-300 " +
        (glass ? "bg-transparent px-3 pt-1 sm:px-6" : "border-b bg-white")
      }
    >
      <div
        className={
          "mx-auto flex h-16 max-w-[88rem] items-center gap-2 px-3 sm:gap-4 sm:px-4 md:h-[72px] md:px-6 " +
          (glass
            ? "hero-frosted-surface rounded-full border border-white/35 text-white shadow-sm"
            : "")
        }
      >
        <Link to="/" className="min-w-0 max-[380px]:[&_img+span]:hidden">
          <Logo className="h-10 md:h-12" inverse={glass} />
        </Link>
        <div className="ml-auto flex items-center gap-1 md:mx-auto md:gap-3">
          <nav className="hidden items-center gap-4 lg:flex xl:gap-7" aria-label="Main navigation">
            <Link
              to="/properties"
              className={"text-sm font-medium " + navText}
              activeProps={{
                className: activeNavText,
              }}
            >
              Explore Properties
            </Link>
            <Link
              to="/property-help"
              search={{ properties: "" }}
              className={"whitespace-nowrap text-sm font-medium " + navText}
              activeProps={{
                className: activeNavText,
              }}
            >
              Find for me
            </Link>
            <Link
              to="/services"
              className={"text-sm font-medium " + navText}
              activeProps={{
                className: activeNavText,
              }}
            >
              Services
            </Link>
          </nav>
          {searchControl}
        </div>

        <div className="flex shrink-0 items-center gap-1.5 sm:gap-3 md:ml-0">
          <a
            href={waHref(CONTACT.whatsappPhone)}
            target="_blank"
            rel="noreferrer"
            className="flex items-center gap-2 text-sm text-foreground"
            aria-label="Chat on WhatsApp"
          >
            <WhatsAppIcon className={"h-6 w-6 " + (glass ? "text-white" : "text-whatsapp")} />
          </a>
          {name ? (
            <>
              <CustomerNotifications role={ownerMode?"seller":"buyer"} />
              <DropdownMenu>
                <DropdownMenuTrigger
                  className={
                    "flex items-center gap-2 rounded-full text-sm font-semibold " +
                    (glass ? "text-white" : "text-primary")
                  }
                  aria-label={"Profile for " + name}
                >
                  <span className="grid size-9 place-items-center rounded-full bg-primary text-primary-foreground">
                    {name
                      .trim()
                      .split(/\s+/)
                      .slice(0, 2)
                      .map((x) => x[0])
                      .join("")
                      .toUpperCase()}
                  </span>
                  <span className="hidden sm:block max-w-36 truncate">{name}</span>
                  <ChevronDown className="hidden sm:block size-4" />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-56">
                  <DropdownMenuLabel className="truncate">{name}</DropdownMenuLabel>
                  {ownerMode ? <>
                    <DropdownMenuItem asChild><Link to="/seller/dashboard">My Owner dashboard</Link></DropdownMenuItem>
                    <DropdownMenuItem asChild><Link to="/seller/my-properties">My properties</Link></DropdownMenuItem>
                    <DropdownMenuItem asChild><Link to="/seller/profile">My profile</Link></DropdownMenuItem>
                    <CustomerPortalSwitch target="buyer" menu />
                  </> : <>
                    <DropdownMenuItem asChild><Link to="/buyer/dashboard">My Dashboard</Link></DropdownMenuItem>
                    <DropdownMenuItem asChild><Link to="/saved">My Shortlist</Link></DropdownMenuItem>
                    {([["My Visits","visits"],["My Brokerage","brokerage"],["My Profile","profile"],["Change Password","password"]] as const).map(([label,section])=>(
                      <DropdownMenuItem key={section} asChild><Link to="/buyer/dashboard" search={{section}}>{label}</Link></DropdownMenuItem>
                    ))}
                    <CustomerPortalSwitch target="seller" menu />
                  </>}
                  <PwaCustomerMenuItems />
                  <DropdownMenuItem onSelect={() => void supabase.auth.signOut({ scope: "local" })}>
                    Sign Out
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </>
          ) : (
            <>
              <Button asChild size="sm" className="hidden sm:inline-flex">
                <Link to="/list-property">
                  List Your Property <ArrowRight className="h-4 w-4" />
                </Link>
              </Button>
              <Button asChild size="sm" className="sm:hidden">
                <Link to="/list-property" aria-label="List Your Property">
                  List
                </Link>
              </Button>
            </>
          )}
          <Sheet open={open} onOpenChange={setOpen}>
            <SheetTrigger asChild>
              <button
                type="button"
                className={
                  "grid size-10 place-items-center rounded-md " +
                  (glass ? "text-white hover:bg-white/20" : "text-primary hover:bg-secondary")
                }
                aria-label="Open menu"
              >
                <Menu className="h-6 w-6" />
              </button>
            </SheetTrigger>
            <SheetContent side="right" className="w-72 bg-card">
              <SheetTitle className="sr-only">Menu</SheetTitle>
              <Logo className="mb-6 h-12" />
              <nav className="flex flex-col gap-1">
                {NAV.map((n) => (
                  <Link
                    key={n.to}
                    to={n.to}
                    onClick={() => setOpen(false)}
                    className="rounded-md px-3 py-2.5 text-sm font-medium text-foreground hover:bg-secondary"
                    activeProps={{ className: "bg-secondary text-primary" }}
                    activeOptions={{ exact: n.to === "/" }}
                  >
                    {n.label}
                  </Link>
                ))}
                <Link
                  to="/property-help"
                  search={{ properties: "" }}
                  onClick={() => setOpen(false)}
                  className="rounded-md px-3 py-2.5 text-sm font-medium hover:bg-secondary"
                  activeProps={{ className: "bg-secondary text-primary" }}
                >
                  Find for me
                </Link>
                <Link
                  to="/services"
                  onClick={() => setOpen(false)}
                  className="rounded-md px-3 py-2.5 text-sm font-medium hover:bg-secondary"
                >
                  Services
                </Link>
                <Link
                  to="/saved"
                  onClick={() => setOpen(false)}
                  className="rounded-md px-3 py-2.5 text-sm font-medium hover:bg-secondary"
                >
                  My Shortlist
                </Link>
                {installReady && !installed && (
                  <button type="button" className="flex min-h-11 items-center gap-2 rounded-md px-3 py-2.5 text-sm font-medium text-left hover:bg-secondary"
                    onClick={() => { void requestInstall().then((shown) => { if (!shown) showInstallHelp(); }); setOpen(false); }}>
                    <Download className="size-4" aria-hidden="true" /> Install Nimra Properties
                  </button>
                )}
                <button type="button" className="flex min-h-11 items-center gap-2 rounded-md px-3 py-2.5 text-sm font-medium text-left hover:bg-secondary"
                  onClick={() => { void shareNimraApp(); setOpen(false); }}>
                  <Share2 className="size-4" aria-hidden="true" /> Share application
                </button>
              </nav>
              {!name && (
                <div
                  className="mt-4 flex flex-col gap-4 border-t px-3 pt-4 text-sm font-medium"
                  onClick={() => setOpen(false)}
                >
                  {auth}
                </div>
              )}
            </SheetContent>
          </Sheet>
        </div>
      </div>
    </header>
  );
}
