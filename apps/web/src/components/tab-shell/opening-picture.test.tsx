// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PhoneWalkFrameProvider } from "@/components/viewer/phone-walk-frame";
import * as phoneLayout from "@/lib/phone-layout";
import { openingPicture, pageShapes, phonePageBox } from "./opening-picture";
import { WalkthroughLoading } from "./walkthrough-loading";

afterEach(() => {
  cleanup();
  sessionStorage.clear();
  vi.restoreAllMocks();
});

const saved = (view: object) =>
  sessionStorage.setItem("walkthrough.engineSession.v1:w", JSON.stringify(view));
const walk = (pageOrder: object[]) =>
  ({
    pageOrder,
    floors: ["f1", "f2"].map((id) => ({ id, active_asset_id: `${id}-pdf`, floor_assets: [{ id: `${id}-pdf` }] })),
  }) as unknown as Parameters<typeof openingPicture>[1];

describe("the picture a walk opens with", () => {
  it("stands where the page will when the walk opens on it, whole", () => {
    expect(openingPicture("w")).toBe("fit");
    expect(openingPicture("w", walk([{ floorId: "f1", pageIndex: 0 }]))).toBe("fit");
    saved({ activePageKey: "f2:0", zoomPct: 40, zoomMode: "fit-page" });
    expect(openingPicture("w", walk([]))).toBe("fit");
  });

  it("waits for the page at a zoom of your own", () => {
    saved({ activePageKey: "f1:0", zoomPct: 140, zoomMode: "custom" });
    expect(openingPicture("w")).toBe("drawn");
  });

  it("stays away when the walk opens on another page, or on this one turned", () => {
    expect(openingPicture("w", walk([{ floorId: "f1", pageIndex: 0, hidden: true }, { floorId: "f1", pageIndex: 1 }]))).toBe("no");
    expect(openingPicture("w", walk([{ floorId: "f1", pageIndex: 0, rotation: 90 }]))).toBe("no");
    expect(openingPicture("w", walk([{ floorId: "f2", pageIndex: 0 }, { floorId: "f1", pageIndex: 0 }]))).toBe("no");
    saved({ activePageKey: "f1:4", zoomPct: 40, zoomMode: "fit-page" });
    expect(openingPicture("w")).toBe("no");
  });

  it("shows once its shape is known, then stands on the page itself, but never on one of another shape", () => {
    const box = { left: 60, top: 40, width: 400, height: 300 };
    const view = render(<WalkthroughLoading previewUrl="blob:a" />);
    const picture = screen.getByTestId("pdf-first-page-preview") as HTMLImageElement;
    expect(picture.style.visibility).toBe("hidden");
    Object.defineProperties(picture, { naturalWidth: { value: 1280 }, naturalHeight: { value: 960 } });
    fireEvent.load(picture);
    expect(picture.style.visibility).toBe("");
    view.rerender(<WalkthroughLoading previewUrl="blob:a" pageBox={box} />);
    expect([picture.style.left, picture.style.top, picture.style.width, picture.style.height]).toEqual(["60px", "40px", "400px", "300px"]);
    expect(picture.style.visibility).toBe("");
    view.rerender(<WalkthroughLoading previewUrl="blob:a" pageBox={{ ...box, width: 225 }} />);
    expect(picture.style.visibility).toBe("hidden");
  });

  it("stands at the top of a phone when the pages run past the screen, in the middle when they fit", () => {
    // Measured on the page engine at 393x852 and 852x393 (KAL-1018).
    const letter = { width: 989, height: 1280 };
    const tall = letter.height / letter.width;
    const upright = { width: 393, height: 679 };
    expect(round(phonePageBox(upright, letter, [tall, tall, tall, tall]))).toEqual([50, 51, 329, 426]);
    const one = phonePageBox(upright, { width: 1280, height: 1280 }, [1]);
    expect(round(one)).toEqual([50, 175, 329, 329]);
    const sideways = phonePageBox({ width: 852, height: 220 }, letter, [tall]);
    expect(round(sideways)).toEqual([378, 47, 132, 171]);
  });

  it("knows the pages' shapes from their saved pictures, in the walk's own order", () => {
    const floor = {
      id: "f1",
      active_asset_id: "pdf",
      floor_assets: [
        { id: "pdf", original_filename: "Set.pdf", preview: { width: 1000, height: 500 } },
        { id: "two", original_filename: "page-2.jpg", source_asset_id: "pdf", width: 800, height: 1200 },
        { id: "old", original_filename: "page-3.jpg", source_asset_id: "gone", width: 10, height: 1200 },
      ],
    };
    const shapes = (pageOrder?: object[]) => pageShapes({ floors: [floor], pageOrder } as unknown as Parameters<typeof pageShapes>[0]);
    expect(shapes()).toEqual([0.5, 1.5]);
    expect(shapes([
      { floorId: "f1", pageIndex: 1, rotation: 90 },
      { floorId: "f1", pageIndex: 0, hidden: true },
      { floorId: "f1", pageIndex: 2 },
      { floorId: "f1", pageIndex: 1_000_001, sourcePageIndex: 7, blank: true, widthPt: 200, heightPt: 100 },
    ])).toEqual([1 / 1.5, 0.5, 0.5]);
  });

  it("waits on a phone until the pages are known", () => {
    vi.spyOn(phoneLayout, "usePhoneLayout").mockReturnValue(true);
    const frame = { onBack: () => {}, onRename: () => {}, user: null };
    const view = render(<PhoneWalkFrameProvider value={frame}><WalkthroughLoading previewUrl="blob:a" shapes={null} /></PhoneWalkFrameProvider>);
    const picture = screen.getByTestId("pdf-first-page-preview") as HTMLImageElement;
    Object.defineProperties(picture, { naturalWidth: { value: 1280 }, naturalHeight: { value: 960 } });
    Object.defineProperties(picture.parentElement!, { clientWidth: { value: 393 }, clientHeight: { value: 679 } });
    fireEvent.load(picture);
    expect(picture.style.visibility).toBe("hidden");
    view.rerender(<PhoneWalkFrameProvider value={frame}><WalkthroughLoading previewUrl="blob:a" shapes={[0.75, 0.75, 0.75]} /></PhoneWalkFrameProvider>);
    expect(picture.style.visibility).toBe("");
    expect(picture.style.left).toBe("50px");
  });
});

const round = (box: { left: number; top: number; width: number; height: number }) =>
  [box.left, box.top, box.width, box.height].map(Math.round);
