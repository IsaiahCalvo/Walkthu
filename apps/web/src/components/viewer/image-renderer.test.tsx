// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { ImageRenderer } from "./image-renderer";
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});
it("shows an image that finished loading before hydration attached its listener", async () => {
  vi.spyOn(HTMLImageElement.prototype, "complete", "get").mockReturnValue(true);
  vi.spyOn(HTMLImageElement.prototype, "naturalWidth", "get").mockReturnValue(
    960,
  );
  vi.spyOn(HTMLImageElement.prototype, "naturalHeight", "get").mockReturnValue(
    640,
  );
  const onSize = vi.fn();
  render(
    <ImageRenderer
      signedUrl="cached.png"
      format="png"
      alt="Floor plan"
      onSize={onSize}
    />,
  );
  await waitFor(() => expect(screen.queryByTestId("image-shimmer")).toBeNull());
  expect(onSize).toHaveBeenCalledWith({ width: 960, height: 640 });
  expect(screen.getByRole("img").className).not.toContain("opacity-0");
});
it("keeps the loading placeholder until a new image actually loads", () => {
  vi.spyOn(HTMLImageElement.prototype, "complete", "get").mockReturnValue(
    false,
  );
  vi.spyOn(HTMLImageElement.prototype, "naturalWidth", "get").mockReturnValue(
    480,
  );
  vi.spyOn(HTMLImageElement.prototype, "naturalHeight", "get").mockReturnValue(
    240,
  );
  render(<ImageRenderer signedUrl="new.png" format="png" alt="Floor plan" />);
  expect(screen.getByTestId("image-shimmer")).toBeTruthy();
  fireEvent.load(screen.getByRole("img"));
  expect(screen.queryByTestId("image-shimmer")).toBeNull();
});
