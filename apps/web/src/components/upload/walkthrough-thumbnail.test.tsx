// @vitest-environment jsdom

import { act } from "react";
import { hydrateRoot, type Root } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { WalkthroughThumbnail } from "./walkthrough-thumbnail";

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

  afterEach(async () => {
    if (root) {
      await act(async () => root?.unmount());
      root = null;
    }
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
});
