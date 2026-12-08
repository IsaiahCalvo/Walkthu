// #889: a cloud engine wrote device tags it heard as words in a long
// recording ("Camera CAM two dash fourteen", "fire door D one hundred and
// seventeen"). The Polished transcript writes the clear cases as tags.
import { describe, expect, it } from "vitest";
import { writeSpokenIds } from "./spoken-ids";
import { cleanTranscriptText } from "./transcription";

describe("writeSpokenIds", () => {
  it("writes numbers joined by dash as a tag, glued to its capitals", () => {
    expect(writeSpokenIds("Camera CAM two dash fourteen is mounted on the mullion.")).toBe(
      "Camera CAM-2-14 is mounted on the mullion.",
    );
    expect(writeSpokenIds("It is labeled CM two dash fourteen.")).toBe("It is labeled CM-2-14.");
    expect(writeSpokenIds("Pages one dash five")).toBe("Pages 1-5");
  });

  it("writes capitals followed by a spoken number as a tag", () => {
    expect(writeSpokenIds("Confirm fire door D one hundred and seventeen.")).toBe("Confirm fire door D-117.");
    expect(writeSpokenIds("The AV twelve on floor two is noisy.")).toBe("The AV-12 on floor two is noisy.");
    expect(writeSpokenIds("HR one thousand four hundred nine reader")).toBe("HR-1409 reader");
    expect(writeSpokenIds("VAV twenty one, then IDF three.")).toBe("VAV-21, then IDF-3.");
  });

  it("never changes a letter, so one tag can't become another", () => {
    expect(writeSpokenIds("CDM two dash forty here.")).toBe("CDM-2-40 here.");
  });

  it("leaves lower-case words, I, A, written digits and plain prose as heard", () => {
    for (const text of [
      "Bulkhead six eight of the IDF on level two.",
      "The one hundred seventeen lock installed yes.",
      "The cat six A run in the IDF.",
      "The mullion at door 4.2 is cracked.",
      "I two dash.",
      "Plan B, two doors.",
      "Room 210 and VAV 12.",
      "We need two dash cams.",
    ]) {
      expect(writeSpokenIds(text)).toBe(text);
    }
  });

  it("stops a tag at punctuation", () => {
    expect(writeSpokenIds("Check D one. Hundred more to go.")).toBe("Check D-1. Hundred more to go.");
    expect(writeSpokenIds("CAM two, dash fourteen")).toBe("CAM-2, dash fourteen");
  });

  it("keeps the spacing it does not touch", () => {
    expect(writeSpokenIds("Door  D twelve\nnext")).toBe("Door  D-12\nnext");
  });
});

describe("the Polished transcript", () => {
  it("writes the tags as tags", () => {
    expect(
      cleanTranscriptText(
        "Camera CAM two dash fourteen is mounted on the mullion. Confirm fire door D one hundred and seventeen.",
      ),
    ).toBe("Camera CAM-2-14 is mounted on the mullion. Confirm fire door D-117.");
  });
});
