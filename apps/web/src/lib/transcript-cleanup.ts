import type { TranscriptCue } from "@walkthrough/shared";

const MAX_TRANSCRIPT_CHARACTERS = 200_000;
const MAX_RULES = 200;
const MAX_SOURCE_CHARACTERS = 100;
const MAX_REPLACEMENT_CHARACTERS = 200;
const MAX_RULE_TOKENS = 8;
const MAX_CORRECTIONS_PER_EDIT = 20;
const MAX_APPLICATIONS = 1_000;
const WORD_CHARACTER_CLASS = "\\p{L}\\p{N}_";

export type TranscriptCleanupRuleSource =
  | "builtin"
  | "organization"
  | "personal";

export type TranscriptCleanupRule = {
  id: string;
  sourceText: string;
  replacementText: string;
  source: TranscriptCleanupRuleSource;
  priority: number;
};

export type TranscriptCleanupApplication = {
  ruleId: string;
  ruleSource: TranscriptCleanupRuleSource;
  sourceText: string;
  replacementText: string;
  matchedText: string;
  startOffset: number;
  endOffset: number;
};

export type TranscriptCorrectionCandidate = {
  sourceText: string;
  replacementText: string;
};

export const BUILTIN_TRANSCRIPT_CLEANUP_RULES: readonly TranscriptCleanupRule[] =
  [
    builtin("vercada", "Verkada"),
    builtin("verkata", "Verkada"),
    builtin("verkada", "Verkada"),
    builtin("eastern data com", "Eastern Datacom"),
    builtin("eastern datacom", "Eastern Datacom"),
    builtin("command", "Command"),
    builtin("intercom", "intercom"),
    builtin("access control", "access control"),
    builtin("air quality", "air quality"),
    builtin("archive", "archive"),
    builtin("alerts", "alerts"),
    builtin("sensors", "sensors"),
  ];

export function applyTranscriptCleanup(input: {
  text: string;
  rules: readonly TranscriptCleanupRule[];
}): {
  text: string;
  applications: TranscriptCleanupApplication[];
} {
  if (input.text.length > MAX_TRANSCRIPT_CHARACTERS) {
    throw new Error("Transcript exceeds the cleanup limit.");
  }
  if (input.rules.length > MAX_RULES) {
    throw new Error("Too many transcript cleanup rules.");
  }

  const rules = deduplicateRules([
    ...input.rules.map(normalizeRule),
    ...BUILTIN_TRANSCRIPT_CLEANUP_RULES,
  ]);
  if (rules.length > MAX_RULES) {
    throw new Error("Too many effective transcript cleanup rules.");
  }
  assertStableRuleGraph(rules);
  const candidates = rules.flatMap((rule) => matchesForRule(input.text, rule));
  candidates.sort(compareApplications);

  const applications: TranscriptCleanupApplication[] = [];
  let occupiedUntil = 0;
  for (const candidate of candidates) {
    if (candidate.startOffset < occupiedUntil) continue;
    if (candidate.matchedText === candidate.replacementText) continue;
    applications.push(candidate);
    occupiedUntil = candidate.endOffset;
    if (applications.length > MAX_APPLICATIONS) {
      throw new Error("Transcript cleanup produced too many applications.");
    }
  }

  let text = input.text;
  for (const application of applications.slice().reverse()) {
    text =
      text.slice(0, application.startOffset) +
      application.replacementText +
      text.slice(application.endOffset);
  }
  return { text, applications };
}

function assertStableRuleGraph(rules: readonly TranscriptCleanupRule[]): void {
  for (const first of rules) {
    const replacementKey = normalizedSource(first.replacementText);
    for (const next of rules) {
      if (first.id === next.id) continue;
      if (
        replacementKey === normalizedSource(next.sourceText) &&
        first.replacementText !== next.replacementText
      ) {
        throw new Error("Transcript cleanup rule chain is invalid.");
      }
    }
  }
}

export function deriveTranscriptCorrectionCandidates(input: {
  original: readonly TranscriptCue[];
  edited: readonly TranscriptCue[];
}): TranscriptCorrectionCandidate[] {
  const candidates = new Map<string, TranscriptCorrectionCandidate>();
  for (let index = 0; index < Math.min(input.original.length, input.edited.length); index += 1) {
    const original = input.original[index];
    const edited = input.edited[index];
    if (!original || !edited || original.text === edited.text) continue;

    const originalTokens = lexicalTokens(original.text);
    const editedTokens = lexicalTokens(edited.text);
    let prefix = 0;
    while (
      prefix < originalTokens.length &&
      prefix < editedTokens.length &&
      originalTokens[prefix] === editedTokens[prefix]
    ) {
      prefix += 1;
    }
    let suffix = 0;
    while (
      suffix < originalTokens.length - prefix &&
      suffix < editedTokens.length - prefix &&
      originalTokens[originalTokens.length - 1 - suffix] ===
        editedTokens[editedTokens.length - 1 - suffix]
    ) {
      suffix += 1;
    }

    const sourceTokens = originalTokens.slice(
      prefix,
      suffix === 0 ? undefined : originalTokens.length - suffix,
    );
    const replacementTokens = editedTokens.slice(
      prefix,
      suffix === 0 ? undefined : editedTokens.length - suffix,
    );
    if (
      sourceTokens.length === 0 ||
      replacementTokens.length === 0 ||
      sourceTokens.length > MAX_RULE_TOKENS ||
      replacementTokens.length > MAX_RULE_TOKENS
    ) {
      continue;
    }
    const sourceText = sourceTokens.join(" ");
    const replacementText = replacementTokens.join(" ");
    if (
      sourceText === replacementText ||
      characterLength(sourceText) > MAX_SOURCE_CHARACTERS ||
      characterLength(replacementText) > MAX_REPLACEMENT_CHARACTERS
    ) {
      continue;
    }
    candidates.set(normalizedSource(sourceText), { sourceText, replacementText });
  }
  return [...candidates.values()].slice(0, MAX_CORRECTIONS_PER_EDIT);
}

function builtin(sourceText: string, replacementText: string): TranscriptCleanupRule {
  return {
    id: `builtin:${normalizedSource(sourceText).replaceAll(" ", "-")}`,
    sourceText,
    replacementText,
    source: "builtin",
    priority: 0,
  };
}

function normalizeRule(rule: TranscriptCleanupRule): TranscriptCleanupRule {
  const sourceText = rule.sourceText.trim().replace(/\s+/gu, " ");
  const replacementText = rule.replacementText.trim().replace(/\s+/gu, " ");
  if (
    !rule.id ||
    !["builtin", "organization", "personal"].includes(rule.source) ||
    !Number.isSafeInteger(rule.priority) ||
    characterLength(sourceText) === 0 ||
    characterLength(sourceText) > MAX_SOURCE_CHARACTERS ||
    characterLength(replacementText) === 0 ||
    characterLength(replacementText) > MAX_REPLACEMENT_CHARACTERS ||
    lexicalTokens(sourceText).length === 0 ||
    lexicalTokens(sourceText).length > MAX_RULE_TOKENS ||
    lexicalTokens(replacementText).length === 0 ||
    lexicalTokens(replacementText).length > MAX_RULE_TOKENS
  ) {
    throw new Error("Transcript cleanup rule is invalid.");
  }
  return { ...rule, sourceText, replacementText };
}

function characterLength(value: string): number {
  return Array.from(value).length;
}

function deduplicateRules(
  rules: readonly TranscriptCleanupRule[],
): TranscriptCleanupRule[] {
  const sorted = rules.slice().sort(compareRules);
  const bySource = new Map<string, TranscriptCleanupRule>();
  for (const rule of sorted) {
    const key = normalizedSource(rule.sourceText);
    if (!bySource.has(key)) bySource.set(key, rule);
  }
  return [...bySource.values()];
}

function compareRules(a: TranscriptCleanupRule, b: TranscriptCleanupRule): number {
  return (
    sourceRank(b.source) - sourceRank(a.source) ||
    b.priority - a.priority ||
    lexicalTokens(b.sourceText).length - lexicalTokens(a.sourceText).length ||
    b.sourceText.length - a.sourceText.length ||
    a.id.localeCompare(b.id)
  );
}

function matchesForRule(
  text: string,
  rule: TranscriptCleanupRule,
): TranscriptCleanupApplication[] {
  const escapedPhrase = rule.sourceText
    .split(/\s+/u)
    .map(escapeRegularExpression)
    .join("\\s+");
  const pattern = new RegExp(
    `(?<![${WORD_CHARACTER_CLASS}])${escapedPhrase}(?![${WORD_CHARACTER_CLASS}])`,
    "giu",
  );
  return [...text.matchAll(pattern)].map((match) => ({
    ruleId: rule.id,
    ruleSource: rule.source,
    sourceText: rule.sourceText,
    replacementText: rule.replacementText,
    matchedText: match[0],
    startOffset: match.index,
    endOffset: match.index + match[0].length,
  }));
}

function compareApplications(
  a: TranscriptCleanupApplication,
  b: TranscriptCleanupApplication,
): number {
  return (
    a.startOffset - b.startOffset ||
    b.endOffset - b.startOffset - (a.endOffset - a.startOffset) ||
    sourceRank(b.ruleSource) - sourceRank(a.ruleSource) ||
    a.ruleId.localeCompare(b.ruleId)
  );
}

function sourceRank(source: TranscriptCleanupRuleSource): number {
  if (source === "personal") return 3;
  if (source === "organization") return 2;
  return 1;
}

function lexicalTokens(text: string): string[] {
  return text.match(/[\p{L}\p{N}_]+(?:['’-][\p{L}\p{N}_]+)*/gu) ?? [];
}

function normalizedSource(sourceText: string): string {
  return sourceText.trim().replace(/\s+/gu, " ").toLocaleLowerCase("en-US");
}

function escapeRegularExpression(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
