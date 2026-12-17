import { expect, it } from "vitest";
import { saveStatus } from "./captureSyncStatus";

it("uses the suite's four save words", () => {
  expect(saveStatus({ busy: false, error: null, pullFailures: 0, pendingUploads: 0 }).word).toBe("Up to date");
  expect(saveStatus({ busy: true, error: null, pullFailures: 0, pendingUploads: 0 }).word).toBe("Saving...");
  expect(saveStatus({ busy: false, error: null, pullFailures: 0, pendingUploads: 3 }).state).toBe("saving");
  expect(saveStatus({ busy: false, error: "Offline. Changes remain queued.", pullFailures: 0, pendingUploads: 0 }).word).toBe("Offline");
  expect(saveStatus({ busy: false, error: null, pullFailures: 1, pendingUploads: 0 }).word).toBe("Not saved");
});
