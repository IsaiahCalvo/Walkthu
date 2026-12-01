// Grades Walkthru's transcription and notes on real recordings, through the
// app's own code (transcribeWithOpenAi, generateMeetingIntelligence).
//
//   OPENAI_API_KEY=... npm run bench:ai:real -- <audio> [--truth words.json] [--hints "a,b"] [--judge gpt-6.2-sol]
//     [--diarized saved.sse]
//
// The app runs the timing pass only on recordings up to 5 minutes. For a
// longer one, save the diarize model's streamed answer first and pass it as
// --diarized; the words still come from the app's own call:
//   curl -N https://api.openai.com/v1/audio/transcriptions -H "Authorization: Bearer $OPENAI_API_KEY" \
//     -F file=@walk.webm -F model=gpt-4o-transcribe-diarize -F response_format=diarized_json \
//     -F chunking_strategy=auto -F stream=true > saved.sse
//
// Every run saves the app's words as <audio>.words.txt. To re-score a change
// to the line join for free (no key, no calls), pass those words back with
// the saved diarize answer and an answer key:
//   npm run bench:ai:real -- <audio> --words saved.words.txt --diarized saved.sse --truth key.json --no-notes
//
// With --truth (every word's time and speaker, as ami-truth.mjs writes), plain
// code scores word errors, line times and speakers. Without it, line times are
// spot-checked: a few lines' clips are cut at the times given and transcribed
// again, and the score is how many of the line's words come back. Notes are
// graded by a smart model against the transcript itself.
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { buildEvenTranscriptCues } from "@walkthrough/shared";
import {
  alignWordsToTimes,
  timedSegments,
  transcribeWithOpenAi,
  type TimedTranscriptSegment,
} from "../../apps/web/src/lib/openai-transcription-provider";
import { generateMeetingIntelligence } from "../../apps/web/src/lib/meeting-intelligence-server";

type TruthWord = { startMs: number; endMs: number; speaker: string; text: string };
type Line = TimedTranscriptSegment;

const args = process.argv.slice(2);
const opt = (name: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
};
const audioPath = args.find((a, i) => !a.startsWith("--") && !args[i - 1]?.startsWith("--"));
const key = process.env.OPENAI_API_KEY ?? "";
const offline = Boolean(opt("words") && opt("diarized") && opt("truth") && args.includes("--no-notes"));
if ((!key && !offline) || !audioPath) {
  console.error("usage: OPENAI_API_KEY=... real-audio.ts <audio> [--truth words.json]");
  process.exit(2);
}
const truth = opt("truth") ? (JSON.parse(readFileSync(opt("truth")!, "utf8")).words as TruthWord[]) : null;
const hints = opt("hints")?.split(",").map((s) => s.trim()).filter(Boolean);
const noCredit = async () => async () => {};
const work = mkdtempSync(join(tmpdir(), "real-audio-"));

// Small mono Opus keeps an hour under OpenAI's 25 MB.
const audioFile = join(work, "audio.webm");
execFileSync("ffmpeg", ["-v", "error", "-y", "-i", audioPath, "-ac", "1", "-ar", "16000", "-c:a", "libopus", "-b:a", "24k", audioFile]);
const durationMs = Math.round(
  Number(execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", audioFile]).toString()) * 1000,
);
const audio = new Blob([readFileSync(audioFile)], { type: "audio/webm" });

const norm = (w: string) => w.toLowerCase().replace(/[^a-z0-9]/g, "");
const toWords = (text: string) => text.split(/\s+/).map(norm).filter(Boolean);

/** Lines a word-for-word alignment to the answer key: word errors, times, speakers. */
function scoreWithTruth(lines: Line[], ref: TruthWord[]) {
  const hyp: Array<{ key: string; line: number }> = [];
  lines.forEach((line, index) => toWords(line.text).forEach((key) => hyp.push({ key, line: index })));
  const refKeys = ref.map((w) => norm(w.text));
  const n = hyp.length;
  const m = refKeys.length;
  const back = new Uint8Array((n + 1) * (m + 1)); // 0 match/sub, 1 skip hyp, 2 skip ref
  let prev = new Uint32Array(m + 1).map((_, j) => j);
  for (let j = 1; j <= m; j++) back[j] = 2;
  for (let i = 1; i <= n; i++) {
    const cur = new Uint32Array(m + 1);
    cur[0] = i;
    back[i * (m + 1)] = 1;
    for (let j = 1; j <= m; j++) {
      const sub = prev[j - 1] + (hyp[i - 1].key === refKeys[j - 1] ? 0 : 1);
      const del = prev[j] + 1;
      const ins = cur[j - 1] + 1;
      if (sub <= del && sub <= ins) cur[j] = sub;
      else if (del <= ins) {
        cur[j] = del;
        back[i * (m + 1) + j] = 1;
      } else {
        cur[j] = ins;
        back[i * (m + 1) + j] = 2;
      }
    }
    prev = cur;
  }
  const edits = prev[m];
  const pairs: Array<[number, number]> = [];
  for (let i = n, j = m; i > 0 || j > 0; ) {
    const step = i > 0 && j > 0 ? back[i * (m + 1) + j] : i > 0 ? 1 : 2;
    if (step === 0) {
      if (hyp[i - 1].key === refKeys[j - 1]) pairs.push([i - 1, j - 1]);
      i--;
      j--;
    } else if (step === 1) i--;
    else j--;
  }
  let inWindow = 0;
  const firstStartErr = new Map<number, number>();
  const counts = new Map<string, Map<string, number>>();
  for (const [h, r] of pairs) {
    const line = lines[hyp[h].line];
    const word = ref[r];
    if (word.startMs >= line.startMs - 1000 && word.startMs <= line.endMs + 1000) inWindow++;
    firstStartErr.set(hyp[h].line, Math.abs(line.startMs - word.startMs));
    if (line.speaker) {
      const row = counts.get(line.speaker) ?? new Map<string, number>();
      row.set(word.speaker, (row.get(word.speaker) ?? 0) + 1);
      counts.set(line.speaker, row);
    }
  }
  let speakerRight = 0;
  let speakerTotal = 0;
  for (const row of counts.values()) {
    const values = [...row.values()];
    speakerRight += Math.max(...values);
    speakerTotal += values.reduce((a, b) => a + b, 0);
  }
  const errs = [...firstStartErr.values()];
  return {
    wordErrorRate: +(edits / Math.max(1, m)).toFixed(3),
    wordsInRightTime: `${((inWindow / Math.max(1, pairs.length)) * 100).toFixed(0)}%`,
    lineStartOffSec: +(errs.reduce((a, b) => a + b, 0) / Math.max(1, errs.length) / 1000).toFixed(1),
    speakersFound: `${counts.size} of ${new Set(ref.map((w) => w.speaker)).size}`,
    wordsRightSpeaker: speakerTotal ? `${((speakerRight / speakerTotal) * 100).toFixed(0)}%` : "-",
  };
}

async function plainTranscribe(file: string): Promise<string> {
  const form = new FormData();
  form.append("file", new Blob([readFileSync(file)], { type: "audio/webm" }), "clip.webm");
  form.append("model", "gpt-transcribe");
  const res = await fetch("https://api.openai.com/v1/audio/transcriptions", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}` },
    body: form,
  });
  const raw = (await res.json()) as { text?: string };
  return raw.text ?? "";
}

/** No answer key: cut 8 lines' clips at their stated times and see how many of their words come back. */
async function spotCheck(lines: Line[]) {
  const pool = lines.filter((l) => toWords(l.text).length >= 4);
  const picks = Array.from({ length: Math.min(8, pool.length) }, (_, i) => pool[Math.floor((i * pool.length) / Math.min(8, pool.length))]);
  let total = 0;
  for (const [i, line] of picks.entries()) {
    const start = Math.max(0, line.startMs / 1000 - 0.5);
    const length = Math.min(30, (line.endMs - line.startMs) / 1000 + 1);
    const clip = join(work, `clip-${i}.webm`);
    execFileSync("ffmpeg", ["-v", "error", "-y", "-ss", String(start), "-t", String(length), "-i", audioFile, "-c:a", "libopus", "-b:a", "24k", clip]);
    const heard = new Set(toWords(await plainTranscribe(clip)));
    const said = toWords(line.text);
    total += said.filter((w) => heard.has(w)).length / said.length;
  }
  return { lineWordsHeardAtStatedTime: `${((total / Math.max(1, picks.length)) * 100).toFixed(0)}%`, linesChecked: picks.length };
}

async function judgeNotes(transcript: string, notes: unknown) {
  const res = await fetch("https://api.openai.com/v1/responses", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model: opt("judge") ?? "gpt-6.2-sol",
      reasoning: { effort: "medium" },
      input: [
        "You grade meeting or site-walk notes against the transcript they came from. Be strict and literal.",
        "First list, from the TRANSCRIPT alone, every real action item (with owner if said), decision and open question.",
        "Then count how many of each the NOTES caught, how many action-item owners the notes got right, and list every claim in the notes the transcript does not support.",
        "TRANSCRIPT:",
        transcript,
        "NOTES:",
        JSON.stringify(notes),
      ].join("\n"),
      text: {
        format: {
          type: "json_schema",
          name: "grade",
          schema: {
            type: "object",
            additionalProperties: false,
            properties: {
              actionItems: { type: "integer" }, actionItemsCaught: { type: "integer" },
              ownersNamed: { type: "integer" }, ownersRight: { type: "integer" },
              decisions: { type: "integer" }, decisionsCaught: { type: "integer" },
              openQuestions: { type: "integer" }, openQuestionsCaught: { type: "integer" },
              invented: { type: "array", items: { type: "string" } },
            },
            required: ["actionItems", "actionItemsCaught", "ownersNamed", "ownersRight", "decisions", "decisionsCaught", "openQuestions", "openQuestionsCaught", "invented"],
          },
        },
      },
    }),
  });
  const raw = (await res.json()) as Record<string, unknown>;
  const text = (raw.output as Array<{ content?: Array<{ text?: string }> }> | undefined)
    ?.flatMap((o) => o.content ?? [])
    .find((c) => typeof c.text === "string")?.text;
  return text ? (JSON.parse(text) as Record<string, number | string[]>) : { judgeError: JSON.stringify(raw.error ?? raw).slice(0, 200) };
}

// ---------- run ----------
const started = Date.now();
const out = opt("words")
  ? ({ ok: true, text: readFileSync(opt("words")!, "utf8"), segments: [] } as const)
  : await transcribeWithOpenAi({
  blob: audio,
  env: { OPENAI_API_KEY: key, WALKTHROUGH_OPENAI_TIMING_MODEL: opt("diarized") ? "off" : "on" },
  fetchImpl: fetch,
  durationMs,
  hints,
  holdCredit: noCredit,
});
if (!out.ok) {
  console.error(`transcription failed: ${"reason" in out ? out.reason : ""}`);
  process.exit(1);
}
const seconds = +((Date.now() - started) / 1000).toFixed(0);
if (!opt("words")) writeFileSync(`${audioPath}.words.txt`, out.text);
function savedSegments(file: string): Line[] {
  const raw = readFileSync(file, "utf8");
  const segments = raw.trimStart().startsWith("{")
    ? (JSON.parse(raw).segments ?? [])
    : raw
        .split("\n")
        .filter((l) => l.startsWith("data: {"))
        .map((l) => JSON.parse(l.slice(6)))
        .filter((e) => e.type === "transcript.text.segment");
  return timedSegments({ segments });
}
const timed: Line[] = opt("diarized")
  ? alignWordsToTimes(out.text, savedSegments(opt("diarized")!))
  : ((out.segments ?? []) as Line[]);
const even: Line[] = buildEvenTranscriptCues({ text: out.text, durationMs });
const minutes = durationMs / 60000;
const times = {
  audio: basename(audioPath),
  minutes: +minutes.toFixed(1),
  secondsToTranscribe: seconds,
  lines: timed.length,
  longestLineSeconds: +(Math.max(0, ...timed.map((l) => l.endMs - l.startMs)) / 1000).toFixed(1),
  speakerLabels: new Set(timed.map((l) => l.speaker).filter(Boolean)).size,
  withTimingPass: truth ? scoreWithTruth(timed, truth) : await spotCheck(timed),
  evenSpread: truth ? scoreWithTruth(even, truth) : await spotCheck(even),
  centsTranscribe: +(minutes * 0.45).toFixed(1),
  centsTimingPass: +(minutes * 1.7).toFixed(1),
};
console.log(JSON.stringify(times, null, 2));

const labelled = timed.length
  ? timed.map((l) => `${l.speaker ? `Speaker ${l.speaker}: ` : ""}${l.text}`).join("\n")
  : out.text;
const notesEnv = {
  OPENAI_API_KEY: key,
  WALKTHROUGH_CLOUD_AI_ENABLED: "true",
  WALKTHROUGH_NOTES_PROVIDER: "openai",
  WALKTHROUGH_OPENAI_NOTES_MODEL: "gpt-6-luna",
  WALKTHROUGH_OPENAI_NOTES_REASONING: "none",
};
const notes: Record<string, unknown> = {};
const notesRuns = args.includes("--no-notes") ? [] : ([["plain text", out.text], ["with speaker labels", labelled]] as const);
for (const [name, transcript] of notesRuns) {
  const result = await generateMeetingIntelligence({ transcript, mode: "cloud", env: notesEnv, fetchImpl: fetch, holdCredit: noCredit });
  notes[name] = result.provider === "cloud" ? await judgeNotes(labelled, result.insight) : { error: "no cloud answer" };
}
console.log(JSON.stringify(notes, null, 2));
const file = `${audioPath}.report-${Date.now()}.json`;
writeFileSync(file, JSON.stringify({ times, notes, transcript: labelled }, null, 2));
console.log(`report: ${file}`);
