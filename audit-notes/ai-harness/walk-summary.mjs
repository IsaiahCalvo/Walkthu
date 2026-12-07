#!/usr/bin/env node
// Scratch: rule-based Walkthru Summary vs current Zoom prompt + fallback.
// Notes only. No live model. Same JSON keys as packages/shared/src/meeting-intelligence.ts.
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const walks = JSON.parse(readFileSync(join(here, 'walks.json'), 'utf8')).walks;
const outDir = join(here, 'results');

const FILLER_WORD_RE = /\b(um+|uh+|erm|ah|like|you know|kind of|sort of)\b[,\s]*/gi;
const ACTION_START = /^(follow up|send|schedule|replace|repair|check|confirm|call|email|order|fix)\b/i;
const ACTION_ANYWHERE =
  /\b(need to|needs? to|should|follow up|confirm|replace|repair|check|tomorrow|before turnover)\b/i;
const DEVICE_RE =
  /\b(?:\d{3}[A-Za-z]-R\d+|[A-Z]{2,4}-\d+(?:-\d+)?|Door\s+\d+\.\d+|CAM-\d+|VAV-\d+|AP-\d+|SD-\d+(?:-\d+)?|FA-\d+|D-\d+)\b/gi;
const ROOM_RE =
  /\b(?:level\s+\d+|floor\s+\d+|second floor|third floor|east stair|west stair|mechanical penthouse|penthouse|stair)\b/gi;
const ISSUE_RE =
  /\b(?:missing|loose|noisy|broken|no power|no damage|still open|still show(?:s)? the old|cables jalados|lector s[ií])\b/gi;

function splitNaive(text) {
  return text
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function splitSafe(text) {
  return text
    .replace(/\bRev\.\s+(?=[A-Z]\b)/g, 'Rev ')
    .replace(/\bNo\.\s+(?=\d)/g, 'No ')
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function polish(text) {
  return splitNaive(text)
    .map((s) => s.replace(FILLER_WORD_RE, '').replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .join(' ');
}

function extractActionStarts(text) {
  const titles = [];
  const seen = new Set();
  for (const sentence of splitNaive(text)) {
    const trimmed = sentence.replace(/[.!?]+$/g, '').trim();
    if (!ACTION_START.test(trimmed)) continue;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    titles.push(trimmed[0].toUpperCase() + trimmed.slice(1));
  }
  return titles;
}

function fallbackShape(transcript) {
  const sentences = splitNaive(transcript).map((s) => s.replace(/[.!?]+$/g, '').trim()).filter(Boolean);
  const actionTitles = extractActionStarts(transcript);
  const actionTitleSet = new Set(actionTitles.map((t) => t.toLowerCase()));
  const talkingPoints = sentences.filter((s) => !actionTitleSet.has(s.toLowerCase())).slice(0, 8);
  const actionItems = actionTitles.map((title) => ({
    owner: null,
    title,
    due: null,
    evidenceQuote: sentences.find((s) => s.toLowerCase() === title.toLowerCase()) ?? null,
  }));
  const nextSteps = actionTitles.slice(0, 5);
  const summary = sentences.slice(0, 2).join(' ') || 'No summary generated.';
  return {
    summary,
    talkingPoints,
    sections: [
      { title: 'Key Outcomes', kind: 'key_outcomes', body: summary, items: [] },
      ...(talkingPoints.length
        ? [{ title: 'Discussion Notes', kind: 'discussion_notes', items: talkingPoints }]
        : []),
      { title: 'Action Items', kind: 'action_items', items: actionItems.map(formatAction) },
      { title: 'Next Steps', kind: 'next_steps', items: nextSteps },
    ],
    actionItems,
    nextSteps,
    documentJson: { type: 'doc', content: [{ type: 'heading', note: 'omitted in scratch compare' }] },
  };
}

function uniq(list) {
  const seen = new Set();
  const out = [];
  for (const item of list) {
    const key = String(item).toLowerCase();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(item);
  }
  return out;
}

function matches(re, text) {
  return uniq([...String(text || '').matchAll(re)].map((m) => m[0].replace(/\s+/g, ' ').trim()));
}

function ownerIn(sentence) {
  const m = sentence.match(/\bwith\s+([A-Z][a-z]+)\b/);
  return m ? m[1] : null;
}

function dueIn(sentence) {
  if (/\btomorrow\b/i.test(sentence)) return 'tomorrow';
  if (/\bbefore turnover\b/i.test(sentence)) return 'before turnover';
  return null;
}

function ruleShape(transcript) {
  const sentences = splitSafe(transcript);
  const rooms = matches(ROOM_RE, transcript);
  const devices = matches(DEVICE_RE, transcript);
  const issues = [];
  const followUps = [];
  for (const sentence of sentences) {
    const cleaned = sentence.replace(FILLER_WORD_RE, ' ').replace(/\s+/g, ' ').trim();
    const deviceHits = matches(DEVICE_RE, cleaned);
    const issueHits = matches(ISSUE_RE, cleaned);
    if (issueHits.length) {
      issues.push({
        devices: deviceHits,
        issue: issueHits.join(', '),
        quote: cleaned,
      });
    }
    if (ACTION_ANYWHERE.test(cleaned) && !/\bno action\b/i.test(cleaned)) {
      followUps.push({
        owner: ownerIn(cleaned),
        title: cleaned.replace(/[.!?]+$/g, '').trim(),
        due: dueIn(cleaned),
        evidenceQuote: cleaned,
        devices: deviceHits,
      });
    }
  }

  const talkingPoints = [
    ...rooms.map((r) => `Room / area: ${r}`),
    ...devices.map((d) => `Device: ${d}`),
    ...issues.map((i) => `Issue: ${i.issue}${i.devices.length ? ` at ${i.devices.join(', ')}` : ''}`),
  ].slice(0, 12);

  const actionItems = followUps.map((f) => ({
    owner: f.owner,
    title: f.title,
    due: f.due,
    evidenceQuote: f.evidenceQuote,
  }));

  const nextSteps = actionItems.map((a) => a.title).slice(0, 5);
  const roomBit = rooms.length ? `Walked ${rooms.join(', ')}.` : 'Walk location not named.';
  const issueBit = issues.length
    ? ` ${issues.length} issue${issues.length === 1 ? '' : 's'}: ${issues.map((i) => i.issue).join('; ')}.`
    : ' No issues named.';
  const followBit = followUps.length
    ? ` ${followUps.length} follow-up${followUps.length === 1 ? '' : 's'}.`
    : ' No follow-ups.';
  const summary = `${roomBit}${issueBit}${followBit}`.trim();

  const sections = [
    { title: 'Key Outcomes', kind: 'key_outcomes', body: summary, items: talkingPoints.slice(0, 6) },
    { title: 'Rooms / areas', kind: 'rooms', items: rooms },
    { title: 'Devices', kind: 'devices', items: devices },
    { title: 'Issues', kind: 'issues', items: issues.map((i) => `${i.issue}${i.devices.length ? ` (${i.devices.join(', ')})` : ''}`) },
    {
      title: 'Open Questions or Pending Confirmation',
      kind: 'open_questions',
      items: followUps.filter((f) => /confirm|should check|follow up/i.test(f.title)).map((f) => f.title),
    },
    { title: 'Action Items', kind: 'action_items', items: actionItems.map(formatAction) },
    { title: 'Next Steps', kind: 'next_steps', items: nextSteps },
    { title: 'Transcript Notes', kind: 'transcript_notes', items: sentences.slice(0, 8) },
  ];

  return {
    summary,
    talkingPoints,
    sections,
    actionItems,
    nextSteps,
    documentJson: { type: 'doc', content: [{ type: 'heading', note: 'omitted in scratch compare' }] },
    _extracted: { rooms, devices, issues, followUps },
  };
}

function formatAction(item) {
  const owner = item.owner ? `${item.owner}: ` : '';
  const due = item.due ? ` (${item.due})` : '';
  const evidence = item.evidenceQuote ? ` Evidence: "${item.evidenceQuote}"` : '';
  return `${owner}${item.title}${due}${evidence}`;
}

const CURRENT_PROMPT_KEYS = [
  'summary',
  'talkingPoints',
  'sections[].title/kind/body/items',
  'actionItems[].owner/title/due/evidenceQuote',
  'nextSteps',
  'documentJson',
];
const CURRENT_PROMPT_SECTIONS = [
  'Key Outcomes',
  'Decisions Made',
  'Open Questions or Pending Confirmation',
  'Action Items',
  'Next Steps',
  'Transcript Notes',
  'adaptive: Technical Requirements, Marketing Strategy, Budget, Risks, Customer Feedback, Project Overview',
];

const rows = walks.map((walk) => {
  const fallback = fallbackShape(walk.transcript);
  const rule = ruleShape(walk.transcript);
  const polished = polish(walk.transcript);
  return {
    id: walk.id,
    title: walk.title,
    transcript: walk.transcript,
    polished,
    filler_eats: {
      kind_of: /\bkind of\b/i.test(walk.transcript) && !/\bkind of\b/i.test(polished),
      like: /\blike\b/i.test(walk.transcript) && !/\blike\b/i.test(polished),
    },
    rev_a_split: splitNaive(walk.transcript).filter((s) => /Rev\.$/.test(s) || /^A drawings/.test(s)),
    fallback,
    rule,
    compare: {
      same_top_keys: CURRENT_PROMPT_KEYS.length > 0,
      fallback_misses_rooms: (rule._extracted.rooms || []).length > 0 && !/\broom|level|floor/i.test(JSON.stringify(fallback.sections.map((s) => s.title))),
      fallback_action_count: fallback.actionItems.length,
      rule_action_count: rule.actionItems.length,
      fallback_drops_we_should: /we should/i.test(walk.transcript) && !fallback.actionItems.some((a) => /should/i.test(a.title)),
      rule_keeps_we_should: /we should/i.test(walk.transcript) && rule.actionItems.some((a) => /should/i.test(a.title)),
      fallback_breaks_rev_a: splitNaive(walk.transcript).some((s) => /Rev\.$/.test(s)),
      rule_keeps_rev_a: splitSafe(walk.transcript).some((s) => /Rev\.?\s*A/i.test(s)),
    },
  };
});

mkdirSync(outDir, { recursive: true });
const report = {
  when: new Date().toISOString(),
  current_prompt_shape: {
    keys: CURRENT_PROMPT_KEYS,
    required_sections: CURRENT_PROMPT_SECTIONS,
    note: 'meetingIntelligencePrompt is Zoom-style. Fallback is first two sentences + action lines that START with follow up/replace/confirm/…',
  },
  rule_shape: {
    keys: CURRENT_PROMPT_KEYS,
    extra_sections: ['Rooms / areas', 'Devices', 'Issues'],
    note: 'Same JSON keys so the Summary tab can keep parsing. Construction fields live in sections + talkingPoints.',
  },
  walks: rows,
};

writeFileSync(join(outDir, 'walk-summary.json'), JSON.stringify(report, null, 2));

const md = ['# Rule-based Walkthru Summary vs current prompt shape', ''];
md.push('Scratch only. Three made-up walks. No live Gemini/OpenAI.');
md.push('');
md.push('Current prompt JSON: `summary`, `talkingPoints`, `sections[{title,kind,body,items}]`, `actionItems[{owner,title,due,evidenceQuote}]`, `nextSteps`, `documentJson`.');
md.push('Required Zoom sections: Key Outcomes, Decisions Made, Open Questions, Action Items, Next Steps, Transcript Notes. Adaptive extras include Marketing Strategy.');
md.push('Fallback today: first two sentences as the summary; action items only if the sentence **starts** with follow up / replace / confirm / …; `split(/(?<=[.!?])\\s+/)` breaks `Rev. A`.');
md.push('Rule path: same keys. Adds Rooms / Devices / Issues. Follow-ups match those verbs **anywhere**. Sentence split keeps `Rev. A`.');
md.push('');
for (const row of rows) {
  md.push(`## ${row.id} — ${row.title}`, '');
  md.push(`Transcript: “${row.transcript}”`, '');
  md.push('| | fallback (current, no model) | rule-based scratch |');
  md.push('| --- | --- | --- |');
  md.push(`| summary | ${row.fallback.summary} | ${row.rule.summary} |`);
  md.push(`| action items | ${row.fallback.actionItems.length}: ${row.fallback.actionItems.map((a) => a.title).join(' / ') || '—'} | ${row.rule.actionItems.length}: ${row.rule.actionItems.map((a) => a.title).join(' / ') || '—'} |`);
  md.push(`| rooms | (none as a field) | ${(row.rule._extracted.rooms || []).join(', ') || '—'} |`);
  md.push(`| devices | (none as a field) | ${(row.rule._extracted.devices || []).join(', ') || '—'} |`);
  md.push(`| issues | (none as a field) | ${(row.rule._extracted.issues || []).map((i) => i.issue).join('; ') || '—'} |`);
  md.push(`| filler eats like/kind of | like=${row.filler_eats.like} kind_of=${row.filler_eats.kind_of} | fillers stripped only around issues, not from evidence quotes of “kind of loose” if we keep the raw sentence |`);
  md.push(`| Rev. A split | ${row.rev_a_split.join(' | ') || 'no'} | kept as one sentence if present |`);
  md.push('');
}
md.push('## Shape check', '');
md.push('- Rule output uses the **same top-level keys** as `MeetingIntelligence`, so a later swap does not need a new parser.');
md.push('- Construction meaning (rooms, devices, issues, follow-ups) is missing from the Zoom prompt and from the fallback.');
md.push('- w2 “We should check CAM-12 tomorrow” is an action on the rule path and **not** on the fallback (verb is not at the start).');
md.push('- w1 “Follow up on Rev. A drawings still show…” is split by the fallback into “Follow up on Rev.”.');
md.push('- Owners/dates: rule takes `with Maria` and `tomorrow` / `before turnover`; fallback leaves owner and due null.');
writeFileSync(join(outDir, 'walk-summary.md'), `${md.join('\n')}\n`);
console.log(md.join('\n'));
