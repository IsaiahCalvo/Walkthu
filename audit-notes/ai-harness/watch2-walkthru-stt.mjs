#!/usr/bin/env node
// Watch 2 probe 7: Walkthru STT hints vs construction IDs / units / brands.
// Notes only. Spend $0. Copies walkWordHints + hintPrompt (no product import).
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const MAX_HINTS = 60;
const MAX_HINT_PROMPT_CHARS = 700;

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
  return `A site walk. Names that may come up: ${words.join(', ')}.`;
}

const typicalWalk = {
  categories: ['Door', 'Cameras', 'Access points', 'Fire alarm'],
  titles: [
    'D-117', 'D-118', 'Door 4.2', '310H-R1409', 'CAM-12', 'IDF-2',
    '117', '4.2', '12', 'Room 12', 'Von Duprin 99', 'Lobby',
  ],
};

const kept = walkWordHints(typicalWalk);
const dropped = typicalWalk.titles.filter((t) => !kept.includes(t) && !typicalWalk.categories.includes(t));
const prompt = hintPrompt(kept);
const withBrands = hintPrompt([
  ...kept,
  'Von Duprin', 'Schlage', 'HID', 'Axis', 'Notifier', 'LCN', 'Bosch', 'Assa Abloy', 'Sargent', 'EMT',
]);

const engines = [
  { engine: 'OpenAI gpt-transcribe', gets_hints: true, how: 'FormData prompt, 700 char cap' },
  { engine: 'Deepgram nova-3', gets_hints: false, how: 'listen POST body is raw audio only; input.hints unused' },
  { engine: 'AssemblyAI universal-2', gets_hints: false, how: 'transcript JSON has no word_boost / prompt; input.hints unused' },
  { engine: 'local whisper.cpp', gets_hints: false, how: 'worker sets hints=[] when mode=offline; CLI buildWhisperArgs has no --prompt' },
];

const report = {
  spend_usd: 0,
  typical_walk: typicalWalk,
  kept,
  dropped_no_letter: dropped,
  product_prompt: prompt,
  product_prompt_chars: prompt?.length || 0,
  brand_extended_prompt: withBrands,
  engines,
  gaps: [
    'Bare room numbers 117 / 4.2 / 12 are dropped (must contain a letter).',
    'Manufacturer names only if they are already a Node title (Von Duprin 99 kept; Schlage never added).',
    'Units (feet, volt, EMT) never appear unless a title has them.',
    'Deepgram + AssemblyAI + local whisper ignore the walk word list. Only OpenAI gets it.',
    'Offline / auto-fallback whisper is explicitly hints=[].',
  ],
};

const outDir = join(here, 'results');
mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, 'watch2-walkthru-stt.json'), JSON.stringify(report, null, 2));
const md = [
  '# Watch 2 — Walkthru STT robustness (hints)',
  '',
  'Spend **$0**. No live STT. Product functions `walkWordHints` + `hintPrompt` run on a typical walk.',
  '',
  '## What the walk would send',
  '',
  `Categories + titles: ${[...typicalWalk.categories, ...typicalWalk.titles].join(', ')}`,
  '',
  `**Kept (${kept.length}):** ${kept.join(', ')}`,
  '',
  `**Dropped (no letter):** ${dropped.join(', ') || '(none)'}`,
  '',
  `Product prompt (${prompt?.length || 0} chars):`,
  '',
  '```',
  prompt,
  '```',
  '',
  '## Engines',
  '',
  '| Engine | Gets walk hints? |',
  '| --- | --- |',
];
for (const e of engines) md.push(`| ${e.engine} | ${e.gets_hints ? 'yes' : '**no**'} — ${e.how} |`);
md.push('');
md.push('## Gaps');
md.push('');
for (const g of report.gaps) md.push(`- ${g}`);
md.push('');
md.push('Same manufacturer gap as Survey #2205, plus three engines that never see the list.');
writeFileSync(join(outDir, 'watch2-walkthru-stt.md'), `${md.join('\n')}\n`);

const html = `<!doctype html>
<meta charset="utf-8">
<title>Audit-AI watch 2 — Walkthru STT hints</title>
<style>
  body { font: 16px/1.4 system-ui, sans-serif; max-width: 1100px; margin: 24px auto; color: #111; }
  table { border-collapse: collapse; width: 100%; }
  th, td { border: 1px solid #ccc; padding: 6px 8px; text-align: left; font-size: 13px; }
  th { background: #f4f4f4; }
  .bad { color: #b00; font-weight: 600; }
</style>
<h1>Walkthru STT hints</h1>
<p>Dropped bare numbers: <b>${dropped.join(', ')}</b>. Deepgram, AssemblyAI, and local whisper do not get the prompt.</p>
<table>
  <tr><th>Engine</th><th>Hints?</th></tr>
  ${engines.map((e) => `<tr><td>${e.engine}</td><td class="${e.gets_hints ? '' : 'bad'}">${e.gets_hints ? 'yes' : 'no'}</td></tr>`).join('\n  ')}
</table>
`;
writeFileSync(join(outDir, 'watch2-walkthru-stt.html'), html);
console.log(JSON.stringify({ kept, dropped, engines: engines.map((e) => [e.engine, e.gets_hints]) }, null, 2));
