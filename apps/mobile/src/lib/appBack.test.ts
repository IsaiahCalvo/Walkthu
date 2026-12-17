import { expect, it } from "vitest";
import { appBackAction } from "./appBack";

it("goes Home from a plan and out of Settings, and leaves the app only from Home (SH-01)", () => {
  expect(appBackAction({ plan: true, settingsOpen: false })).toBe("leavePlan");
  expect(appBackAction({ plan: false, settingsOpen: true })).toBe("closeSettings");
  expect(appBackAction({ plan: false, settingsOpen: false })).toBe("leaveApp");
});

it("goes from Archive back to Documents, after Settings closes", () => {
  expect(appBackAction({ plan: false, settingsOpen: false, archive: true })).toBe("leaveArchive");
  expect(appBackAction({ plan: false, settingsOpen: true, archive: true })).toBe("closeSettings");
});
