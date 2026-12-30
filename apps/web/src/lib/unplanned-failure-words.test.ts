import { expect, it } from "vitest";
import { orUnreachable, unreachableReason } from "./server-reach";
import { unplannedFailureWords, uploadFailureReason } from "./unplanned-failure-words";

const withStatus = (message: string, status: number) => Object.assign(new Error(message), { status });

// KAL-1018: a server that answers with its own fault was put down to the
// person's connection, and an upload showed "Upload failed: 500 …".
it("says whose fault it is when the server itself failed", async () => {
  const fault = withStatus("Action duplicateWalkthroughAction failed (502).", 502);
  expect(unplannedFailureWords("Couldn’t duplicate the document", fault))
    .toBe("Couldn’t duplicate the document. The problem is on our side, not yours. Try again in a minute.");
  await expect(orUnreachable(Promise.reject(fault))).resolves.toEqual({
    ok: false, unreachable: true, reason: "The problem is on our side, not yours. Try again in a minute.",
  });
  await expect(orUnreachable(Promise.reject(new TypeError("Failed to fetch")))).resolves.toMatchObject({
    unreachable: true, reason: unreachableReason(),
  });
});

it("never shows an upload's status as its words", () => {
  expect(uploadFailureReason("Couldn’t upload this plan", withStatus("Upload failed: 500 Internal Server Error", 500)))
    .toBe("Couldn’t upload this plan. The problem is on our side, not yours. Try again in a minute.");
  expect(uploadFailureReason("Couldn’t upload this plan", new Error("Upload failed. Check your connection.")))
    .toBe("Upload failed. Check your connection.");
});
