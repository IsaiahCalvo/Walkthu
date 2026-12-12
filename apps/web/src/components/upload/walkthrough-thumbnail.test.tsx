// @vitest-environment jsdom

import { act } from "react";
import { hydrateRoot, type Root } from "react-dom/client";
import { renderToString } from "react-dom/server";
import {
  cleanup,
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
import {
  resetWalkthroughThumbnailCacheForTests,
  WalkthroughThumbnail,
} from "./walkthrough-thumbnail";
import {
  PDF_THUMBNAIL_TIMEOUT_MS,
  setPdfThumbnailTimeoutMsForTests,
} from "./pdf-thumbnail-renderer";
import { setDeviceCacheOwnerResolverForTests } from "@/lib/device-cache/device-cache-owner";

/** Forget the pictures this tab drew, but keep the shapes it remembered. */
function resetPictureMemoryOnly() {
  const shapes = window.localStorage.getItem("walkthru.home.thumb-aspect.v1");
  resetWalkthroughThumbnailCacheForTests();
  if (shapes) window.localStorage.setItem("walkthru.home.thumb-aspect.v1", shapes);
}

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

describe("WalkthroughThumbnail, drawn as Survey's PdfPageThumb", () => {
  let root: Root | null = null;

  beforeAll(() => {
    reactActEnvironment.IS_REACT_ACT_ENVIRONMENT = true;
  });

  afterAll(() => {
    delete reactActEnvironment.IS_REACT_ACT_ENVIRONMENT;
  });

  beforeEach(() => {
    resetWalkthroughThumbnailCacheForTests();
    setDeviceCacheOwnerResolverForTests(async () => null);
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
    setPdfThumbnailTimeoutMsForTests(PDF_THUMBNAIL_TIMEOUT_MS);
    vi.restoreAllMocks();
    document.body.replaceChildren();
    window.localStorage.clear();
  });

  it("matches the server render, then shows the picture kept for this document", async () => {
    const thumbnail = {
      format: "pdf",
      signedUrl: "https://example.test/floor-plan.pdf?token=first",
      originalFilename: "floor-plan.pdf",
      width: null,
      height: null,
    };
    // Draw it once so this tab keeps the picture.
    const first = render(<WalkthroughThumbnail walkthroughId="walkthrough-hydration" thumbnail={thumbnail} />);
    await waitFor(() => expect(first.container.querySelector("img")).not.toBeNull());
    first.unmount();

    const ui = <WalkthroughThumbnail walkthroughId="walkthrough-hydration" thumbnail={thumbnail} />;
    const serverHtml = renderWithoutWindow(ui);
    const firstClientHtml = renderToString(ui);
    const container = document.createElement("div");
    container.innerHTML = serverHtml;
    document.body.append(container);
    const serverFrame = container.firstElementChild as HTMLElement;
    const recoverableErrors: unknown[] = [];
    expect(serverFrame.querySelector("img")).toBeNull();

    await act(async () => {
      root = hydrateRoot(container, ui, {
        onRecoverableError: (error) => recoverableErrors.push(error),
      });
    });

    await waitFor(() =>
      expect(container.querySelector("img")?.getAttribute("src")).toBe("data:image/jpeg;base64,dGh1bWI="),
    );
    expect.soft(serverHtml).toBe(firstClientHtml);
    expect.soft(recoverableErrors).toEqual([]);
    expect(pdfMocks.getDocument).toHaveBeenCalledOnce();
  });

  it("releases the pdf.js document after the first page is drawn", async () => {
    render(
      <WalkthroughThumbnail
        walkthroughId="walkthrough-destroy"
        thumbnail={{
          format: "pdf",
          signedUrl: "https://example.test/destroy.pdf",
          originalFilename: "destroy.pdf",
          width: null,
          height: null,
        }}
      />,
    );
    await waitFor(() => expect(pdfMocks.destroy).toHaveBeenCalled());
  });

  it("does not let a hung PDF block later thumbnails", async () => {
    setPdfThumbnailTimeoutMsForTests(40);
    pdfMocks.getDocument
      .mockImplementationOnce(() => ({
        destroy: pdfMocks.destroy,
        promise: new Promise(() => {}),
      }))
      .mockImplementationOnce(() => ({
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
      }));
    const thumb = (id: string) => ({
      format: "pdf",
      signedUrl: `https://example.test/${id}.pdf`,
      originalFilename: `${id}.pdf`,
      width: null,
      height: null,
    });
    const { container } = render(
      <>
        <WalkthroughThumbnail walkthroughId="walkthrough-hung" thumbnail={thumb("hung")} />
        <WalkthroughThumbnail walkthroughId="walkthrough-ok" thumbnail={thumb("ok")} />
      </>,
    );
    await waitFor(() =>
      expect(container.querySelector("img")?.getAttribute("src")).toBe("data:image/jpeg;base64,dGh1bWI="),
    );
    expect(pdfMocks.getDocument).toHaveBeenCalledTimes(2);
    expect(pdfMocks.destroy).toHaveBeenCalled();
  });

  it("redraws when the plan file at this document id is replaced while a render is in flight", async () => {
    let releaseFirst: (() => void) | undefined;
    const firstPage = new Promise((resolve) => {
      releaseFirst = () =>
        resolve({
          getPage: vi.fn(async () => ({
            getViewport: ({ scale }: { scale: number }) => ({
              width: 180 * scale,
              height: 120 * scale,
            }),
            render: () => ({ promise: Promise.resolve() }),
          })),
        });
    });
    pdfMocks.getDocument
      .mockImplementationOnce(() => ({
        destroy: pdfMocks.destroy,
        promise: firstPage,
      }))
      .mockImplementationOnce(() => ({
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
      }));
    const thumb = (path: string) => ({
      format: "pdf",
      signedUrl: `https://example.test/${path}?token=1`,
      originalFilename: path,
      width: null,
      height: null,
    });
    const view = render(
      <WalkthroughThumbnail walkthroughId="walkthrough-replaced" thumbnail={thumb("old.pdf")} />,
    );
    await waitFor(() => expect(pdfMocks.getDocument).toHaveBeenCalledOnce());
    view.rerender(
      <WalkthroughThumbnail walkthroughId="walkthrough-replaced" thumbnail={thumb("new.pdf")} />,
    );
    releaseFirst?.();
    await waitFor(() => expect(pdfMocks.getDocument).toHaveBeenCalledTimes(2));
    const urls = pdfMocks.getDocument.mock.calls.map((call) => (call[0] as { url: string }).url);
    expect(urls[0]).toContain("old.pdf");
    expect(urls[1]).toContain("new.pdf");
  });

  it("renders an uncached PDF's first page at once, with no hover (KAL-907)", async () => {
    const { container } = render(
      <WalkthroughThumbnail
        walkthroughId="walkthrough-cold-home"
        variant="row"
        thumbnail={{
          format: "pdf",
          signedUrl: "https://example.test/cold-home.pdf?token=uncached",
          originalFilename: "cold-home.pdf",
          width: null,
          height: null,
        }}
      />,
    );
    await waitFor(() => expect(pdfMocks.getDocument).toHaveBeenCalledOnce());
    await waitFor(() =>
      expect(container.querySelector("img")?.getAttribute("src")).toBe("data:image/jpeg;base64,dGh1bWI="),
    );
  });

  it("draws Survey's sharp picture: the long side at 1000px, JPEG at 0.9", async () => {
    const canvases: HTMLCanvasElement[] = [];
    const create = document.createElement.bind(document);
    vi.spyOn(document, "createElement").mockImplementation(((tag: string, options?: ElementCreationOptions) => {
      const node = create(tag, options);
      if (tag === "canvas") canvases.push(node as HTMLCanvasElement);
      return node;
    }) as typeof document.createElement);
    const toDataURL = vi.mocked(HTMLCanvasElement.prototype.toDataURL);
    const sizes: Array<[number, number]> = [];
    toDataURL.mockImplementation(function (this: HTMLCanvasElement) {
      sizes.push([this.width, this.height]);
      return "data:image/jpeg;base64,dGh1bWI=";
    });
    render(
      <WalkthroughThumbnail
        walkthroughId="walkthrough-sharp"
        thumbnail={{ format: "pdf", signedUrl: "https://example.test/sharp.pdf", originalFilename: "sharp.pdf", width: null, height: null }}
      />,
    );
    await waitFor(() => expect(toDataURL).toHaveBeenCalled());
    expect(toDataURL).toHaveBeenCalledWith("image/jpeg", 0.9);
    // The page is 180 x 120: its long side becomes 1000px.
    expect(sizes[0]).toEqual([1000, 667]);
    expect(canvases.length).toBeGreaterThan(0);
  });

  it("keeps one picture per document id, shared by the row and the Preview, whatever the signed link", async () => {
    const thumb = (token: string) => ({
      format: "pdf",
      signedUrl: `https://example.test/shared.pdf?token=${token}`,
      originalFilename: "shared.pdf",
      width: null,
      height: null,
    });
    const view = render(
      <>
        <WalkthroughThumbnail walkthroughId="walkthrough-shared" variant="row" thumbnail={thumb("a")} />
        <WalkthroughThumbnail walkthroughId="walkthrough-shared" variant="preview" priority thumbnail={thumb("b")} />
      </>,
    );
    await waitFor(() => expect(view.container.querySelectorAll("img")).toHaveLength(2));
    expect(pdfMocks.getDocument).toHaveBeenCalledOnce();
    const [row, preview] = Array.from(view.container.querySelectorAll("img"));
    expect(row!.getAttribute("src")).toBe(preview!.getAttribute("src"));
    view.unmount();

    // A fresh signature on the same file draws from the kept picture.
    const again = render(<WalkthroughThumbnail walkthroughId="walkthrough-shared" variant="row" thumbnail={thumb("c")} />);
    await waitFor(() => expect(again.container.querySelector("img")).not.toBeNull());
    expect(pdfMocks.getDocument).toHaveBeenCalledOnce();
  });

  it("reserves the row picture's box at the page's shape before the picture arrives", async () => {
    const thumbnail = { format: "pdf", signedUrl: "https://example.test/shape.pdf", originalFilename: "shape.pdf", width: null, height: null };
    const first = render(<WalkthroughThumbnail walkthroughId="walkthrough-shape" variant="row" thumbnail={thumbnail} />);
    await waitFor(() => expect(first.container.querySelector("img")).not.toBeNull());
    const frame = first.container.querySelector<HTMLElement>('[data-thumbnail-frame="row"]')!;
    // A 3:2 page: 30px tall would be 45px wide, under the 46px cap.
    expect([frame.style.width, frame.style.height]).toEqual(["45px", "30px"]);
    first.unmount();

    // Next time the box has that shape from its first paint (remembered).
    resetPictureMemoryOnly();
    const next = render(<WalkthroughThumbnail walkthroughId="walkthrough-shape" variant="row" thumbnail={thumbnail} />);
    const empty = next.container.querySelector<HTMLElement>('[data-thumbnail-frame="row"]')!;
    expect(empty.querySelector("img")).toBeNull();
    expect([empty.style.width, empty.style.height]).toEqual(["45px", "30px"]);
  });

  it("rotates a server thumbnail when page 1 is turned 90 degrees", () => {
    const { container } = render(
      <WalkthroughThumbnail
        walkthroughId="walkthrough-rotated"
        variant="preview"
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
    expect(parseFloat(img.parentElement?.style.aspectRatio ?? "")).toBeCloseTo(850 / 1100, 5);
  });
});
