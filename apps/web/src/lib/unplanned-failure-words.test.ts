import { describe, expect, it } from "vitest";
import { orUnreachable, refusalWords, unreachableReason } from "./server-reach";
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

describe("refusalWords", () => {
  it("says what failed when the server is at fault, and leaves the server's own refusal alone (KAL-1018)", async () => {
    const down = await orUnreachable(Promise.reject(Object.assign(new Error("x"), { status: 500 })));
    expect(refusalWords("Could not make the guest link", down as { reason: string })).toBe(
      "Could not make the guest link. The problem is on our side, not yours. Try again in a minute.",
    );
    expect(refusalWords("Could not make the guest link", { reason: "Only the owner can share." })).toBe("Only the owner can share.");
  });
});
