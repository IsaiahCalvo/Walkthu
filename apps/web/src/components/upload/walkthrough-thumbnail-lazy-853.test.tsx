// @vitest-environment jsdom
import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { WalkthroughThumbnail } from "./walkthrough-thumbnail";

// #853: Home's 50 cards each fetched their floor picture at once and at high
// priority. A card's picture now waits until the card is near the screen.
describe("#853 Home card pictures load lazily", () => {
  it("asks the browser to load a floor picture lazily, at normal priority", () => {
    const { container } = render(
      <WalkthroughThumbnail
        walkthroughId="walk-853"
        thumbnail={{ signedUrl: "https://example.test/floor.png", format: "png", width: 1200, height: 800 } as never}
      />,
    );
    const img = container.querySelector("img");
    expect(img?.getAttribute("loading")).toBe("lazy");
    expect(img?.getAttribute("fetchpriority")).toBeNull();
  });
});
