import { useEffect, useRef } from "react";
import { visualPreview } from "@/lib/visual-preview";
import { supabase } from "@/integrations/supabase/client";

export type SharedFormKind =
  "seeker_intake" | "owner_review" | "service_tracking" | "visit_feedback";

// The database independently checks the current private capability. This is
// not a WhatsApp read receipt, and cannot change a form's business status.
export function recordSharedFormOpen(kind: SharedFormKind, id: string, token?: string | null) {
  if (!token || !/^[0-9a-f]{64}$/.test(token)) return;
  const call = supabase.rpc.bind(supabase) as unknown as (
    name: string,
    args: {
      kind: SharedFormKind;
      form_id: string;
      token: string;
    },
  ) => PromiseLike<{ error: unknown }>;
  void Promise.resolve(call("record_shared_form_open", { kind, form_id: id, token })).catch(
    () => {},
  );
}

export type BlankFormKind = "blank_seeker" | "blank_owner" | "blank_service";

export function useBlankFormTracking(kind: BlankFormKind) {
  const invitation = useRef<{ id: string; token: string } | null>(null);
  useEffect(() => {
    if (visualPreview) return;
    const match = /^#share=([a-f0-9-]{36})\.([a-f0-9]{64})$/.exec(window.location.hash);
    if (!match || !match[1] || !match[2]) return;
    invitation.current = { id: match[1], token: match[2] };
    const call = supabase.rpc.bind(supabase) as unknown as (
      name: string,
      args: { kind: BlankFormKind; form_id: string; token: string },
    ) => PromiseLike<{ error: unknown }>;
    void Promise.resolve(
      call("record_blank_form_open", { kind, form_id: match[1], token: match[2] }),
    ).catch(() => {});
  }, [kind]);
  return async function bindSuccessfulSubmission(receiptId: string, receiptSecret?: string | null) {
    const issued = invitation.current;
    if (!issued || visualPreview) return false;
    const call = supabase.rpc.bind(supabase) as unknown as (
      name: string,
      args: {
        form_id: string;
        invite_token: string;
        receipt_id: string;
        receipt_secret: string | null;
      },
    ) => PromiseLike<{ data: unknown; error: unknown }>;
    // Tracking must never turn a saved customer submission into a failed one.
    // Keep the private capability only in memory, and never add it to logs.
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      return await Promise.race([
        Promise.resolve(
          call("bind_blank_form_submission", {
            form_id: issued.id,
            invite_token: issued.token,
            receipt_id: receiptId,
            receipt_secret: receiptSecret ?? null,
          }),
        )
          .then((result) => !result.error && result.data === true)
          .catch(() => false),
        new Promise<boolean>((resolve) => {
          timer = setTimeout(() => resolve(false), 3000);
        }),
      ]);
    } catch {
      return false;
    } finally {
      if (timer !== undefined) clearTimeout(timer);
    }
  };
}
