#!/usr/bin/env node
// Watch probe: Walkthru AI surfaces beyond Summary. Inventory + rule drafts.
// Notes only. No live model.
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const walks = JSON.parse(readFileSync(join(here, 'walks.json'), 'utf8')).walks;

const PRODUCT_FILLER = /\b(um+|uh+|erm|ah|like|you know|kind of|sort of)\b[,\s]*/gi;
const HESITATION = /\b(um+|uh+|erm|ah|you know)\b[,\s]*/gi;
const DEVICE_RE =
  /\b(?:\d{3}[A-Za-z]-R\d+|[A-Z]{2,4}-\d+(?:-\d+)?|Door\s+\d+\.\d+|CAM-\d+|VAV-\d+|AP-\d+|SD-\d+(?:-\d+)?|FA-\d+|D-\d+)\b/gi;
const ISSUE_RE =
  /\b(?:missing|loose|noisy|broken|no power|no damage|still open|still show(?:s)? the old|cables jalados|lector s[ií])\b/gi;

function splitSentences(text) {
  return String(text || '')
    .replace(/\bRev\.\s+(?=[A-Z]\b)/g, 'Rev ')
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function productPolish(text) {
  return splitSentences(text)
    .map((s) => s.replace(PRODUCT_FILLER, ''))
    .map((s) => s.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .join(' ');
}

function polishV2(text) {
  return splitSentences(text)
    .map((s) => s.replace(HESITATION, ''))
    .map((s) => s.replace(/^like\s*,?\s+/i, ''))
    .map((s) => s.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .join(' ');
}

function askV2(transcript, question) {
  const q = String(question || '').toLowerCase();
  const sentences = splitSentences(transcript);
  const tags = [...new Set((transcript.match(DEVICE_RE) || []).map((t) => t))];
  const tagHit = tags.find((t) => q.includes(t.toLowerCase()) || q.includes(t.replace(/\s+/g, '').toLowerCase()));
  if (tagHit) {
    const hit = sentences.find((s) => s.toLowerCase().includes(tagHit.toLowerCase()));
    return { kind: 'tag', tag: tagHit, answer: hit || `Heard ${tagHit}; no sentence.` };
  }
  const namedIssue = (q.match(/\b(missing|loose|noisy|broken|open|wrong)\b/) || [])[0];
  if (namedIssue) {
    const hits = sentences.filter((s) => new RegExp(`\\b${namedIssue}\\b`, 'i').test(s));
    return { kind: 'issues', answer: hits.join(' ') || 'No issue sentence.' };
  }
  if (/\bissue/.test(q)) {
    const hits = sentences.filter((s) => ISSUE_RE.test(s));
    return { kind: 'issues', answer: hits.join(' ') || 'No issue sentence.' };
  }
  if (/\b(where|which room|floor)\b/.test(q)) {
    const hit = sentences.find((s) => /\b(level|floor|stair|penthouse)\b/i.test(s));
    return { kind: 'place', answer: hit || 'No place sentence.' };
  }
  return { kind: 'none', answer: 'No rule matched. Leave for a model.' };
}

const EXTRA = [
  {
    id: 'product-test',
    title: 'Product polish unit test',
    transcript: 'Um, we need to, we need to replace the panel. Like, send the report tomorrow.',
  },
];

const ASK = [
  { walk: 'w1', q: 'Where are we?' },
  { walk: 'w1', q: 'Where is Door 4.2?' },
  { walk: 'w1', q: 'What is loose?' },
  { walk: 'w1', q: 'D-117' },
  { walk: 'w2', q: 'CAM-12' },
  { walk: 'w2', q: 'What is noisy?' },
  { walk: 'w3', q: 'Door 4.2' },
];

const polishRows = [...walks, ...EXTRA].map((w) => {
  const product = productPolish(w.transcript);
  const v2 = polishV2(w.transcript);
  return {
    id: w.id,
    title: w.title,
    product,
    v2,
    kept_kind_of: /kind of/i.test(v2) && /kind of/i.test(w.transcript),
    product_ate_kind_of: /kind of/i.test(w.transcript) && !/kind of/i.test(product),
    kept_like_we_said: /like we said/i.test(v2),
    product_ate_like: /\blike\b/i.test(w.transcript) && !/\blike\b/i.test(product),
  };
});

const byId = Object.fromEntries(walks.map((w) => [w.id, w]));
const askRows = ASK.map((a) => ({
  ...a,
  ...askV2(byId[a.walk].transcript, a.q),
}));

const inventory = [
  {
    surface: 'Transcribe',
    job: 'transcription',
    model: 'whisper.cpp local, else gpt-transcribe → Deepgram → AssemblyAI',
    rule_equiv: 'Local whisper.cpp first (already wired). No grammar on this surface.',
    in_ui: 'yes — Transcribe on the recording',
  },
  {
    surface: 'Polish / cleaned transcript',
    job: 'transcript_cleaning',
    model: 'none — cleanTranscriptText + find/replace (Verkada, …)',
    rule_equiv: 'polish-v2: strip um/uh/you know and sentence-initial Like; keep degree “kind of loose” (#796).',
    in_ui: 'yes — the cleaned transcript is what the person reads',
  },
  {
    surface: 'Summary / action items',
    job: 'meeting_notes',
    model: 'Gemini or OpenAI json_schema or Ollama, else first-two-sentences',
    rule_equiv: 'pass-3 walk-summary.mjs (rooms, devices, issues, follow-ups anywhere).',
    in_ui: 'yes — Summary tab',
  },
  {
    surface: 'Line times / diarize',
    job: 'optional extra on transcription',
    model: 'WALKTHROUGH_OPENAI_TIMING_MODEL=on; else even-spread clocks',
    rule_equiv: 'Keep even-spread. Do not turn on diarize by default.',
    in_ui: 'yes — tapping a line jumps the recording (#793)',
  },
  {
    surface: 'TTS',
    job: 'tts',
    model: 'queued job + paid-ai-guard; server action exists',
    rule_equiv: 'No playback UI yet. Leave off. Browser speechSynthesis later, not a cloud voice.',
    in_ui: 'no speaker in the viewer',
  },
  {
    surface: 'Chat / Ask',
    job: 'none',
    model: 'none — no in-app chat',
    rule_equiv: 'ask-v2: tag / issue / place lookup in the transcript. No chat model.',
    in_ui: 'no',
  },
  {
    surface: 'Voice commands',
    job: 'none',
    model: 'none — record is ordinary audio',
    rule_equiv: 'When built, Survey grammar-v2, not a chat model.',
    in_ui: 'no',
  },
];

const report = {
  ran: new Date().toISOString(),
  live_key: false,
  inventory,
  polish: polishRows,
  ask: askRows,
};

mkdirSync(join(here, 'results'), { recursive: true });
writeFileSync(join(here, 'results/surfaces.json'), JSON.stringify(report, null, 2));

const md = [
  '# Walkthru AI surfaces beyond Summary',
  '',
  'Inventory plus rule drafts. No live model. Summary already has pass-3 `walk-summary.mjs`.',
  '',
  '| Surface | In the UI? | Model today | Rule equivalent |',
  '| --- | --- | --- | --- |',
];
for (const s of inventory) {
  md.push(`| ${s.surface} | ${s.in_ui} | ${s.model} | ${s.rule_equiv} |`);
}
md.push('', '## Polish-v2 vs product `cleanTranscriptText`', '');
md.push('| walk | product ate “kind of”? | product ate any “like”? | v2 keeps “kind of”? |');
md.push('| --- | --- | --- | --- |');
for (const r of polishRows) {
  md.push(`| ${r.id} | ${r.product_ate_kind_of} | ${r.product_ate_like} | ${r.kept_kind_of} |`);
}
md.push('', '### product-test (from `transcription.test.ts`)');
const pt = polishRows.find((r) => r.id === 'product-test');
md.push(`- product: ${pt.product}`);
md.push(`- v2: ${pt.v2}`);
md.push('', '### w1 (kind of loose / Like we said)');
const w1 = polishRows.find((r) => r.id === 'w1');
md.push(`- product: ${w1.product}`);
md.push(`- v2: ${w1.v2}`);
md.push('', '## Ask-v2 (no chat model)', '');
md.push('| walk | question | kind | answer |');
md.push('| --- | --- | --- | --- |');
for (const a of askRows) {
  md.push(`| ${a.walk} | ${a.q} | ${a.kind} | ${a.answer} |`);
}
md.push('', 'There is no Walkthru chat or Ask UI. TTS is a job without a speaker. Do not add a cloud chat; tag lookup is enough for “where is Door 4.2”. Polish-v2 is the #796 fix. Summary stays the pass-3 rule path (#794/#795).');
writeFileSync(join(here, 'results/surfaces.md'), `${md.join('\n')}\n`);
console.log(md.join('\n'));
