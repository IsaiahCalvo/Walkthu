#!/usr/bin/env node
// Probe 18: Walkthru STT hint 700-char cap + Summary 120k char cap. $0.
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const MAX_HINTS = 60;
const MAX_HINT_PROMPT_CHARS = 700;
const PREFIX = 'A site walk. Names that may come up: ';
const NOTES_PER_REQUEST = 120_000;
const NOTES_PER_DAY = 300_000;

function walkWordHints({ categories, titles }) {
  const seen = new Set();
  const out = [];
  for (const raw of [...categories, ...titles]) {
    const word = String(raw).replace(/\s+/g, ' ').trim();
    const key = word.toLowerCase();
    if (!word || !/[a-z]/i.test(word) || seen.has(key)) continue;
    seen.add(key);
    out.push(word);
    if (out.length >= MAX_HINTS) break;
  }
  return out;
}

function hintPrompt(hints) {
  if (!hints?.length) return null;
  const seen = new Set();
  const words = [];
  let length = 0;
  for (const hint of hints) {
    const word = hint.replace(/\s+/g, ' ').trim();
    const key = word.toLowerCase();
    if (!word || word.length > 60 || seen.has(key)) continue;
    if (length + word.length + 2 > MAX_HINT_PROMPT_CHARS) break;
    seen.add(key);
    words.push(word);
    length += word.length + 2;
  }
  if (!words.length) return null;
  return `${PREFIX}${words.join(', ')}.`;
}

function keptDropped(hints) {
  const prompt = hintPrompt(hints);
  const kept = [];
  if (prompt) {
    const inner = prompt.slice(PREFIX.length, -1);
    kept.push(...inner.split(', '));
  }
  const keptSet = new Set(kept.map((w) => w.toLowerCase()));
  return {
    prompt_chars: prompt ? prompt.length : 0,
    kept,
    dropped: hints.filter((h) => !keptSet.has(h.toLowerCase())),
  };
}

const categories = ['Door', 'Camera', 'VAV', 'Card Reader', 'Smoke Detector'];
const shortDoors = Array.from({ length: 54 }, (_, i) => `D-${String(101 + i)}`);
const realistic = [
  'Door 4.2',
  'D-117',
  '310H-R1409',
  'CAM-12 Level 2 East',
  'VAV-12 penthouse',
  'Von Duprin 99',
  'Lobby reader',
  'SD-110',
  'AP-3 corridor',
  'Mechanical penthouse',
  ...Array.from({ length: 40 }, (_, i) => `Door D-${200 + i} Level 2 East stair`),
];

const walks = JSON.parse(readFileSync(join(here, 'walks.json'), 'utf8')).walks;
function promptSize(transcript) {
  const lines = [
    'You are producing Zoom-style walkthrough notes for a field documentation app.',
    'BEGIN_UNTRUSTED_TRANSCRIPT_JSON',
    JSON.stringify(transcript),
    'END_UNTRUSTED_TRANSCRIPT_JSON',
  ];
  return lines.join('\n').length;
}

function speechChars(minutes, wpm = 150) {
  return Math.round(minutes * wpm * 6);
}

const shortHints = walkWordHints({ categories, titles: shortDoors });
const realHints = walkWordHints({ categories, titles: realistic });
const shortFit = keptDropped(shortHints);
const realFit = keptDropped(realHints);

const report = {
  when: new Date().toISOString(),
  spend_usd: 0,
  stt: {
    max_hints: MAX_HINTS,
    max_prompt_chars: MAX_HINT_PROMPT_CHARS,
    engines_that_get_prompt: ['openai gpt-transcribe only'],
    short_ids: { listed: shortHints.length, ...shortFit, dropped_count: shortFit.dropped.length },
    realistic_titles: { listed: realHints.length, ...realFit, dropped_count: realFit.dropped.length },
  },
  notes: {
    max_per_request: NOTES_PER_REQUEST,
    max_per_day: NOTES_PER_DAY,
    refuse_copy: 'Transcript is too long for cloud meeting notes.',
    then: 'generateMeetingIntelligence falls through to buildFallbackMeetingIntelligence (#794)',
    w1_prompt_chars: promptSize(walks[0].transcript),
    speech_15min_chars: speechChars(15),
    speech_3h_chars: speechChars(180),
    three_hour_over_request_cap: speechChars(180) > NOTES_PER_REQUEST,
    schema_kind: 'sections[].kind is a free string on OpenAI json_schema',
  },
};

const outDir = join(here, 'results');
mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, 'watch2-walkthru-payload.json'), JSON.stringify(report, null, 2));

const md = ['# Probe 18 — Walkthru STT hint cap + Summary 120k cap', ''];
md.push('Spend **$0**. Copied `walkWordHints` / `hintPrompt` / notes guard numbers. No live STT or Gemini.');
md.push('');
md.push('## OpenAI hint prompt (the only engine that gets hints — #857)');
md.push('');
md.push(`Cap **${MAX_HINT_PROMPT_CHARS}** chars of names after a 37-char prefix. List builder keeps **${MAX_HINTS}** hints (categories first).`);
md.push('');
md.push('| walk | hints listed | in the OpenAI prompt | dropped |');
md.push('| --- | --- | --- | --- |');
md.push(`| 54 short D-xxx + 5 categories | ${shortHints.length} | ${shortFit.kept.length} | ${shortFit.dropped.length}: ${shortFit.dropped.slice(0, 8).join(', ') || '—'} |`);
md.push(`| realistic long titles | ${realHints.length} | ${realFit.kept.length} | ${realFit.dropped.length}: first dropped **${realFit.dropped[0] || '—'}** |`);
md.push('');
md.push(`Realistic prompt (${realFit.prompt_chars} chars) starts: \`${(hintPrompt(realHints) || '').slice(0, 160)}…\``);
md.push('');
md.push('## Cloud Summary vs 3-hour STT cap');
md.push('');
md.push(`Per-request **${NOTES_PER_REQUEST}** chars; per-day **${NOTES_PER_DAY}**. 15 min speech ≈ **${speechChars(15)}** chars (under). 3 h at 150 wpm ≈ **${speechChars(180)}** chars (**over** 120k). A walk that used the 3-hour daily STT cap cannot get cloud notes: guard returns “Transcript is too long…”, then the Zoom fallback (#794).`);
md.push('');
md.push(`w1 prompt (tiny): ${promptSize(walks[0].transcript)} chars. OpenAI schema still has \`sections[].kind\` as a free string.`);
writeFileSync(join(outDir, 'watch2-walkthru-payload.md'), `${md.join('\n')}\n`);
console.log(md.join('\n'));
