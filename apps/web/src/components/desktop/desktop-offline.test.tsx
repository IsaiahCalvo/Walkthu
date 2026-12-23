// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";

const offline = vi.hoisted(() => ({ show: vi.fn(), stop: vi.fn() }));
vi.mock("@/lib/desktop/desktop-offline", () => ({ startDesktopOffline: () => offline }));
vi.mock("@/lib/web-runtime/navigation", () => ({ usePathname: () => "/" }));

import { dispatchWalkthroughEvent } from "@/lib/walkthrough-events";
import { DesktopOffline } from "./desktop-offline";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

it("follows the walk on screen, though a tab changes the address without the router", async () => {
  window.history.replaceState(null, "", "/");
  const root = createRoot(document.createElement("div"));
  await act(async () => root.render(<DesktopOffline userId="me" />));
  await vi.waitFor(() => expect(offline.show).toHaveBeenLastCalledWith(null));
  for (const [path, id] of [["/walkthroughs/w1", "w1"], ["/survey-projects/p1/walks/w2", "w2"], ["/", null]] as const) {
    window.history.pushState(null, "", path);
    dispatchWalkthroughEvent("walkthrough.tab.activated", { walkthroughId: id } as never);
    expect(offline.show).toHaveBeenLastCalledWith(id);
  }
  await act(async () => root.unmount());
  expect(offline.stop).toHaveBeenCalledOnce();
});
