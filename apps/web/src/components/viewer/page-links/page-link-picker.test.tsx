// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { LinkPage, PageLink } from "@/lib/indoor-page-links";
import { PageLinkPicker } from "./page-link-picker";

const pages: LinkPage[] = ["West archive", "East archive — services and equipment", "Roof plan"].map((title, index) => ({
  key: `sheet:${index}`, floorId: "document", assetId: "plan-v1", pageIndex: index,
  title, sheetNumber: index + 1, physicalFloorId: null, physicalFloorLabel: null,
}));
const links: PageLink[] = [{ from: pages[1].key, side: "right", to: pages[2].key,
  fromAssetId: "plan-v1", toAssetId: "plan-v1", status: "pending-floor" }];

afterEach(cleanup);

it("shows the matching sheet title before preview loading and preserves explicit link review", () => {
  const onConnect = vi.fn();
  render(<PageLinkPicker pages={pages} links={links} current={pages[0]} side="bottom"
    onClose={vi.fn()} onConnect={onConnect} onUnlink={vi.fn()} onNavigate={vi.fn()}
    renderPreview={() => <span aria-hidden="true" />} />);
  const picker = within(screen.getByRole("dialog"));
  fireEvent.change(picker.getByRole("searchbox"), { target: { value: "EAST ARCHIVE" } });
  const candidate = picker.getByRole("button", { name: /^Page 2,/ });
  expect(within(candidate).getByText(pages[1].title)).toBeTruthy();
  expect(within(candidate).getByText("Right → Page 3")).toBeTruthy();
  expect(within(candidate).getByText("Level unassigned")).toBeTruthy();
  expect(picker.queryByRole("button", { name: /^Page 3,/ })).toBeNull();
  fireEvent.click(candidate);
  expect(onConnect).not.toHaveBeenCalled();
  fireEvent.click(picker.getByRole("button", { name: "Continue" }));
  expect(picker.getByText("Floor unassigned: this link stays pending.")).toBeTruthy();
  expect(onConnect).not.toHaveBeenCalled();
  fireEvent.click(picker.getByRole("button", { name: "Add pending connection" }));
  expect(onConnect).toHaveBeenCalledExactlyOnceWith(pages[1].key, false);
});
