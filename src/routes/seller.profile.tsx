import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { SellerAccountShell } from "@/components/seller/SellerAccountShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { phoneField } from "@/lib/seller-auth";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";

export const Route = createFileRoute("/seller/profile")({ component: SellerProfile });
function SellerProfile() {
  const [profile, setProfile] = useState<Tables<"seller_profiles"> | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    void (async () => {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) return;
      const result = await supabase
        .from("seller_profiles")
        .select("*")
        .eq("user_id", user.id)
        .maybeSingle();
      if (active) {
        if (result.error || !result.data) setFailed(true);
        else setProfile(result.data);
      }
    })();
    return () => {
      active = false;
    };
  }, []);
  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!profile || busy) return;
    const form = new FormData(event.currentTarget);
    const name = String(form.get("full_name") ?? "").trim();
    const phone = phoneField.safeParse(String(form.get("phone") ?? ""));
    if (name.length < 2 || !phone.success)
      return void toast.error(
        phone.success
          ? "Enter your full name."
          : (phone.error.issues[0]?.message ?? "Enter a valid phone number."),
      );
    setBusy(true);
    const result = await supabase
      .from("seller_profiles")
      .update({
        full_name: name,
        phone: phone.data,
        alternate_phone: String(form.get("alternate_phone") ?? "").trim() || null,
        address: String(form.get("address") ?? "").trim() || null,
      })
      .eq("user_id", profile.user_id)
      .select()
      .single();
    setBusy(false);
    if (result.error) toast.error("Unable to save profile.");
    else {
      setProfile(result.data);
      toast.success("Profile updated.");
    }
  }
  return (
    <SellerAccountShell>
      <h1 className="text-3xl font-semibold text-primary">My Profile</h1>
      <p className="mt-2 text-muted-foreground">
        Keep your contact information current for property reviews and appointments.
      </p>
      {profile ? (
        <form
          className="mt-6 grid max-w-2xl gap-4 rounded-xl border bg-card p-5 sm:grid-cols-2"
          onSubmit={(event) => void save(event)}
        >
          <div className="sm:col-span-2">
            <label htmlFor="seller-email" className="text-sm font-medium">
              Email (not independently verified)
            </label>
            <Input id="seller-email" value={profile.email} disabled className="mt-1" />
          </div>
          <div>
            <label htmlFor="seller-name" className="text-sm font-medium">
              Full name
            </label>
            <Input
              id="seller-name"
              name="full_name"
              defaultValue={profile.full_name}
              required
              className="mt-1"
            />
          </div>
          <div>
            <label htmlFor="seller-phone" className="text-sm font-medium">
              Phone (unverified)
            </label>
            <Input
              id="seller-phone"
              name="phone"
              defaultValue={profile.phone}
              required
              className="mt-1"
            />
          </div>
          <div>
            <label htmlFor="seller-alt" className="text-sm font-medium">
              Alternate phone
            </label>
            <Input
              id="seller-alt"
              name="alternate_phone"
              defaultValue={profile.alternate_phone ?? ""}
              className="mt-1"
            />
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="seller-address" className="text-sm font-medium">
              Address
            </label>
            <Textarea
              id="seller-address"
              name="address"
              defaultValue={profile.address ?? ""}
              className="mt-1"
            />
          </div>
          <Button disabled={busy} className="sm:col-span-2">
            {busy ? "Saving…" : "Save Changes"}
          </Button>
        </form>
      ) : (
        <p className="mt-6" role={failed ? "alert" : undefined}>
          {failed ? "Could not load your profile. Please refresh the page." : "Loading profile…"}
        </p>
      )}
    </SellerAccountShell>
  );
}
