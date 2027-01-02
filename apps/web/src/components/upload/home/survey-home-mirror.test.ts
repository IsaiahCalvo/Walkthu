// KAL-966: Home's shared rules are Survey's own files, byte for byte.
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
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
    expect(files.sort()).toEqual([
      "src/home/accessRows.js", "src/home/accountName.js", "src/home/countLabel.js", "src/home/documentSelection.js",
      "src/home/driveSource.js", "src/home/fileBrowser.css", "src/home/fileBrowser.js", "src/home/fileNameDisplay.js", "src/home/inviteSendSummary.js", "src/home/keptLists.js", "src/home/newImport.css", "src/home/newImport.js", "src/home/paperTemplates.js", "src/home/projectNameRules.js", "src/home/saveToDrive.css", "src/home/saveToDrive.js",
      "src/home/settingsConnected.js", "src/home/settingsSearch.js", "src/home/settingsSections.js", "src/home/settingsSecurity.js", "src/home/settingsSync.js", "src/home/settingsWindow.css", "src/home/settingsWindow.js",
      "src/library/libraryModel.js", "src/library/libraryStore.js", "src/projectAccess/projectAccess.js",
      "src/projectItems/projectActivity.js", "src/projectItems/projectItems.js", "src/projectPhotos/projectPhotos.js", "src/teamPlus/teamCsv.js",
      "src/utils/browserKeepsNothing.js", "src/utils/dateWords.js", "src/utils/failureWords.js", "src/utils/humanCheck.js", "src/utils/kalvoeAccounts.js", "src/utils/localDay.js", "src/utils/passkeyHandOver.js", "src/utils/quickOfflineAuth.js", "src/utils/searchText.js", "src/utils/secondStep.js", "src/utils/serverReachable.js",
      "src/utils/signInClock.js", "src/utils/signedInRequestGuard.js", "src/utils/textOfBytes.js", "src/utils/toastShift.js", "src/utils/translatedPage.js", "src/utils/undoWindow.js", "src/utils/userColors.js", "src/utils/webFilterAnswer.js",
    ]);
    for (const file of files) {
      const copy = (rel: string) => new URL(`../../../vendor/survey-home/${rel}`, import.meta.url);
      // The project page's rules import each other, so they keep Survey's folders.
      const tree = copy(file.slice("src/".length));
      const bytes = readFileSync(existsSync(tree) ? tree : copy(file.split("/").pop()!));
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
