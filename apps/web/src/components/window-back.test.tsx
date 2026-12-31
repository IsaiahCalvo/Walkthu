// @vitest-environment jsdom
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { resetBackLayersForTests } from "@/lib/back-layer";
import { DocumentLockDialog } from "./upload/home/document-lock-dialog";
import { HelpSupportDialog } from "./upload/home/help-support-dialog";
import { RenameWalkthroughDialog } from "./upload/home/rename-walkthrough-dialog";

// Android's Back closes the window that is open. A window with no part in
// it let Back put the whole app away (New / Import, KAL-1018).

afterEach(() => {
  cleanup();
  resetBackLayersForTests();
});

const back = () => act(async () => {
  window.history.back();
  await new Promise((done) => setTimeout(done, 60));
});

it.each([
  ["Help", (onClose: () => void) => <HelpSupportDialog open onClose={onClose} />],
  ["Lock", (onClose: () => void) => <DocumentLockDialog unlock={false} onConfirm={async () => null} onClose={onClose} />],
  ["Rename", (onClose: () => void) => <RenameWalkthroughDialog initialName="Plan" onSave={async () => null} onClose={onClose} />],
])("Back closes %s", async (_name, view) => {
  const onClose = vi.fn();
  render(view(onClose));
  await back();
  expect(onClose).toHaveBeenCalledTimes(1);
});

const HANDLED = /useBackLayer\(|<DialogScrim|<PhoneSheet/;
/** Where its Back is, for a window whose own file doesn't have it. */
const ELSEWHERE: Record<string, string> = {
  "upload/home/settings-view.tsx": "DialogExitHost in home-tab-content.tsx and guest-settings.tsx",
  "nightly/nightly-gate.tsx": "a page of its own: there is nothing under it",
  "dev/dev-logger.tsx": "for developers only",
};

it("gives every window a Back", () => {
  const root = __dirname;
  const missing = readdirSync(root, { recursive: true })
    .map(String)
    .filter((file) => file.endsWith(".tsx") && !file.includes(".test.") && !(file in ELSEWHERE))
    .filter((file) => {
      const source = readFileSync(join(root, file), "utf8");
      return /<dialog\b|[^[]aria-modal=/.test(source.replace(/^\s*(\*|\/\/).*$/gm, "")) && !HANDLED.test(source);
    });
  expect(missing).toEqual([]);
});
