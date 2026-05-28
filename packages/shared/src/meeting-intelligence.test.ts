import { describe, expect, it } from "vitest";
import {
  buildFallbackMeetingIntelligence,
  parseMeetingIntelligenceJson,
} from "./meeting-intelligence";

describe("meeting intelligence", () => {
  it("parses model JSON into Zoom-style sections", () => {
    expect(
      parseMeetingIntelligenceJson(
        JSON.stringify({
          summary: "Design is feasible pending customer confirmations.",
          talkingPoints: ["Use media converters", "Confirm roof power"],
          sections: [
            {
              title: "Key Outcomes",
              kind: "key_outcomes",
              body: "The design is feasible with confirmed infrastructure details.",
              items: [],
            },
            {
              title: "Technical Requirements & Constraints",
              kind: "adaptive",
              items: ["Confirm coax type", "Roof cameras need local power"],
            },
            {
              title: "Action Items",
              kind: "action_items",
              items: ["Isaiah: Confirm coax type (Monday)"],
            },
          ],
          actionItems: [
            {
              owner: "Isaiah",
              title: "Confirm coax type",
              due: "Monday",
              evidenceQuote: "Confirm coax type.",
            },
          ],
          nextSteps: ["Meet with customer"],
        }),
      ),
    ).toEqual({
      summary: "Design is feasible pending customer confirmations.",
      talkingPoints: ["Use media converters", "Confirm roof power"],
      sections: [
        {
          title: "Key Outcomes",
          kind: "key_outcomes",
          body: "The design is feasible with confirmed infrastructure details.",
          items: [],
        },
        {
          title: "Technical Requirements & Constraints",
          kind: "adaptive",
          items: ["Confirm coax type", "Roof cameras need local power"],
        },
        {
          title: "Action Items",
          kind: "action_items",
          items: ["Isaiah: Confirm coax type (Monday)"],
        },
      ],
      actionItems: [
        {
          owner: "Isaiah",
          title: "Confirm coax type",
          due: "Monday",
          evidenceQuote: "Confirm coax type.",
        },
      ],
      nextSteps: ["Meet with customer"],
      documentJson: expect.objectContaining({ type: "doc" }),
    });
  });

  it("builds useful fallback sections without pretending to be AI", () => {
    const result = buildFallbackMeetingIntelligence(
      "Follow up with Lisa about coax type. Schedule customer meeting. The lobby cameras are fine.",
    );

    expect(result.summary).toContain("Follow up with Lisa");
    expect(result.talkingPoints).toContain("The lobby cameras are fine");
    expect(result.actionItems.map((item) => item.title)).toEqual([
      "Follow up with Lisa about coax type",
      "Schedule customer meeting",
    ]);
    expect(result.sections.map((section) => section.title)).toEqual([
      "Key Outcomes",
      "Discussion Notes",
      "Action Items",
      "Next Steps",
    ]);
    expect(result.documentJson).toEqual(expect.objectContaining({ type: "doc" }));
  });

  it("keeps a meeting notes document even when no action items are detected", () => {
    const result = buildFallbackMeetingIntelligence(
      "The lobby cameras are working well. Marketing strategy focused on parent newsletter timing.",
    );

    expect(result.actionItems).toEqual([]);
    expect(result.sections.map((section) => section.title)).toContain("Action Items");
    expect(
      result.sections.find((section) => section.title === "Action Items")?.items,
    ).toEqual([]);
    expect(result.documentJson).toEqual(expect.objectContaining({ type: "doc" }));
  });
});
