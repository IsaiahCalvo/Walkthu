// KAL-966: Home's shared rules are Survey's own files, byte for byte.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { archiveRowMeta } from "./archive-panel";
import { splitFileNameMiddle } from "./file-name-display";
import { accountName } from "@/lib/account-face";
import { USER_COLORS, userColorFill } from "@/vendor/survey-home/userColors.js";

const read = (rel: string) => readFileSync(new URL(rel, import.meta.url));
const manifest = JSON.parse(read("../../../vendor/survey-home/manifest.json").toString("utf8")) as {
  files: Record<string, string>;
};

describe("Survey's Home rules", () => {
  it("are Survey's copies, unedited", () => {
    const files = Object.keys(manifest.files);
    expect(files.sort()).toEqual(["src/home/accountName.js", "src/home/countLabel.js", "src/home/documentSelection.js", "src/home/fileNameDisplay.js", "src/home/paperTemplates.js", "src/utils/failureWords.js", "src/utils/userColors.js"]);
    for (const file of files) {
      const bytes = read(`../../../vendor/survey-home/${file.split("/").pop()}`);
      expect(createHash("sha256").update(bytes).digest("hex"), file).toBe(manifest.files[file]);
    }
  });

  it("names the account by the profile name, else the email's part before the @", () => {
    expect(accountName({ displayName: "Sam Lee", email: "sam@example.com" })).toBe("Sam Lee");
    expect(accountName({ displayName: "other@example.com", email: "sam@example.com" })).toBe("other");
    expect(accountName({ displayName: "", email: "sam@example.com" })).toBe("sam");
    expect(accountName({ displayName: "", email: "" })).toBe("Account");
  });

  it("gives a person one of Survey's eight chip colours", () => {
    const fills = USER_COLORS.map((c) => c.fill);
    expect(fills).toHaveLength(8);
    expect(fills).toContain(userColorFill("user-1"));
    expect(new Set(Array.from({ length: 64 }, (_, i) => userColorFill(`person-${i}`))).size).toBe(8);
  });

  it("keeps a long file name's end in view, and counts in Survey's words", () => {
    const name = "Collier Elementary School - B01 First Floor Plan";
    const { head, tail } = splitFileNameMiddle(name);
    expect(head + tail).toBe(name);
    expect(tail.length).toBeGreaterThan(0);
    const meta = archiveRowMeta({ kind: "project", documentCount: 1, archivedAt: null, expiresAt: null } as never);
    expect(meta).toContain("1 Survey document");
    expect(meta).not.toContain("documents");
  });
});
