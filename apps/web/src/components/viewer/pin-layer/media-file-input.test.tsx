// @vitest-environment jsdom
import { createRef } from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { MediaFileInput } from "./media-file-input";

afterEach(cleanup);

it("rejects an oversized selection before any uploads and accepts a smaller retry", async () => {
  const inputRef = createRef<HTMLInputElement>();
  const received: File[][] = [];
  render(<MediaFileInput inputRef={inputRef} onChange={event => {
    received.push(Array.from(event.target.files ?? []));
  }} />);
  const files = Array.from({length: 11}, (_, i) => new File(["x"], i + ".jpg", {type: "image/jpeg"}));
  fireEvent.change(inputRef.current!, {target: {files}});
  expect(received).toHaveLength(0);
  expect((await screen.findByRole("alert")).textContent).toContain("None of the 11 files were added. Choose up to 10");
  fireEvent.change(inputRef.current!, {target: {files: files.slice(1)}});
  expect(received).toEqual([files.slice(1)]);
  await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
});

it("keeps cancellation silent and passes video and photos together", () => {
  const inputRef = createRef<HTMLInputElement>();
  const onChange = vi.fn();
  render(<MediaFileInput inputRef={inputRef} onChange={onChange} />);
  fireEvent.change(inputRef.current!, {target: {files: []}});
  expect(onChange).not.toHaveBeenCalled();
  expect(inputRef.current!.multiple).toBe(true);
  expect(inputRef.current!.accept).toBe("image/*,video/*");
  const files = [new File([], "site.jpg", {type:"image/jpeg"}), new File([], "walk.mp4", {type:"video/mp4"})];
  fireEvent.change(inputRef.current!, {target: {files}});
  expect(onChange).toHaveBeenCalledTimes(1);
});
