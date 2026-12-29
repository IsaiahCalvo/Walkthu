// @vitest-environment jsdom
import { cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { WalkthroughThumbnail } from "./walkthrough-thumbnail";

afterEach(cleanup);

const plan = (signedUrl: string) =>
  ({ signedUrl, format: "png", originalFilename: "a.png", width: 1200, height: 800 });

it("shows a plain page when the picture won't load, and tries a new address", () => {
  const { container, rerender } = render(
    <WalkthroughThumbnail walkthroughId="walk" variant="row" thumbnail={plan("https://example.test/old.png")} />,
  );
  const box = container.querySelector<HTMLElement>("[data-thumbnail-frame]")!;
  const size = [box.style.width, box.style.height];
  fireEvent.error(container.querySelector("img")!);
  const blank = container.querySelector<HTMLElement>("[data-thumbnail-frame]")!;
  expect(container.querySelector("img")).toBeNull();
  expect(blank.dataset.blank).toBe("true");
  expect([blank.style.width, blank.style.height]).toEqual(size);

  rerender(
    <WalkthroughThumbnail walkthroughId="walk" variant="row" thumbnail={plan("https://example.test/new.png")} />,
  );
  expect(container.querySelector("img")).not.toBeNull();
});

it("puts the drawn floor plan in the big preview when its picture won't load, never an empty box", () => {
  const { container } = render(
    <WalkthroughThumbnail walkthroughId="walk" variant="preview" thumbnail={plan("https://example.test/old.png")} />,
  );
  expect(container.querySelector("svg")).toBeNull();
  fireEvent.error(container.querySelector("img")!);
  expect(container.querySelector("img")).toBeNull();
  expect(container.querySelector("[data-blank] svg")).not.toBeNull();
});
