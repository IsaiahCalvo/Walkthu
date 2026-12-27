// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { useScrollEdgeFade } from "./use-scroll-edge-fade";

afterEach(cleanup);

function Row({ strip }: { strip: boolean }) {
  const { ref, style } = useScrollEdgeFade();
  return <div data-testid="row" data-faded={style ? "yes" : "no"} ref={ref}><div>{strip ? <span data-testid="strip" /> : null}</div></div>;
}

it("drops the fade when the tool strip past the row's end is taken away", async () => {
  // The strip lies past the end while it slides out; its going resizes nothing.
  Object.defineProperty(HTMLElement.prototype, "scrollWidth", {
    configurable: true,
    get(this: HTMLElement) { return this.querySelector('[data-testid="strip"]') ? 400 : 200; },
  });
  Object.defineProperty(HTMLElement.prototype, "clientWidth", { configurable: true, get: () => 200 });
  try {
    const { rerender } = render(<Row strip />);
    const row = screen.getByTestId("row");
    await waitFor(() => expect(row.dataset.faded).toBe("yes"));
    rerender(<Row strip={false} />);
    await waitFor(() => expect(row.dataset.faded).toBe("no"));
  } finally {
    Reflect.deleteProperty(HTMLElement.prototype, "scrollWidth");
    Reflect.deleteProperty(HTMLElement.prototype, "clientWidth");
  }
});
