import { expect, it } from "vitest";
import { saveStatus, wordList } from "./captureSyncStatus";

it("uses the suite's four save words", () => {
  expect(saveStatus({ busy: false, error: null, pullFailures: 0, pendingUploads: 0 }).word).toBe("Up to date");
  expect(saveStatus({ busy: true, error: null, pullFailures: 0, pendingUploads: 0 }).word).toBe("Saving...");
  expect(saveStatus({ busy: false, error: null, pullFailures: 0, pendingUploads: 3 }).state).toBe("saving");
  expect(saveStatus({ busy: false, error: "Offline. Changes remain queued.", pullFailures: 0, pendingUploads: 0 }).word).toBe("Offline");
  expect(saveStatus({ busy: false, error: null, pullFailures: 1, pendingUploads: 0 }).word).toBe("Not saved");
});

it("names what could not be refreshed as a plain list", () => {
  expect(wordList(["nodes"])).toBe("nodes");
  expect(wordList(["nodes", "marks"])).toBe("nodes and marks");
  expect(wordList(["nodes", "marks", "photos"])).toBe("nodes, marks and photos");
});
