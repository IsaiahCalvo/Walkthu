// @vitest-environment node

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("PDF export bundle boundary", () => {
  it("loads the pdf-lib export graph only inside the user click path", () => {
    const source = readFileSync(new URL("./use-pdf-export.ts", import.meta.url), "utf8");
    expect(source).not.toMatch(/^import .*download-export/m);
    expect(source).toMatch(
      /await import\(\s*"@\/lib\/pdf-export\/download-export"\s*\)/,
    );
  });
});
