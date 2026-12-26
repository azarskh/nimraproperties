import { act } from "react";
import { createRoot } from "react-dom/client";
import { it, expect, vi, afterEach } from "vitest";
import { PasswordInput } from "./PasswordInput";
import { canonicalPage, productionOrigin } from "@/lib/production-url";
import { authMessage, phoneField, sellerAccess } from "@/lib/seller-auth";
import { supabase } from "@/integrations/supabase/client";
vi.mock("@/integrations/supabase/client", () => ({ supabase: { auth: { signUp: vi.fn() } } }));
afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

it("keeps password fields independent and never submits on reveal", () => {
  const submit = vi.fn();
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const host = document.body.appendChild(document.createElement("div"));
  const root = createRoot(host);
  act(() =>
    root.render(
      <form onSubmit={submit}>
        <PasswordInput label="new password" id="new" />
        <PasswordInput label="password confirmation" id="confirm" />
      </form>,
    ),
  );
  const field = document.getElementById("new") as HTMLInputElement;
  const toggle = host.querySelector("button")!;
  const sample = crypto.randomUUID();
  field.value = sample;
  expect(field.type).toBe("password");
  toggle.focus();
  expect(toggle).toHaveFocus();
  act(() => toggle.click());
  expect(field.type).toBe("text");
  expect(document.getElementById("confirm")).toHaveAttribute("type", "password");
  expect(toggle.getAttribute("aria-label")).toBe("Hide new password");
  act(() => toggle.click());
  expect(field.type).toBe("password");
  expect(field.value === sample).toBe(true);
  expect(submit).not.toHaveBeenCalled();
  act(() => root.unmount());
  host.remove();
});
it("only redirects project production aliases and preserves the request path", () => {
  const alias = new Request(
    "https://nimraproperties-git-main-nimra-fb17.vercel.app/properties?purpose=lease",
  );
  expect(canonicalPage(alias, "production")?.headers.get("Location")).toBe(
    productionOrigin + "/properties?purpose=lease",
  );
  for (const env of ["preview", "development", undefined])
    expect(canonicalPage(alias, env)).toBeUndefined();
  expect(canonicalPage(new Request(productionOrigin), "production")).toBeUndefined();
  expect(canonicalPage(new Request(alias, { method: "POST" }), "production")).toBeUndefined();
});
it("validates seller contacts and translates auth errors", () => {
  expect(phoneField.safeParse("+91 90000 10001").success).toBe(true);
  for (const input of ["1234", "---------", "5555555555", "+91 1234"])
    expect(phoneField.safeParse(input).success).toBe(false);
  for (const code of [
    "invalid_credentials",
    "email_exists",
    "PGRST301",
    "user_already_exists",
    "weak_password",
  ])
    expect(authMessage({ code, message: "internal" })).not.toContain("internal");
});
it("avoids sending signup email when confirmation is enabled", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => Response.json({ mailer_autoconfirm: false })),
  );
  await expect(
    sellerAccess("signup", "seller@example.org", crypto.randomUUID(), "Seller Test", "9000010001"),
  ).rejects.toThrow("temporarily unavailable");
  expect(supabase.auth.signUp).not.toHaveBeenCalled();
});
it("sends only profile data as metadata and returns the authenticated seller", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => Response.json({ mailer_autoconfirm: true })),
  );
  vi.mocked(supabase.auth.signUp).mockResolvedValue({
    data: { user: { id: "seller" }, session: {} },
    error: null,
  } as unknown as Awaited<ReturnType<typeof supabase.auth.signUp>>);
  expect(
    await sellerAccess(
      "signup",
      " Seller@example.org ",
      crypto.randomUUID(),
      " Seller Test ",
      "9000010001",
    ),
  ).toBe("seller");
  const arg = vi.mocked(supabase.auth.signUp).mock.calls[0]?.[0];
  expect(arg?.options?.data).toEqual({ full_name: "Seller Test", phone: "9000010001" });
});
