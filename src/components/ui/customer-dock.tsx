import { CustomerPortalSwitch } from "@/components/auth/CustomerPortalSwitch";
import { Link, useLocation } from "@tanstack/react-router";
import { Building2, CalendarDays, Heart, LayoutDashboard } from "lucide-react";
import { AccountDock, dockLinkClass } from "./account-dock";

const moreLink = "flex min-h-11 items-center rounded-lg px-3 font-medium hover:bg-accent";
const active = { "aria-current": "page" } as const;

export function OwnerDock() {
  return (
    <AccountDock
      label="Owner navigation"
      more={[
        <CustomerPortalSwitch target="buyer" />,
        <Link to="/seller/photoshoots" className={moreLink}>
          My Photoshoots
        </Link>,
        <Link to="/seller/assistance" className={moreLink}>
          Property Services
        </Link>,
        <Link to="/seller/availability" className={moreLink}>
          My Availability
        </Link>,
        <Link to="/seller/profile" className={moreLink}>
          My Profile
        </Link>,
        <Link to="/seller/change-password" className={moreLink}>
          Change Password
        </Link>,
      ]}
    >
      <Link to="/seller/dashboard" className={dockLinkClass} activeProps={active}>
        <LayoutDashboard className="size-5" aria-hidden="true" />
        Dashboard
      </Link>
      <Link to="/seller/my-properties" className={dockLinkClass} activeProps={active}>
        <Building2 className="size-5" aria-hidden="true" />
        Properties
      </Link>
      <Link to="/seller/visits" className={dockLinkClass} activeProps={active}>
        <CalendarDays className="size-5" aria-hidden="true" />
        Visits
      </Link>
    </AccountDock>
  );
}

export function SeekerDock({ section }: { section?: string | undefined }) {
  const isDashboard = useLocation({
    select: (location) => location.pathname === "/buyer/dashboard",
  });
  return (
    <AccountDock
      label="Seeker navigation"
      more={[
        <CustomerPortalSwitch target="seller" />,
        <Link to="/buyer/dashboard" search={{ section: "brokerage" }} className={moreLink}>
          Brokerage History
        </Link>,
        <Link to="/buyer/dashboard" search={{ section: "profile" }} className={moreLink}>
          My Profile
        </Link>,
        <Link to="/buyer/dashboard" search={{ section: "password" }} className={moreLink}>
          Change Password
        </Link>,
      ]}
    >
      <Link
        to="/buyer/dashboard"
        className={dockLinkClass}
        aria-current={isDashboard && !section ? "page" : false}
      >
        <LayoutDashboard className="size-5" aria-hidden="true" />
        Dashboard
      </Link>
      <Link to="/saved" className={dockLinkClass} activeProps={active}>
        <Heart className="size-5" aria-hidden="true" />
        Saved
      </Link>
      <Link
        to="/buyer/dashboard"
        search={{ section: "visits" }}
        className={dockLinkClass}
        aria-current={isDashboard && section === "visits" ? "page" : false}
      >
        <CalendarDays className="size-5" aria-hidden="true" />
        Visits
      </Link>
    </AccountDock>
  );
}
