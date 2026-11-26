// @vitest-environment jsdom

import { act } from "react";
import { hydrateRoot, type Root } from "react-dom/client";
import { renderToString } from "react-dom/server";
import {
  cleanup,
  fireEvent,
  render,
  waitFor,
} from "@testing-library/react";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { WalkthroughThumbnail } from "./walkthrough-thumbnail";

const pdfMocks = vi.hoisted(() => ({
  destroy: vi.fn(),
  getDocument: vi.fn(),
}));

vi.mock("react-pdf", () => ({
  pdfjs: {
    GlobalWorkerOptions: { workerSrc: "" },
    getDocument: pdfMocks.getDocument,
  },
}));

const reactActEnvironment = globalThis as typeof globalThis & {
  IS_REACT_ACT_ENVIRONMENT?: boolean;
};

function renderWithoutWindow(ui: React.ReactNode) {
  const windowDescriptor = Object.getOwnPropertyDescriptor(globalThis, "window");
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: undefined,
  });

  try {
    return renderToString(ui);
  } finally {
    if (windowDescriptor) {
      Object.defineProperty(globalThis, "window", windowDescriptor);
    }
  }
}

describe("WalkthroughThumbnail PDF hydration", () => {
  let root: Root | null = null;

  beforeAll(() => {
    reactActEnvironment.IS_REACT_ACT_ENVIRONMENT = true;
  });

  afterAll(() => {
    delete reactActEnvironment.IS_REACT_ACT_ENVIRONMENT;
  });

  beforeEach(() => {
    pdfMocks.destroy.mockReset();
    pdfMocks.getDocument.mockReset();
    pdfMocks.getDocument.mockReturnValue({
      destroy: pdfMocks.destroy,
      promise: Promise.resolve({
        getPage: vi.fn(async () => ({
          getViewport: ({ scale }: { scale: number }) => ({
            width: 180 * scale,
            height: 120 * scale,
          }),
          render: () => ({ promise: Promise.resolve() }),
        })),
      }),
    });
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(
      {} as CanvasRenderingContext2D,
    );
    vi.spyOn(HTMLCanvasElement.prototype, "toDataURL").mockReturnValue(
      "data:image/jpeg;base64,dGh1bWI=",
    );
  });

  afterEach(async () => {
    if (root) {
      await act(async () => root?.unmount());
      root = null;
    }
    cleanup();
    vi.restoreAllMocks();
    document.body.replaceChildren();
    window.localStorage.clear();
  });

  it("reveals a cached PDF preview after matching hydration without shifting its frame", async () => {
    const signedUrl = "https://example.test/floor-plan.pdf?token=hydration";
    const cacheKey = `walkthrough:pdf-thumb:v2:${signedUrl}`;
    const cachedDataUrl = "data:image/jpeg;base64,Y2FjaGVkLXByZXZpZXc=";
    const cachedAspect = "16 / 9";
    const stableAspect = "4 / 3";
    const thumbnail = {
      format: "pdf",
      signedUrl,
      originalFilename: "floor-plan.pdf",
      width: null,
      height: null,
    };
    const ui = (
      <WalkthroughThumbnail
        walkthroughId="walkthrough-hydration"
        thumbnail={thumbnail}
      />
    );

    window.localStorage.setItem(
      cacheKey,
      JSON.stringify({ dataUrl: cachedDataUrl, aspect: cachedAspect }),
    );

    const serverHtml = renderWithoutWindow(ui);
    const firstClientHtml = renderToString(ui);
    const container = document.createElement("div");
    container.innerHTML = serverHtml;
    document.body.append(container);

    const serverFrame = container.firstElementChild as HTMLElement;
    const recoverableErrors: unknown[] = [];

    expect(serverFrame.style.aspectRatio).toBe(stableAspect);
    expect(serverFrame.querySelector("img")).toBeNull();

    await act(async () => {
      root = hydrateRoot(container, ui, {
        onRecoverableError: (error) => recoverableErrors.push(error),
      });
    });

    const image = container.querySelector("img");
    expect(image?.getAttribute("src")).toBe(cachedDataUrl);
    expect.soft(serverHtml).toBe(firstClientHtml);
    expect.soft(recoverableErrors).toEqual([]);
    expect.soft(container.firstElementChild).toBe(serverFrame);
    expect.soft((container.firstElementChild as HTMLElement).style.aspectRatio).toBe(
      stableAspect,
    );
  });

  it("waits for pointer intent before requesting an uncached PDF preview", async () => {
    const { container } = render(
      <WalkthroughThumbnail
        walkthroughId="walkthrough-cold-home"
        thumbnail={{
          format: "pdf",
          signedUrl: "https://example.test/cold-home.pdf?token=uncached",
          originalFilename: "cold-home.pdf",
          width: null,
          height: null,
        }}
      />,
    );

    await act(async () => Promise.resolve());
    expect(pdfMocks.getDocument).not.toHaveBeenCalled();

    fireEvent.pointerEnter(container.firstElementChild!);

    await waitFor(() => expect(pdfMocks.getDocument).toHaveBeenCalledOnce());
    expect(container.querySelector("img")?.getAttribute("src")).toBe(
      "data:image/jpeg;base64,dGh1bWI=",
    );

    fireEvent.pointerDown(container.firstElementChild!);
    await waitFor(() => expect(pdfMocks.destroy).toHaveBeenCalledOnce());
  });

  it("cancels pending thumbnail work when pointer intent becomes an open click", async () => {
    vi.useFakeTimers();
    try {
      const { container } = render(
        <WalkthroughThumbnail
          walkthroughId="walkthrough-open-click"
          thumbnail={{
            format: "pdf",
            signedUrl: "https://example.test/open-click.pdf?token=uncached",
            originalFilename: "open-click.pdf",
            width: null,
            height: null,
          }}
        />,
      );

      fireEvent.pointerEnter(container.firstElementChild!);
      fireEvent.pointerDown(container.firstElementChild!);
      await act(async () => vi.advanceTimersByTimeAsync(1_000));

      expect(pdfMocks.getDocument).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it("rotates a server thumbnail when page 1 is turned 90 degrees", () => {
    const { container } = render(
      <WalkthroughThumbnail
        walkthroughId="walkthrough-rotated"
        thumbnail={{
          format: "jpeg",
          signedUrl: "/api/floor-assets/a1/preview",
          originalFilename: "first-page.jpg",
          width: 1100,
          height: 850,
          rotation: 90,
        }}
      />,
    );

    const img = container.querySelector("img")!;
    expect(img.getAttribute("data-thumbnail-rotation")).toBe("90");
    expect(img.style.transform).toContain("rotate(90deg)");
    expect(img.parentElement?.style.aspectRatio).toBe("850 / 1100");
  });
});
