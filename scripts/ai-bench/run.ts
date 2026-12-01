// Grades Walkthru's AI steps on the bench walk (make-walk.ts), using the
// app's own code paths (transcribeWithOpenAi, generateMeetingIntelligence),
// so a pass here is a pass in the app. A smart model grades the notes
// against the walk's known answers; the rest is scored by plain code.
//
//   OPENAI_API_KEY=... npm run bench:ai -- [--out scripts/ai-bench/out]
//     [--stt gpt-transcribe,gpt-4o-mini-transcribe] [--notes gpt-6-luna,gpt-4.1-mini]
//     [--timing on,off]
//     [--efforts none,low] [--judge gpt-6.2-sol] [--skip-stt]
//
// A full run costs about 5 cents.
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { buildEvenTranscriptCues, type TranscriptCue } from "@walkthrough/shared";
import { transcribeWithOpenAi } from "../../apps/web/src/lib/openai-transcription-provider";
import { generateMeetingIntelligence, OPENAI_TEXT_PRICES } from "../../apps/web/src/lib/meeting-intelligence-server";

type Truth = {
  durationMs: number;
  lines: Array<{ text: string; node: string | null; startMs: number; endMs: number }>;
  nodeWindows: Array<{ id: string; title: string; startMs: number; endMs: number }>;
};
type Script = {
  hints: string[];
  nodes: Array<{ id: string; title: string; category: string; facts: string[] }>;
  actionItems: Array<{ owner: string; title: string; due?: string }>;
  decisions: string[];
  openQuestions: string[];
};

const args = process.argv.slice(2);
const opt = (name: string, fallback: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : fallback;
};
const key = process.env.OPENAI_API_KEY;
if (!key) {
  console.error("Set OPENAI_API_KEY.");
  process.exit(2);
}
const here = new URL(".", import.meta.url).pathname;
const outDir = opt("out", join(here, "out"));
const script = JSON.parse(readFileSync(join(here, "walk-script.json"), "utf8")) as Script;
const truth = JSON.parse(readFileSync(join(outDir, "truth.json"), "utf8")) as Truth;
const audio = new Blob([readFileSync(join(outDir, "walk.webm"))], { type: "audio/webm" });
const list = (name: string, fallback: string) => opt(name, fallback).split(",").map((s) => s.trim()).filter(Boolean);
const noCredit = async () => async () => {};
const report: Record<string, unknown> = { at: new Date().toISOString() };

// ---------- plain-code scoring helpers ----------
const words = (text: string) => text.toLowerCase().replace(/[^a-z0-9\s-]/g, " ").split(/\s+/).filter(Boolean);
function wordErrorRate(ref: string, hyp: string): number {
  const a = words(ref);
  const b = words(hyp);
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[b.length] / Math.max(1, a.length);
}
function overlap(a: string, b: string): number {
  const set = new Set(words(a));
  const hits = words(b).filter((w) => set.has(w)).length;
  return hits / Math.max(1, Math.max(set.size, words(b).length));
}
/** For each spoken line: the transcript line that best matches it, and where that line sits in time. */
function timing(cues: TranscriptCue[]) {
  let startErr = 0;
  let rightNode = 0;
  let nodeLines = 0;
  for (const line of truth.lines) {
    const best = cues.reduce<{ cue: TranscriptCue | null; score: number }>(
      (acc, cue) => {
        const score = overlap(line.text, cue.text);
        return score > acc.score ? { cue, score } : acc;
      },
      { cue: null, score: 0 },
    );
    if (!best.cue) continue;
    startErr += Math.abs(best.cue.startMs - line.startMs);
    if (line.node) {
      nodeLines++;
      const mid = (best.cue.startMs + best.cue.endMs) / 2;
      const window = truth.nodeWindows.find((w) => mid >= w.startMs && mid <= w.endMs);
      if (window?.id === line.node) rightNode++;
    }
  }
  return {
    meanStartErrorSec: +(startErr / truth.lines.length / 1000).toFixed(1),
    linesAtRightNode: `${rightNode}/${nodeLines}`,
  };
}
const hintHits = (text: string) => {
  const lower = text.toLowerCase();
  const said = script.hints.filter((h) => truth.lines.some((l) => l.text.toLowerCase().includes(h.toLowerCase())));
  return `${said.filter((h) => lower.includes(h.toLowerCase())).length}/${said.length}`;
};

// ---------- 1. speech to words ----------
const spoken = truth.lines.map((l) => l.text).join(" ");
let bestTranscript = spoken;
if (!args.includes("--skip-stt")) {
  const rows = [];
  const timingPrice: Record<string, number> = { on: 1.7, "gpt-4o-transcribe-diarize": 1.7, off: 0 };
  for (const model of list("stt", "gpt-transcribe,gpt-4o-mini-transcribe")) {
    for (const timingModel of list("timing", "on,off")) {
    for (const withHints of [false, true]) {
      const started = Date.now();
      const out = await transcribeWithOpenAi({
        blob: audio,
        env: {
          OPENAI_API_KEY: key,
          WALKTHROUGH_OPENAI_TRANSCRIBE_MODEL: model,
          WALKTHROUGH_OPENAI_TIMING_MODEL: timingModel,
        },
        fetchImpl: fetch,
        durationMs: truth.durationMs,
        hints: withHints ? script.hints : undefined,
        holdCredit: noCredit,
      });
      if (!out.ok) {
        rows.push({ model, timingModel, hints: withHints, error: out.reason });
        continue;
      }
      const even = buildEvenTranscriptCues({ text: out.text, durationMs: truth.durationMs });
      rows.push({
        model,
        timingModel,
        hints: withHints,
        seconds: +((Date.now() - started) / 1000).toFixed(1),
        wordErrorRate: +wordErrorRate(spoken, out.text).toFixed(3),
        walkWordsRight: hintHits(out.text),
        realLineTimes: Boolean(out.segments?.length),
        speakers: [...new Set((out.segments ?? []).map((seg) => seg.speaker).filter(Boolean))].length,
        withRealTimes: out.segments?.length ? timing(out.segments) : null,
        withEvenSpread: timing(even),
        costCents: +((truth.durationMs / 60000) * ((model === "gpt-transcribe" ? 0.45 : 0.3) + (timingPrice[timingModel] ?? 2))).toFixed(2),
      });
      if (model === "gpt-transcribe" && withHints) bestTranscript = out.text;
    }
    }
  }
  report.speechToWords = rows;
  console.table(rows.map((r) => ({ ...r, withRealTimes: JSON.stringify(r.withRealTimes ?? null), withEvenSpread: JSON.stringify(r.withEvenSpread ?? null) })));
}

// ---------- 2. summary, action items, next steps ----------
async function judge(notes: unknown): Promise<Record<string, unknown>> {
  const judgeModel = opt("judge", "gpt-6.2-sol");
  const res = await fetch("https://api.openai.com/v1/responses", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model: judgeModel,
      reasoning: { effort: "medium" },
      input: [
        "You grade site-walk notes against the known answers. Be strict and literal.",
        "KNOWN ANSWERS:",
        JSON.stringify({ actionItems: script.actionItems, decisions: script.decisions, openQuestions: script.openQuestions, nodes: script.nodes.map((n) => ({ title: n.title, facts: n.facts })) }),
        "NOTES TO GRADE:",
        JSON.stringify(notes),
        "Count each known action item found (right owner counts only if the notes name one), each decision found, each open question found, and each node fact found anywhere in the notes. List every claim in the notes that the known answers do not support (invented).",
      ].join("\n"),
      text: {
        format: {
          type: "json_schema",
          name: "grade",
          schema: {
            type: "object",
            additionalProperties: false,
            properties: {
              actionItemsFound: { type: "integer" },
              ownersRight: { type: "integer" },
              decisionsFound: { type: "integer" },
              openQuestionsFound: { type: "integer" },
              nodeFactsFound: { type: "integer" },
              invented: { type: "array", items: { type: "string" } },
            },
            required: ["actionItemsFound", "ownersRight", "decisionsFound", "openQuestionsFound", "nodeFactsFound", "invented"],
          },
        },
      },
    }),
  });
  const raw = (await res.json()) as Record<string, unknown>;
  if (!res.ok) return { judgeError: JSON.stringify(raw.error ?? raw).slice(0, 200) };
  const text = (raw.output as Array<{ content?: Array<{ text?: string }> }> | undefined)
    ?.flatMap((o) => o.content ?? [])
    .find((c) => typeof c.text === "string")?.text;
  return text ? (JSON.parse(text) as Record<string, unknown>) : { judgeError: "no text" };
}

const factCount = script.nodes.reduce((n, node) => n + node.facts.length, 0);
const noteRows = [];
for (const model of list("notes", "gpt-6-luna,gpt-4.1-mini")) {
  const efforts = /^(gpt-5|gpt-6|o\d)/.test(model) ? list("efforts", "none,low") : ["-"];
  for (const effort of efforts) {
    const started = Date.now();
    const out = await generateMeetingIntelligence({
      transcript: bestTranscript,
      mode: "cloud",
      env: {
        OPENAI_API_KEY: key,
        WALKTHROUGH_CLOUD_AI_ENABLED: "true",
        WALKTHROUGH_NOTES_PROVIDER: "openai",
        WALKTHROUGH_OPENAI_NOTES_MODEL: model,
        WALKTHROUGH_OPENAI_NOTES_REASONING: effort === "-" ? undefined : effort,
      },
      fetchImpl: fetch,
      holdCredit: noCredit,
    });
    const seconds = +((Date.now() - started) / 1000).toFixed(1);
    if (out.provider !== "cloud") {
      noteRows.push({ model, effort, error: "no answer (fell back to plain notes)" });
      continue;
    }
    const usage = ((out.rawOutput as Record<string, unknown>).usage ?? {}) as Record<string, number>;
    const price = OPENAI_TEXT_PRICES[model] ?? [0, 0];
    const grade = await judge(out.insight);
    noteRows.push({
      model,
      effort,
      seconds,
      costCents: +(((usage.input_tokens ?? 0) * price[0] + (usage.output_tokens ?? 0) * price[1]) / 10_000).toFixed(3),
      actionItems: `${grade.actionItemsFound}/${script.actionItems.length}`,
      owners: `${grade.ownersRight}/${script.actionItems.length}`,
      decisions: `${grade.decisionsFound}/${script.decisions.length}`,
      openQuestions: `${grade.openQuestionsFound}/${script.openQuestions.length}`,
      nodeFacts: `${grade.nodeFactsFound}/${factCount}`,
      invented: Array.isArray(grade.invented) ? grade.invented.length : grade.judgeError,
      inventedList: grade.invented,
    });
  }
}
report.notes = noteRows;
console.table(noteRows.map(({ inventedList: _drop, ...row }) => row));

const file = join(outDir, `report-${Date.now()}.json`);
writeFileSync(file, JSON.stringify(report, null, 2));
console.log(`report: ${file}`);
