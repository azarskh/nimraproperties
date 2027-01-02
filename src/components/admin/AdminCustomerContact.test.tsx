import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { AdminCustomerContact } from "./AdminCustomerContact";
import { CONTACT } from "@/lib/constants";

describe("Admin customer contact", () => {
  it("shows the actual named customer and one direct phone dialer link", () => {
    render(
      <AdminCustomerContact
        name="Example Owner"
        phone="9000000001"
        email="owner@example.invalid"
      />,
    );
    expect(screen.getByText("Example Owner")).toBeVisible();
    expect(screen.getByText("owner@example.invalid")).toBeVisible();
    expect(screen.getByRole("link", { name: "Call Example Owner" })).toHaveAttribute(
      "href",
      "tel:+919000000001",
    );
    expect(screen.getAllByRole("link")).toHaveLength(1);
  });
  it("does not create a call link for a missing, ambiguous or business number", () => {
    const { rerender } = render(
      <AdminCustomerContact name="Example Seeker" phone={CONTACT.whatsappPhone} />,
    );
    expect(screen.queryByRole("link")).toBeNull();
    expect(screen.getByText("No valid mobile to call")).toBeVisible();
    rerender(<AdminCustomerContact name="Example Seeker" phone="9000000001,9000000002" />);
    expect(screen.queryByRole("link")).toBeNull();
    rerender(<AdminCustomerContact name="Example Seeker" phone={null} />);
    expect(screen.queryByRole("link")).toBeNull();
  });
});
