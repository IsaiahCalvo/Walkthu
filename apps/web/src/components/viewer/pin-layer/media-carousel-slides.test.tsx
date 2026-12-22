// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { PendingMediaSlide } from "./media-carousel-slides";
import type { PendingMediaUpload } from "./pin-state";

afterEach(cleanup);

it("shows a pending photo status until uploaded and announces offline queueing", () => {
  const entry: PendingMediaUpload = {
    localId: "photo-1", fileName: "door.jpg", kind: "photo", status: "uploading",
  };
  const { rerender } = render(<PendingMediaSlide entry={entry} thumbClass="" />);
  expect(screen.getByRole("status").textContent).toContain("Uploading photo");
  rerender(<PendingMediaSlide entry={{ ...entry, status: "uploaded" }} thumbClass="" />);
  expect(screen.queryByRole("status")).toBeNull();
  rerender(<PendingMediaSlide entry={{ ...entry, status: "waiting" }} thumbClass="" />);
  expect(screen.getByText("Waiting to upload")).toBeTruthy();
});

it("says why an upload failed, whole, outside the small tile", () => {
  const reason = "Couldn\u2019t save the file. Try again.";
  render(
    <PendingMediaSlide
      entry={{ localId: "photo-1", fileName: "door.jpg", kind: "photo", status: "error", error: reason }}
      thumbClass="tile"
    />,
  );
  const message = screen.getByRole("alert");
  expect(message.textContent).toBe(reason);
  expect(message.className).not.toMatch(/line-clamp|break-all/);
  expect(message.closest(".tile")).toBeNull();
});
