import { describe, expect, it } from "vitest";
import { isLocalPdf, runsFromFile } from "./pdf-worker";

describe("where the phone plan page reads a PDF from", () => {
  it("reads a file or blob whole and streams anything else, wherever the page runs", () => {
    expect(isLocalPdf("file:///docs/phone-plan-root/plans/f/source-a.pdf")).toBe(true);
    expect(isLocalPdf("blob:null/1")).toBe(true);
    expect(isLocalPdf("https://project.supabase.co/storage/v1/object/sign/a.pdf?token=t")).toBe(false);
    expect(runsFromFile({ protocol: "file:" })).toBe(true);
    expect(runsFromFile({ protocol: "https:" })).toBe(false);
  });
});
