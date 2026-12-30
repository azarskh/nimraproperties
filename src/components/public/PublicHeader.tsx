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
import { ArrowRight, Menu, ChevronDown, LogOut } from "lucide-react";
import { useState } from "react";
import { Logo } from "@/components/brand/Logo";
import { WhatsAppIcon } from "@/components/brand/WhatsAppIcon";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { CONTACT, waHref } from "@/lib/constants";

const NAV = [
  { to: "/", label: "Home" },
  { to: "/properties", label: "Properties" },
  { to: "/about", label: "About" },
  { to: "/contact", label: "Contact" },
] as const;

export function PublicHeader() {
  const { name } = useSaved();
  const returnTo = useLocation({ select: (l) => l.href });
  const auth = (
    <>
      <Link to="/buyer/login" search={{ returnTo }}>
        Seeker Sign In
      </Link>
      <Link to="/seller/login">Owner Sign In</Link>
    </>
  );
  const [open, setOpen] = useState(false);
  return (
    <header className="sticky top-0 z-40 border-b bg-card/95 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-7xl items-center gap-2 px-3 sm:gap-4 sm:px-4 md:h-[72px] md:px-6">
        <Sheet open={open} onOpenChange={setOpen}>
          <SheetTrigger asChild>
            <button className="-ml-1 p-1 text-primary xl:hidden" aria-label="Open menu">
              <Menu className="h-6 w-6" />
            </button>
          </SheetTrigger>
          <SheetContent side="left" className="w-72 bg-card">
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

        <Link to="/" className="min-w-0 max-[380px]:[&_img+span]:hidden">
          <Logo className="h-10 md:h-12" />
        </Link>

        <nav className="mx-auto hidden items-center gap-6 xl:flex">
          {NAV.map((n) => (
            <Link
              key={n.to}
              to={n.to}
              className="relative py-6 text-sm text-foreground/80 hover:text-primary"
              activeProps={{
                className:
                  "font-semibold !text-primary after:absolute after:inset-x-0 after:bottom-4 after:h-0.5 after:bg-gold",
              }}
              activeOptions={{ exact: n.to === "/" }}
            >
              {n.label}
            </Link>
          ))}
        </nav>

        <div className="ml-auto flex shrink-0 items-center gap-1.5 sm:gap-3 xl:ml-0">
          {!name && (
            <div className="hidden xl:flex items-center gap-5 border-l pl-5 text-sm font-semibold text-primary">
              {auth}
            </div>
          )}
          <a
            href={waHref(CONTACT.whatsappPhone)}
            target="_blank"
            rel="noreferrer"
            className="flex items-center gap-2 text-sm text-foreground"
            aria-label="Chat on WhatsApp"
          >
            <WhatsAppIcon className="h-6 w-6 text-whatsapp" />
          </a>
          {name ? (
            <>
              <DropdownMenu>
                <DropdownMenuTrigger
                  className="flex items-center gap-2 rounded-full text-sm font-semibold text-primary"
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
                  {[
                    "My Dashboard",
                    "Saved Properties",
                    "My Enquiries",
                    "My Visits",
                    "My Brokerage",
                    "My Profile",
                    "Change Password",
                  ].map((label, i) => (
                    <DropdownMenuItem key={label} asChild>
                      {i === 1 ? (
                        <Link to="/saved">{label}</Link>
                      ) : (
                        <Link
                          to="/buyer/dashboard"
                          search={{
                            section: [
                              "home",
                              "",
                              "enquiries",
                              "visits",
                              "brokerage",
                              "profile",
                              "password",
                            ][i],
                          }}
                        >
                          {label}
                        </Link>
                      )}
                    </DropdownMenuItem>
                  ))}
                  <DropdownMenuItem onSelect={() => void supabase.auth.signOut({ scope: "local" })}>
                    Sign Out
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
              <Button
                size="sm"
                variant="ghost"
                aria-label="Sign Out"
                className="px-1 sm:px-3"
                onClick={() => void supabase.auth.signOut({ scope: "local" })}
              >
                <LogOut className="size-4" />
                <span className="hidden sm:inline">Sign Out</span>
              </Button>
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
        </div>
      </div>
    </header>
  );
}
