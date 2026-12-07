#!/usr/bin/env node
// Score product fallback vs rule extractor on 3 made-up walks. No live model.
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const here = dirname(fileURLToPath(import.meta.url));
spawnSync(process.execPath, [join(here, 'walk-summary.mjs')], { stdio: 'inherit' });
const report = JSON.parse(readFileSync(join(here, 'results', 'walk-summary.json'), 'utf8'));

const gold = {
  w1: {
    ids: ['Door 4.2', '310H-R1409', 'D-117'],
    rooms: ['level 2', 'east stair'],
    actions: [
      { key: 'replace lock', needles: [/replace the lock/i] },
      { key: 'confirm power D-117', needles: [/confirm power at door d-117/i] },
      { key: 'closer before turnover', needles: [/closer before turnover|needs a closer/i] },
    ],
    owners: ['Maria'],
    dues: ['tomorrow', 'before turnover'],
  },
  w2: {
    ids: ['CAM-12', 'VAV-12', 'AP-3', 'D-118'],
    rooms: ['second floor', 'floor 2', 'mechanical penthouse'],
    actions: [
      { key: 'check CAM-12 tomorrow', needles: [/check cam-12/i] },
      { key: 'follow up Rev. A', needles: [/follow up on rev/i] },
    ],
    owners: [],
    dues: ['tomorrow'],
  },
  w3: {
    ids: ['D-117', 'Door 4.2'],
    rooms: ['third floor'],
    actions: [
      { key: 'replace lock Door 4.2', needles: [/replace the lock/i] },
      { key: 'confirm power D-117', needles: [/confirm power at door d-117/i] },
    ],
    owners: [],
    dues: [],
  },
};

function hitNeedles(text, needles) {
  return needles.some((re) => re.test(text));
}

function structuredText(side) {
  const devices = (side._extracted?.devices || []).join(' ');
  const rooms = (side._extracted?.rooms || []).join(' ');
  const actionTitles = (side.actionItems || []).map((a) => a.title).join(' ');
  return `${devices} ${rooms} ${actionTitles}`.toLowerCase();
}

function scoreSide(walkId, side) {
  const g = gold[walkId];
  const structured = structuredText(side);
  const actionBlob = JSON.stringify(side.actionItems || []);
  const idHits = g.ids.filter((id) => structured.includes(id.toLowerCase()));
  const roomHits = g.rooms.filter((r) => structured.includes(r.toLowerCase()));
  const actionHits = g.actions.filter((a) => hitNeedles(actionBlob, a.needles)).map((a) => a.key);
  const ownerHits = g.owners.filter((o) =>
    (side.actionItems || []).some((it) => (it.owner || '').toLowerCase() === o.toLowerCase()),
  );
  const dueHits = g.dues.filter((d) =>
    (side.actionItems || []).some((it) => String(it.due || '').toLowerCase() === d.toLowerCase()),
  );
  return {
    ids: { hit: idHits, miss: g.ids.filter((x) => !idHits.includes(x)), n: g.ids.length },
    rooms: { hit: roomHits, miss: g.rooms.filter((x) => !roomHits.includes(x)), n: g.rooms.length },
    actions: { hit: actionHits, miss: g.actions.map((a) => a.key).filter((k) => !actionHits.includes(k)), n: g.actions.length },
    owners: { hit: ownerHits, miss: g.owners.filter((x) => !ownerHits.includes(x)), n: g.owners.length },
    dues: { hit: dueHits, miss: g.dues.filter((x) => !dueHits.includes(x)), n: g.dues.length },
  };
}

function pct(hit, n) {
  if (!n) return 'n/a';
  return `${hit}/${n} (${Math.round((100 * hit) / n)}%)`;
}

const walks = report.walks.map((row) => {
  const fallback = scoreSide(row.id, row.fallback);
  const rule = scoreSide(row.id, row.rule);
  return {
    id: row.id,
    title: row.title,
    transcript: row.transcript,
    fallback_actions: row.fallback.actionItems,
    rule_actions: row.rule.actionItems,
    fallback_summary: row.fallback.summary,
    rule_summary: row.rule.summary,
    fallback,
    rule,
  };
});

function totals(key, side) {
  let hit = 0;
  let n = 0;
  for (const w of walks) {
    hit += w[side][key].hit.length;
    n += w[side][key].n;
  }
  return { hit, n, pct: n ? Math.round((100 * hit) / n) : 0 };
}

const summary = {
  when: new Date().toISOString(),
  spend_usd: 0,
  note: 'Product fallback = extractActionItemTitles (verb at start, owner/due always null). Rule = walk-summary.mjs DEVICE/ROOM/ACTION_ANYWHERE. No Gemini/OpenAI.',
  totals: {
    fallback: {
      ids: totals('ids', 'fallback'),
      rooms: totals('rooms', 'fallback'),
      actions: totals('actions', 'fallback'),
      owners: totals('owners', 'fallback'),
      dues: totals('dues', 'fallback'),
    },
    rule: {
      ids: totals('ids', 'rule'),
      rooms: totals('rooms', 'rule'),
      actions: totals('actions', 'rule'),
      owners: totals('owners', 'rule'),
      dues: totals('dues', 'rule'),
    },
  },
  walks,
};

const outDir = join(here, 'results');
mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, 'watch2-summary-score.json'), JSON.stringify(summary, null, 2));

const md = ['# Walkthru Summary quality — 3 made-up walks vs rules', ''];
md.push('Spend **$0**. No live Gemini/OpenAI. Gold lists are door/room IDs, action items, owners, and dues spoken in `walks.json`.');
md.push('');
md.push('| field | product fallback | rule extractor |');
md.push('| --- | --- | --- |');
for (const field of ['ids', 'rooms', 'actions', 'owners', 'dues']) {
  const f = summary.totals.fallback[field];
  const r = summary.totals.rule[field];
  md.push(`| ${field} | ${pct(f.hit, f.n)} | ${pct(r.hit, r.n)} |`);
}
md.push('');
md.push('Fallback never sets `owner` or `due`. Mid-sentence “need to replace” / “we should check” are dropped. `Rev. A` still splits.');
md.push('');
for (const w of walks) {
  md.push(`## ${w.id} — ${w.title}`, '');
  md.push(`Transcript: “${w.transcript}”`, '');
  md.push('| | fallback | rule |');
  md.push('| --- | --- | --- |');
  md.push(`| IDs | miss ${w.fallback.ids.miss.join(', ') || '—'} | miss ${w.rule.ids.miss.join(', ') || '—'} |`);
  md.push(`| rooms | miss ${w.fallback.rooms.miss.join(', ') || '—'} | miss ${w.rule.rooms.miss.join(', ') || '—'} |`);
  md.push(`| actions | miss ${w.fallback.actions.miss.join(', ') || '—'} | miss ${w.rule.actions.miss.join(', ') || '—'} |`);
  md.push(`| owners | miss ${w.fallback.owners.miss.join(', ') || '—'} | miss ${w.rule.owners.miss.join(', ') || '—'} |`);
  md.push(`| dues | miss ${w.fallback.dues.miss.join(', ') || '—'} | miss ${w.rule.dues.miss.join(', ') || '—'} |`);
  md.push(`| fallback actions | ${w.fallback_actions.map((a) => `${a.title} owner=${a.owner} due=${a.due}`).join(' / ') || 'none'} |`);
  md.push('');
}
md.push('Same holes as #794 / #795. Not a new issue.');
writeFileSync(join(outDir, 'watch2-summary-score.md'), `${md.join('\n')}\n`);
console.log(md.join('\n'));
