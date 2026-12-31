import { useEffect, useState } from "react";
import { z } from "zod";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";

const configSchema = z.object({
  upi_id: z.string().nullable(),
  upi_mobile: z.string().nullable(),
  payee_name: z.string().nullable(),
  qr_object: z.string().nullable(),
  instructions: z.string().nullable(),
  terms_version: z.string().nullable(),
  terms: z.string().nullable(),
  origin_label: z.string().nullable(),
  origin_maps_url: z.string().nullable(),
});

export function VisitCheckoutSettings({ embedded = false }: { embedded?: boolean }) {
  const [open, setOpen] = useState(embedded);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const [config, setConfig] = useState<z.infer<typeof configSchema> | null>(null);

  useEffect(() => {
    if (!open) return;
    let active = true;
    setConfig(null);
    setError(false);
    void supabase.rpc("visit_checkout_config").then(({ data, error }) => {
      if (!active) return;
      const parsed = configSchema.safeParse(data);
      setError(Boolean(error) || !parsed.success);
      if (parsed.success) setConfig(parsed.data);
    });
    return () => {
      active = false;
    };
  }, [open]);

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!config || busy) return;
    const form = new FormData(event.currentTarget);
    const fields = Object.fromEntries(
      Object.keys(config).map((field) => [field, String(form.get(field) ?? "")]),
    );
    const file = form.get("qr");
    fields["upi_mobile_verified"] = String(form.get("upi_mobile_verified") ?? "");
    setBusy(true);
    try {
      fields["qr_object"] = form.get("remove_qr") === "on" ? "" : (config.qr_object ?? "");
      if (file instanceof File && file.size) {
        const extension = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp" }[
          file.type
        ];
        if (!extension || file.size > 2 * 1024 * 1024) {
          toast.error("Choose a PNG, JPEG or WebP QR image up to 2 MB.");
          return;
        }
        const object = `${crypto.randomUUID()}.${extension}`;
        const result = await supabase.storage.from("visit-payment-qr").upload(object, file);
        if (result.error) {
          toast.error("Could not upload the QR image.");
          return;
        }
        fields["qr_object"] = object;
      }
      const result = await supabase.rpc("save_visit_checkout_config", { config: fields });
      if (result.error) {
        toast.error(
          [
            "Change the agreement version when the wording changes",
            "Verify the UPI-linked mobile number before saving",
          ].includes(result.error.message)
            ? result.error.message
            : "Could not save. Check the UPI details, Maps link and agreement fields.",
        );
        return;
      }
      if (!embedded) setOpen(false);
      toast.success("Business payment settings saved");
    } finally {
      setBusy(false);
    }
  }

  const content = (
    <>
      {error && <p role="alert">Could not load checkout settings.</p>}
      {!error && !config && <p role="status">Loading checkout settings…</p>}
      {config && (
        <form onSubmit={(event) => void save(event)} className="space-y-3">
          <label className="block space-y-1">
            <span>Public Dhanori landmark</span>
            <p className="text-sm text-muted-foreground">
              Changing the origin invalidates verified distances. Accepted quotes stay locked.
            </p>
            <Input name="origin_label" defaultValue={config.origin_label ?? ""} />
          </label>
          <label className="block space-y-1">
            <span>Google Maps link</span>
            <Input type="url" name="origin_maps_url" defaultValue={config.origin_maps_url ?? ""} />
          </label>
          <label className="block space-y-1">
            <span>Business UPI ID</span>
            <Input name="upi_id" defaultValue={config.upi_id ?? ""} />
          </label>
          <label className="block space-y-1">
            <span>UPI-linked business mobile number (optional)</span>
            <Input
              name="upi_mobile"
              type="tel"
              inputMode="numeric"
              pattern="[6-9][0-9]{9}"
              maxLength={10}
              defaultValue={config.upi_mobile ?? ""}
            />
          </label>
          <label className="flex items-start gap-2">
            <input name="upi_mobile_verified" type="checkbox" className="mt-1" />
            <span>I checked that this number is linked to the business UPI account.</span>
          </label>
          <label className="block space-y-1">
            <span>UPI display name</span>
            <Input name="payee_name" maxLength={120} defaultValue={config.payee_name ?? ""} />
          </label>
          <label className="block space-y-1">
            <span>{config.qr_object ? "Replace UPI QR image" : "UPI QR image"}</span>
            <Input type="file" name="qr" accept="image/png,image/jpeg,image/webp" />
          </label>
          {config.qr_object && (
            <label className="flex gap-2">
              <input name="remove_qr" type="checkbox" /> Remove QR from future payments
            </label>
          )}
          <label className="block space-y-1">
            <span>Payment instructions</span>
            <Textarea
              name="instructions"
              maxLength={2000}
              defaultValue={config.instructions ?? ""}
            />
          </label>
          <label className="block space-y-1">
            <span>Agreement version</span>
            <Input name="terms_version" maxLength={100} defaultValue={config.terms_version ?? ""} />
          </label>
          <label className="block space-y-1">
            <span>Approved Seeker agreement</span>
            <Textarea name="terms" maxLength={20000} rows={5} defaultValue={config.terms ?? ""} />
          </label>
          <Button disabled={busy}>{busy ? "Saving…" : "Save checkout settings"}</Button>
        </form>
      )}
    </>
  );
  if (embedded) return content;
  return (
    <Dialog open={open} onOpenChange={(value) => !busy && setOpen(value)}>
      <DialogTrigger asChild>
        <Button size="sm" variant="outline">
          Business payment settings
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Origin, payments and terms</DialogTitle>
          <DialogDescription>
            Manage the service landmark and business payment details for paid services and existing
            paid bookings. New guided visits are free.
          </DialogDescription>
        </DialogHeader>
        {content}
      </DialogContent>
    </Dialog>
  );
}
