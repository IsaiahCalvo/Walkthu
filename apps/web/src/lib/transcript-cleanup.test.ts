import { describe, expect, it } from "vitest";
import type { TranscriptCue } from "@walkthrough/shared";
import {
  BUILTIN_TRANSCRIPT_CLEANUP_RULES,
  applyTranscriptCleanup,
  deriveTranscriptCorrectionCandidates,
  type TranscriptCleanupRule,
} from "./transcript-cleanup";

describe("applyTranscriptCleanup", () => {
  it("normalizes the initial domain vocabulary before transcript polish", () => {
    const result = applyTranscriptCleanup({
      text:
        "vercada works with eastern data com command, Intercom, access control, air quality, archive, alerts, and sensors.",
      rules: [],
    });

    expect(result.text).toBe(
      "Verkada works with Eastern Datacom Command, intercom, access control, air quality, archive, alerts, and sensors.",
    );
    expect(result.applications.map((item) => item.replacementText)).toEqual([
      "Verkada",
      "Eastern Datacom",
      "Command",
      "intercom",
    ]);
    expect(BUILTIN_TRANSCRIPT_CLEANUP_RULES).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ replacementText: "Verkada" }),
        expect.objectContaining({ replacementText: "Eastern Datacom" }),
        expect.objectContaining({ replacementText: "Command" }),
        expect.objectContaining({ replacementText: "intercom" }),
        expect.objectContaining({ replacementText: "access control" }),
        expect.objectContaining({ replacementText: "air quality" }),
        expect.objectContaining({ replacementText: "archive" }),
        expect.objectContaining({ replacementText: "alerts" }),
        expect.objectContaining({ replacementText: "sensors" }),
      ]),
    );
  });

  it("matches complete tokens and phrases without changing nearby words or punctuation", () => {
    const result = applyTranscriptCleanup({
      text: "The intercompany commander said, ‘vercada!’ Then archived it.",
      rules: [],
    });

    expect(result.text).toBe(
      "The intercompany commander said, ‘Verkada!’ Then archived it.",
    );
    expect(result.applications).toHaveLength(1);
    expect(result.applications[0]).toMatchObject({
      matchedText: "vercada",
      sourceText: "vercada",
      replacementText: "Verkada",
    });
  });

  it("uses the longest overlap and deterministic personal-org-builtin precedence", () => {
    const rules: TranscriptCleanupRule[] = [
      rule("org-short", "data com", "Data Communications", "organization", 10),
      rule(
        "org-long",
        "eastern data com",
        "Eastern Data Communications",
        "organization",
        10,
      ),
      rule(
        "personal-long",
        "eastern data com",
        "Eastern Datacom Custom",
        "personal",
        10,
      ),
    ];

    const result = applyTranscriptCleanup({
      text: "eastern data com and vercada",
      rules,
    });

    expect(result.text).toBe("Eastern Datacom Custom and Verkada");
    expect(result.applications.map((item) => item.ruleId)).toEqual([
      "personal-long",
      "builtin:vercada",
    ]);
  });

  it("does not cascade replacement output through another rule in the same run", () => {
    const result = applyTranscriptCleanup({
      text: "server box",
      rules: [
        rule("first", "server box", "Command Connector", "personal", 0),
        rule(
          "second",
          "Command Connector",
          "Command Connector",
          "personal",
          0,
        ),
      ],
    });

    expect(result.text).toBe("Command Connector");
    expect(result.applications.map((item) => item.ruleId)).toEqual(["first"]);
  });

  it("rejects saved rule graphs that would cascade on reprocessing", () => {
    expect(() =>
      applyTranscriptCleanup({
        text: "custom camera",
        rules: [
          rule("personal-chain", "custom camera", "vercada", "personal", 0),
        ],
      }),
    ).toThrow("Transcript cleanup rule chain is invalid.");
    expect(() =>
      applyTranscriptCleanup({
        text: "future term",
        rules: [
          rule("org-first", "old phrase", "future term", "organization", 0),
          rule("personal-second", "future term", "Gateway", "personal", 0),
        ],
      }),
    ).toThrow("Transcript cleanup rule chain is invalid.");
  });

  it("is stable when a corrected transcript is processed again", () => {
    const rules = [
      rule("personal-1", "server box", "Command Connector", "personal", 0),
    ];
    const first = applyTranscriptCleanup({ text: "Use the server box.", rules });
    const second = applyTranscriptCleanup({ text: first.text, rules });

    expect(first.text).toBe("Use the Command Connector.");
    expect(second).toEqual({ text: first.text, applications: [] });
  });

  it("enforces text, rule, and application bounds", () => {
    expect(() =>
      applyTranscriptCleanup({ text: "x".repeat(200_001), rules: [] }),
    ).toThrow("Transcript exceeds the cleanup limit.");
    expect(() =>
      applyTranscriptCleanup({
        text: "word",
        rules: Array.from({ length: 201 }, (_, index) =>
          rule(`rule-${index}`, `word${index}`, "replacement", "personal", 0),
        ),
      }),
    ).toThrow("Too many transcript cleanup rules.");
    expect(() =>
      applyTranscriptCleanup({
        text: "word",
        rules: [rule("long", "x".repeat(101), "replacement", "personal", 0)],
      }),
    ).toThrow("Transcript cleanup rule is invalid.");
    expect(() =>
      applyTranscriptCleanup({
        text: Array.from({ length: 1_001 }, () => "vercada").join(" "),
        rules: [],
      }),
    ).toThrow("Transcript cleanup produced too many applications.");
  });

  it("counts built-ins inside the 200 effective-rule limit", () => {
    const customRules = Array.from({ length: 189 }, (_, index) =>
      rule(
        `custom-${index}`,
        `custom term ${index}`,
        `Product ${index}`,
        "personal",
        0,
      ),
    );

    expect(() =>
      applyTranscriptCleanup({
        text: "unrelated",
        rules: customRules.slice(0, 188),
      }),
    ).not.toThrow();
    expect(() =>
      applyTranscriptCleanup({ text: "unrelated", rules: customRules }),
    ).toThrow("Too many effective transcript cleanup rules.");
  });

  it("applies identical source and replacement token and length bounds", () => {
    const eightTokens = "one two three four five six seven eight";
    const nineTokens = `${eightTokens} nine`;

    expect(() =>
      applyTranscriptCleanup({
        text: "unrelated",
        rules: [
          rule("boundary", "x".repeat(100), "y".repeat(200), "personal", 0),
          rule("tokens", eightTokens, eightTokens.toUpperCase(), "personal", 0),
        ],
      }),
    ).not.toThrow();
    expect(() =>
      applyTranscriptCleanup({
        text: "unrelated",
        rules: [rule("source-tokens", nineTokens, "Valid", "personal", 0)],
      }),
    ).toThrow("Transcript cleanup rule is invalid.");
    expect(() =>
      applyTranscriptCleanup({
        text: "unrelated",
        rules: [rule("replacement-tokens", "valid", nineTokens, "personal", 0)],
      }),
    ).toThrow("Transcript cleanup rule is invalid.");
    expect(() =>
      applyTranscriptCleanup({
        text: "unrelated",
        rules: [rule("replacement-lexical", "valid", "!!!", "personal", 0)],
      }),
    ).toThrow("Transcript cleanup rule is invalid.");
  });

  it("counts Unicode code points like PostgreSQL character length", () => {
    const astralSymbol = "😀";

    expect(() =>
      applyTranscriptCleanup({
        text: "unrelated",
        rules: [
          rule(
            "unicode-boundary",
            `a${astralSymbol.repeat(99)}`,
            `b${astralSymbol.repeat(199)}`,
            "personal",
            0,
          ),
        ],
      }),
    ).not.toThrow();
    expect(() =>
      applyTranscriptCleanup({
        text: "unrelated",
        rules: [
          rule(
            "unicode-source-overflow",
            `a${astralSymbol.repeat(100)}`,
            "Valid",
            "personal",
            0,
          ),
        ],
      }),
    ).toThrow("Transcript cleanup rule is invalid.");
    expect(() =>
      applyTranscriptCleanup({
        text: "unrelated",
        rules: [
          rule(
            "unicode-replacement-overflow",
            "valid",
            `b${astralSymbol.repeat(200)}`,
            "personal",
            0,
          ),
        ],
      }),
    ).toThrow("Transcript cleanup rule is invalid.");
  });
});

describe("deriveTranscriptCorrectionCandidates", () => {
  it("derives bounded lexical replacements from authoritative old and edited cues", () => {
    const original: TranscriptCue[] = [
      { startMs: 0, endMs: 1_000, text: "We use vercada cameras." },
      { startMs: 1_000, endMs: 2_000, text: "Open the server box today." },
    ];
    const edited: TranscriptCue[] = [
      { startMs: 0, endMs: 1_000, text: "We use Verkada cameras." },
      {
        startMs: 1_000,
        endMs: 2_000,
        text: "Open the Command Connector today.",
      },
    ];

    expect(
      deriveTranscriptCorrectionCandidates({ original, edited }),
    ).toEqual([
      { sourceText: "vercada", replacementText: "Verkada" },
      { sourceText: "server box", replacementText: "Command Connector" },
    ]);
  });

  it("ignores punctuation-only edits, unchanged cues, and unbounded rewrites", () => {
    expect(
      deriveTranscriptCorrectionCandidates({
        original: [
          { startMs: 0, endMs: 1_000, text: "No change." },
          { startMs: 1_000, endMs: 2_000, text: "Punctuation here." },
          {
            startMs: 2_000,
            endMs: 3_000,
            text: "one two three four five six seven eight nine ten",
          },
        ],
        edited: [
          { startMs: 0, endMs: 1_000, text: "No change." },
          { startMs: 1_000, endMs: 2_000, text: "Punctuation here!" },
          {
            startMs: 2_000,
            endMs: 3_000,
            text: "alpha beta gamma delta epsilon zeta eta theta iota kappa",
          },
        ],
      }),
    ).toEqual([]);
  });

  it("caps one saved edit to the database correction limit", () => {
    const original = Array.from({ length: 25 }, (_, index) => ({
      startMs: index * 1_000,
      endMs: (index + 1) * 1_000,
      text: `wrong${index}`,
    }));
    const edited = original.map((cue, index) => ({
      ...cue,
      text: `right${index}`,
    }));

    expect(
      deriveTranscriptCorrectionCandidates({ original, edited }),
    ).toHaveLength(20);
  });
});

function rule(
  id: string,
  sourceText: string,
  replacementText: string,
  source: TranscriptCleanupRule["source"],
  priority: number,
): TranscriptCleanupRule {
  return { id, sourceText, replacementText, source, priority };
}
