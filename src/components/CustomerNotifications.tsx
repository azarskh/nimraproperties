import { useCustomerPortalAccess } from "@/components/auth/CustomerPortalSwitch";
import { hasPortal,type PortalRole } from "@/lib/customer-access";
import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Bell } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";

const pageSize = 8;
const time = new Intl.DateTimeFormat("en-IN", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Asia/Kolkata",
});

function recordPath(item: Tables<"customer_notifications">) {
  const id = encodeURIComponent(item.entity_id);
  switch (item.entity_type) {
    case "listing":
      return "/owner/property/" + id;
    case "enquiry":
      return "/seeker/dashboard?section=enquiries&enquiry=" + id;
    case "seeker_visit":
      return "/seeker/dashboard?section=visits&appointment=" + id;
    case "owner_visit":
      return "/owner/visits?appointment=" + id;
    case "photoshoot":
      return "/owner/photoshoots?appointment=" + id;
    case "concierge_deal":
      return "/deal-agreement/" + id;
    case "concierge_requirement":
      return "/request-status/" + id;
    case "concierge_service":
      return "/service-status/" + id;
    case "service":
      return "/owner/assistance?appointment=" + id;
    default:
      return null;
  }
}

export function CustomerNotifications({role}:{role?:PortalRole}={}) {
  const portal=useCustomerPortalAccess();
  const scoped=!!role&&!!portal?.access.dual_enabled&&hasPortal(portal.access,role);
  const serverRole=role==="seller"?"owner":"seeker";
  const [recipient, setRecipient] = useState<string | undefined>();
  const [open, setOpen] = useState(false);
  const [page, setPage] = useState(0);
  const [saving, setSaving] = useState(false);
  const currentRecipient = useRef<string | undefined>(undefined);
  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      const id = session?.user.id;
      if (event === "TOKEN_REFRESHED" || currentRecipient.current === id) return;
      currentRecipient.current = id;
      setRecipient(id);
      setPage(0);
      if (!session) setOpen(false);
    });
    return () => data.subscription.unsubscribe();
  }, []);
  useEffect(()=>{setPage(0);setOpen(false);},[role]);
  const updates = useQuery({
    enabled: !!recipient,
    queryKey: ["customer-notifications", recipient, page,scoped?role:"all"],
    refetchInterval: 30_000,
    queryFn: async () => {
      const directQuery=()=>supabase.from("customer_notifications").select("*",{count:"exact"}).eq("recipient_id",recipient!);
      const roleQuery=supabase.rpc.bind(supabase) as unknown as (name:string,args:Record<string,unknown>,options:{count:"exact";head?:boolean})=>ReturnType<typeof directQuery>;
      const recentQuery=scoped?roleQuery("customer_notifications_for_role",{p_role:serverRole},{count:"exact"}):directQuery();
      const countQuery=scoped?roleQuery("customer_notifications_for_role",{p_role:serverRole},{count:"exact",head:true}):supabase.from("customer_notifications").select("id",{count:"exact",head:true}).eq("recipient_id",recipient!);
      const [recent,count]=await Promise.all([recentQuery.order("created_at",{ascending:false}).order("id").range(page*pageSize,(page+1)*pageSize-1),countQuery.is("read_at",null)]);
      if (recent.error || count.error) throw recent.error ?? count.error;
      return { items: recent.data, total: recent.count ?? 0, unread: count.count ?? 0 };
    },
  });
  const unread = updates.data?.unread ?? 0;
  const pages = Math.ceil((updates.data?.total ?? 0) / pageSize);

  async function mark(read: boolean, id?: string) {
    if (!recipient || saving) return false;
    setSaving(true);
    try {
      const roleMark=supabase.rpc.bind(supabase) as unknown as (name:string,args:Record<string,unknown>)=>PromiseLike<{error:unknown}>;
      const update=supabase.from("customer_notifications").update({read_at:read?new Date().toISOString():null}).eq("recipient_id",recipient);
      const {error}=scoped
        ? await roleMark("mark_customer_notifications_for_role",{p_role:serverRole,notification:id??null,p_read:read})
        : await (id?update.eq("id",id):update.is("read_at",null));
      if (error) throw error;
      await updates.refetch();
      return true;
    } catch {
      toast.error("Could not update the notification. Please try again.");
      return false;
    } finally {
      setSaving(false);
    }
  }

  if (!recipient) return null;
  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) void updates.refetch();
      }}
    >
      <PopoverTrigger asChild>
        <Button
          type="button"
          size="icon"
          variant="ghost"
          className="relative shrink-0"
          aria-label={unread ? `Notifications, ${unread} unread` : "Notifications"}
        >
          <Bell className="size-5" aria-hidden="true" />
          {unread > 0 && (
            <span
              className="absolute right-0 top-0 rounded-full bg-gold-soft px-1 text-xs font-semibold text-primary"
              aria-hidden="true"
            >
              {unread > 99 ? "99+" : unread}
            </span>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" aria-label="Notifications" className="w-[min(90vw,24rem)] p-0">
        <div className="flex flex-wrap items-center justify-between gap-1 border-b p-3">
          <h2 className="font-semibold text-primary">Notifications</h2>
          {unread > 0 && (
            <Button variant="ghost" size="sm" disabled={saving} onClick={() => void mark(true)}>
              Mark all as read
            </Button>
          )}
        </div>
        {updates.isPending && (
          <p role="status" className="p-4 text-sm text-muted-foreground">
            Loading notifications…
          </p>
        )}
        {updates.isError && (
          <p role="alert" className="p-4 text-sm">
            Notifications could not be loaded.
          </p>
        )}
        {updates.data && (
          <ul className="max-h-[min(60dvh,28rem)] divide-y overflow-y-auto">
            {!updates.data.items.length && (
              <li className="p-4 text-sm text-muted-foreground">No notifications yet.</li>
            )}
            {updates.data.items.map((item) => {
              const href = recordPath(item);
              return (
                <li key={item.id} className={item.read_at ? "p-3" : "bg-gold-soft/35 p-3"}>
                  {href ? (
                    <a
                      href={href}
                      className="text-sm font-medium text-primary hover:underline"
                      onClick={async (event) => {
                        if (
                          event.metaKey ||
                          event.ctrlKey ||
                          event.shiftKey ||
                          event.altKey ||
                          item.read_at
                        )
                          return;
                        event.preventDefault();
                        if (await mark(true, item.id)) window.location.assign(href);
                      }}
                    >
                      {item.title}
                    </a>
                  ) : (
                    <p className="text-sm font-medium">{item.title}</p>
                  )}
                  <div className="flex flex-wrap items-center justify-between gap-1">
                    <time dateTime={item.created_at} className="text-xs text-muted-foreground">
                      {time.format(new Date(item.created_at))} IST
                    </time>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      disabled={saving}
                      onClick={() => void mark(!item.read_at, item.id)}
                    >
                      {item.read_at ? "Mark unread" : "Mark read"}
                    </Button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
        {(pages > 1 || page > 0) && (
          <div className="flex justify-between border-t px-3 py-2">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={page === 0}
              onClick={() => setPage(page - 1)}
            >
              Newer
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={page + 1 >= pages}
              onClick={() => setPage(page + 1)}
            >
              Older
            </Button>
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
}
