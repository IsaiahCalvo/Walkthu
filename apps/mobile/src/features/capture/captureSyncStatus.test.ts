import { expect, it } from "vitest";
import { hasCaptureSyncIssue } from "./captureSyncStatus";

it("offers Retry only for a pull failure, queued uploads, or missing plan pages", () => {
  expect(hasCaptureSyncIssue(0, null, null)).toBe(false);
  expect(hasCaptureSyncIssue(0, 0, { cached: 3, total: 3 })).toBe(false);
  expect(hasCaptureSyncIssue(1, 0, { cached: 3, total: 3 })).toBe(true);
  expect(hasCaptureSyncIssue(0, 1, { cached: 3, total: 3 })).toBe(true);
  expect(hasCaptureSyncIssue(0, 0, { cached: 2, total: 3 })).toBe(true);
});
