// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { openingPicture } from "./opening-picture";
import { WalkthroughLoading } from "./walkthrough-loading";

afterEach(() => {
  cleanup();
  sessionStorage.clear();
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
});
