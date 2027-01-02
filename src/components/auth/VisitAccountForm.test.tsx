import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { VisitAccountForm } from "./VisitAccountForm";
const mocks = vi.hoisted(() => ({ access: vi.fn(), message: vi.fn((error: Error) => error.message) }));
vi.mock("@/lib/seller-auth", async () => {
  const { z } = await import("zod");
  return {
    sellerAccess: mocks.access, authMessage: mocks.message,
    sellerFields: z.object({ full_name:z.string().min(2), phone:z.string().min(10), email:z.string().email(), password:z.string().min(8) }),
  };
});
vi.mock("@/components/ui/button", () => ({ Button: (props: React.ComponentProps<"button">) => <button {...props} /> }));
vi.mock("@/components/ui/input", () => ({ Input: (props: React.ComponentProps<"input">) => <input {...props} /> }));
vi.mock("@/components/auth/PasswordInput", () => ({ PasswordInput: ({label, ...props}: React.ComponentProps<"input"> & {label:string}) => <input aria-label={label} type="password" {...props} /> }));
afterEach(() => { cleanup(); vi.clearAllMocks(); });
function details() {
  fireEvent.change(screen.getByLabelText("Full name"), { target: {value:"New Seeker"} });
  fireEvent.change(screen.getByLabelText("Mobile number"), { target:{value:"9876543210"} });
  fireEvent.change(screen.getByLabelText("Email"), { target:{value:"seeker@example.invalid"} });
}
describe("Account-first visit intake", () => {
  it("requires email then explicit password creation before proceeding", async () => {
    mocks.access.mockResolvedValue("account");
    const onAuthenticated = vi.fn();
    render(<VisitAccountForm onAuthenticated={onAuthenticated} />);
    expect((screen.getByLabelText("Email") as HTMLInputElement).required).toBe(true);
    details();
    fireEvent.click(screen.getByRole("button",{name:"Schedule a visit"}));
    expect(mocks.access).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText("Create password"),{target:{value:"secret-test"}});
    fireEvent.click(screen.getByRole("button",{name:"Create account and continue"}));
    await waitFor(()=>expect(onAuthenticated).toHaveBeenCalledOnce());
    expect(mocks.access).toHaveBeenCalledWith("signup","seeker@example.invalid","secret-test","New Seeker","9876543210","buyer");
  });
  it("uses sign-in rather than a second signup when existing email is reported", async () => {
    mocks.access.mockRejectedValueOnce(new Error("An account already uses this email. Sign in instead.")).mockResolvedValueOnce("existing");
    const done = vi.fn();
    render(<VisitAccountForm onAuthenticated={done} />);
    details();
    fireEvent.click(screen.getByRole("button",{name:"Schedule a visit"}));
    fireEvent.change(screen.getByLabelText("Create password"),{target:{value:"secret-test"}});
    fireEvent.click(screen.getByRole("button",{name:"Create account and continue"}));
    const signIn=await screen.findByRole("button",{name:"Sign in and continue"});
    expect(done).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText("Password"),{target:{value:"existing-password"}});
    fireEvent.click(signIn);
    await waitFor(()=>expect(done).toHaveBeenCalledOnce());
    expect(mocks.access).toHaveBeenNthCalledWith(2,"signin","seeker@example.invalid","existing-password","New Seeker","9876543210","buyer");
  });
});
