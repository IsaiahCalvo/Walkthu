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
          actionItems: [
            { owner: "Isaiah", title: "Confirm coax type", due: "Monday" },
          ],
          nextSteps: ["Meet with customer"],
        }),
      ),
    ).toEqual({
      summary: "Design is feasible pending customer confirmations.",
      talkingPoints: ["Use media converters", "Confirm roof power"],
      actionItems: [
        { owner: "Isaiah", title: "Confirm coax type", due: "Monday" },
      ],
      nextSteps: ["Meet with customer"],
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
  });
});
