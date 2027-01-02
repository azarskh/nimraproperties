import { act, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PublicLayout } from "./PublicLayout";
vi.mock("./PublicHeader", () => ({ PublicHeader: () => <header>Header</header> }));
vi.mock("./PublicFooter", () => ({ PublicFooter: () => <footer>Footer</footer> }));
vi.mock("@/lib/visual-preview", () => ({ visualPreview: false }));
afterEach(() => vi.unstubAllGlobals());
describe("public page reveal", () => {
  it("observes asynchronously mounted content and reveals once without initially hiding it", async () => {
    let callback: IntersectionObserverCallback | undefined;
    const observe = vi.fn();
    const unobserve = vi.fn();
    const disconnect = vi.fn();
    const mock = vi.fn(function (cb: IntersectionObserverCallback) {
      callback = cb;
      return { observe, unobserve, disconnect };
    });
    vi.stubGlobal("IntersectionObserver", mock);
    vi.stubGlobal(
      "matchMedia",
      vi.fn(() => ({ matches: false })),
    );
    const { rerender } = render(
      <PublicLayout>
        <section className="home-section-reveal">First</section>
      </PublicLayout>,
    );
    const first = screen.getByText("First");
    expect(first).toBeVisible();
    expect(first).not.toHaveAttribute("data-public-revealed");
    expect(observe).toHaveBeenCalledWith(first);
    act(() =>
      callback?.(
        [
          {
            isIntersecting: true,
            target: first,
            boundingClientRect: first.getBoundingClientRect(),
            intersectionRatio: 1,
            intersectionRect: first.getBoundingClientRect(),
            rootBounds: null,
            time: 0,
          },
        ],
        {} as IntersectionObserver,
      ),
    );
    expect(first).toHaveAttribute("data-public-revealed", "true");
    expect(unobserve).toHaveBeenCalledWith(first);
    rerender(
      <PublicLayout>
        <section className="home-section-reveal">First</section>
        <article data-public-reveal="card">New result</article>
      </PublicLayout>,
    );
    await waitFor(() => expect(observe).toHaveBeenCalledWith(screen.getByText("New result")));
    expect(screen.getByText("New result")).toBeVisible();
  });
  it("does not create an observer for a user who prefers reduced motion", () => {
    const observer = vi.fn();
    vi.stubGlobal("IntersectionObserver", observer);
    vi.stubGlobal(
      "matchMedia",
      vi.fn(() => ({ matches: true })),
    );
    render(
      <PublicLayout>
        <section data-public-reveal="section">Readable content</section>
      </PublicLayout>,
    );
    expect(screen.getByText("Readable content")).toBeVisible();
    expect(observer).not.toHaveBeenCalled();
  });
});
