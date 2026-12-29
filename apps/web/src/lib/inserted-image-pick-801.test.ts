// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { INSERT_IMAGE_EVENT, pickImageToInsert } from "./inserted-image";

// #801: after Add an image, Stamp stayed armed, so the click meant for the
// picture also dropped a stamp. The toolbar now switches to Select once a
// file is chosen; this pins the hook it uses.
function choose(files: File[]) {
  const input = document.body.querySelector<HTMLInputElement>('input[type="file"]');
  expect(input).not.toBeNull();
  Object.defineProperty(input!, "files", { value: files });
  input!.dispatchEvent(new Event("change"));
}

describe("pickImageToInsert", () => {
  afterEach(() => {
    document.body.innerHTML = "";
  });

  it("calls onPicked before the picture is placed", () => {
    const order: string[] = [];
    const onInsert = () => order.push("insert");
    window.addEventListener(INSERT_IMAGE_EVENT, onInsert);
    pickImageToInsert("walk-1", () => order.push("picked"));
    choose([new File(["x"], "a.png", { type: "image/png" })]);
    window.removeEventListener(INSERT_IMAGE_EVENT, onInsert);
    expect(order).toEqual(["picked", "insert"]);
  });

  it("leaves the tool alone when the picker is cancelled", () => {
    const onPicked = vi.fn();
    const onInsert = vi.fn();
    window.addEventListener(INSERT_IMAGE_EVENT, onInsert);
    pickImageToInsert("walk-1", onPicked);
    choose([]);
    window.removeEventListener(INSERT_IMAGE_EVENT, onInsert);
    expect(onPicked).not.toHaveBeenCalled();
    expect(onInsert).not.toHaveBeenCalled();
  });

  it("still works with no onPicked", () => {
    const onInsert = vi.fn();
    window.addEventListener(INSERT_IMAGE_EVENT, onInsert);
    pickImageToInsert("walk-1");
    choose([new File(["x"], "a.png", { type: "image/png" })]);
    window.removeEventListener(INSERT_IMAGE_EVENT, onInsert);
    expect(onInsert).toHaveBeenCalledTimes(1);
  });

  it("offers an iPhone's HEIC in the picker, as Survey does", () => {
    pickImageToInsert("walk-1");
    expect(document.body.querySelector<HTMLInputElement>('input[type="file"]')!.accept).toMatch(/image\/heic.*\.heic/);
  });
});
