import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { TabStrip } from "./tab-strip";
vi.mock("./avatar-menu", () => ({AvatarMenu: () => null}));
vi.mock("@/app/actions/walkthrough-management-actions", () => ({renameWalkthroughAction:vi.fn()}));
vi.mock("@/lib/pdf-export-requests", () => ({requestWalkthroughPdfExport:vi.fn()}));

describe("tab strip server render", () => {
  it("renders document tabs before browser drag bounds are available", () => {
    expect(() => renderToString(<TabStrip
      state={{tabs:[{kind:"home"},{kind:"walkthrough",walkthroughId:"a",name:"Drawing.pdf"}],activeIndex:1}}
      actions={{openWalkthrough:vi.fn(),closeTab:vi.fn(),closeTabs:vi.fn(),setActive:vi.fn(),reorderTabs:vi.fn(),renameTab:vi.fn()}}
      user={{id:"owner",email:null,displayName:null}}
      onActivateHome={vi.fn()} onActivateWalkthrough={vi.fn()}
    />)).not.toThrow();
  });
});
