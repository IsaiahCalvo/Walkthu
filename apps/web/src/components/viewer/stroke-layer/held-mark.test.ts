import { afterEach, describe, expect, it } from "vitest";
import { armLibraryItem, beginLibraryDrag, getArmedLibraryItem } from "@/vendor/survey-viewer/src/markLibrary/markLibraryPlacement.js";
import { dropHeldMark, getDraggedMark, getHeldMark, heldMarkPlaced, holdImage, libraryMark, type LibraryItem } from "./held-mark";

const item = (data: LibraryItem["payload"]["items"][0]["object"]["data"]): LibraryItem => ({
  payload: { items: [{ object: { src: "data:image/png;base64,AA==", width: 90, height: 30, data } }] },
});

afterEach(dropHeldMark);

describe("the mark in hand", () => {
  it("holds a signature from its card, at its size in points, for one press after another", () => {
    const signature = item({ signature: true });
    armLibraryItem(signature, { keep: true });
    const held = getHeldMark();
    expect(held).toEqual({
      kind: "image",
      image: { src: "data:image/png;base64,AA==", width: 120, height: 40 },
      subject: "Signature",
    });
    // The pointer's ghost redraws only when this changes.
    expect(getHeldMark()).toBe(held);
    heldMarkPlaced();
    expect(getHeldMark()).toBe(held);
  });

  it("lets a picture go once it is down, and a signature on Escape", () => {
    holdImage({ src: "data:image/png;base64,AA==", width: 4, height: 4 });
    expect(getHeldMark()?.kind).toBe("image");
    heldMarkPlaced();
    expect(getHeldMark()).toBeNull();
    armLibraryItem(item({ signature: true }), { keep: true });
    dropHeldMark();
    expect(getArmedLibraryItem()).toBeNull();
    expect(getHeldMark()).toBeNull();
  });

  it("follows a signature dragged off its card", () => {
    const signature = item({ signature: true });
    beginLibraryDrag(signature);
    expect(getDraggedMark()).toBe(libraryMark(signature));
  });

  it("holds a saved item for one press, or for several when it was picked with Shift", () => {
    const saved = {
      id: "item-1",
      library: "personal",
      payload: { version: 1, items: [], pageWidth: 612, pageHeight: 792, extent: { left: 0, top: 0, width: 90, height: 30 } },
    };
    armLibraryItem(saved);
    const held = getHeldMark();
    expect(held).toEqual({ kind: "library", item: saved });
    expect(getHeldMark()).toBe(held);
    heldMarkPlaced();
    expect(getHeldMark()).toBeNull();
    armLibraryItem(saved, { keep: true });
    heldMarkPlaced();
    expect(getHeldMark()).toBe(held);
  });

  it("keeps an audio note's clip with its picture", () => {
    const audio = { src: "data:audio/wav;base64,AA==", durationMs: 2000, name: "memo.wav" };
    expect(libraryMark(item({ audio }))).toMatchObject({ kind: "image", audio });
    expect(libraryMark({ payload: { items: [] } })).toBeNull();
  });
});
