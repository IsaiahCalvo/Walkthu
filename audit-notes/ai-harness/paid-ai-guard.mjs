#!/usr/bin/env node
// Watch probe: can a looping Transcribe / retry storm bypass paid-ai-guard?
// Product limits copied. No live key.
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));

const MAX_ACTIVE = 2;
const MAX_HOUR = 8;
const DAILY_SECONDS = 3 * 60 * 60;
const OPENAI_EMPTY_SETTLE = 4500; // µ$ for 1 minute, product gpt-transcribe

const REUSABLE = new Set(['queued', 'running', 'retrying', 'succeeded']);
const UNIQUE_ACTIVE = new Set(['queued', 'running', 'retrying', 'succeeded']);

function makeStore() {
  return { jobs: [], usageSeconds: 0, openaiMicros: 0, blocked: [] };
}

function assertGuard(store, { requestedSeconds, now }) {
  const active = store.jobs.filter((j) => ['queued', 'running', 'retrying'].includes(j.status)).length;
  if (active >= MAX_ACTIVE) {
    return { ok: false, reason: 'Too many AI jobs are already running. Try again shortly.' };
  }
  const hourAgo = now - 60 * 60 * 1000;
  const recent = store.jobs.filter((j) => j.createdAt >= hourAgo).length;
  if (recent >= MAX_HOUR) {
    return { ok: false, reason: 'AI rate limit reached. Try again later.' };
  }
  if (store.usageSeconds + requestedSeconds > DAILY_SECONDS) {
    return { ok: false, reason: 'Daily cloud transcription safety limit reached. Try again later.' };
  }
  return { ok: true };
}

function transcribe(store, { recordingId, requestedSeconds, openaiEmptyJson, now }) {
  const guard = assertGuard(store, { requestedSeconds, now });
  if (!guard.ok) {
    store.blocked.push(guard.reason);
    return { ok: false, reason: guard.reason, reused: false };
  }

  const existing = store.jobs
    .filter((j) => j.recordingId === recordingId && REUSABLE.has(j.status))
    .sort((a, b) => b.createdAt - a.createdAt)[0];
  if (existing) {
    return { ok: false, reason: 'Transcription is already in progress.', reused: true };
  }

  const taken = store.jobs.some(
    (j) => j.recordingId === recordingId && UNIQUE_ACTIVE.has(j.status),
  );
  if (taken) {
    return { ok: false, reason: 'duplicate active idempotency', reused: true };
  }

  const job = {
    id: `job-${store.jobs.length + 1}`,
    recordingId,
    status: 'running',
    createdAt: now,
  };
  store.jobs.push(job);

  if (openaiEmptyJson) {
    store.openaiMicros += OPENAI_EMPTY_SETTLE;
    job.status = 'failed';
    return { ok: false, reason: 'Cloud transcription returned no text.', reused: false, billedOpenai: true };
  }

  job.status = 'succeeded';
  store.usageSeconds += requestedSeconds;
  return { ok: true, reused: false };
}

const rows = [];

{
  const store = makeStore();
  const t0 = Date.parse('2026-12-07T07:00:00Z');
  const outcomes = [];
  for (let i = 0; i < 10; i += 1) {
    outcomes.push(
      transcribe(store, {
        recordingId: 'rec-1',
        requestedSeconds: 15 * 60,
        openaiEmptyJson: true,
        now: t0 + i * 1000,
      }),
    );
  }
  rows.push({
    id: 'fail-retry-same-recording',
    title: 'Loop Transcribe on one recording; OpenAI returns empty JSON each time',
    jobs: store.jobs.length,
    succeeded: store.jobs.filter((j) => j.status === 'succeeded').length,
    failed: store.jobs.filter((j) => j.status === 'failed').length,
    usageSeconds: store.usageSeconds,
    openaiMicros: store.openaiMicros,
    blockedAt: outcomes.findIndex((o) => o.reason === 'AI rate limit reached. Try again later.') + 1 || null,
    dailyCapTripped: outcomes.some((o) => /Daily cloud/.test(o.reason)),
    note: 'Failed jobs are not reusable and not in the unique index. A new job is inserted each click until the 8/hour cap. Daily seconds stay 0.',
  });
}

{
  const store = makeStore();
  const t0 = Date.parse('2026-12-07T07:00:00Z');
  const outcomes = [];
  for (let i = 0; i < 10; i += 1) {
    outcomes.push(
      transcribe(store, {
        recordingId: `rec-${i}`,
        requestedSeconds: 15 * 60,
        openaiEmptyJson: true,
        now: t0 + i * 1000,
      }),
    );
  }
  rows.push({
    id: 'fail-retry-many-recordings',
    title: 'Loop Transcribe on 10 different recordings; all empty JSON',
    jobs: store.jobs.length,
    succeeded: 0,
    failed: store.jobs.filter((j) => j.status === 'failed').length,
    usageSeconds: store.usageSeconds,
    openaiMicros: store.openaiMicros,
    blockedAt: outcomes.findIndex((o) => o.reason === 'AI rate limit reached. Try again later.') + 1 || null,
    dailyCapTripped: outcomes.some((o) => /Daily cloud/.test(o.reason)),
    note: 'Same 8/hour brake. Daily 3-hour cap never sees the spend because only successful jobs write billing_usage_events.',
  });
}

{
  const store = makeStore();
  const t0 = Date.parse('2026-12-07T07:00:00Z');
  const outcomes = [];
  for (let i = 0; i < 3; i += 1) {
    const activeBefore = store.jobs.filter((j) => j.status === 'running').length;
    const guard = assertGuard(store, { requestedSeconds: 60, now: t0 });
    outcomes.push({ i, activeBefore, guard: guard.ok, reason: guard.reason });
    if (guard.ok) {
      store.jobs.push({
        id: `job-${i}`,
        recordingId: `rec-${i}`,
        status: 'running',
        createdAt: t0,
      });
    }
  }
  rows.push({
    id: 'concurrent-active',
    title: 'Three Transcribe clicks at once on three recordings (serialized guard)',
    jobs: store.jobs.length,
    succeeded: 0,
    failed: 0,
    usageSeconds: 0,
    openaiMicros: 0,
    blockedAt: outcomes.find((o) => !o.guard)?.i + 1 || null,
    dailyCapTripped: false,
    note: 'Serialized: 3rd is blocked at 2 active. Product check is read-then-insert (not one SQL), so two workers can both see 1 and insert 2 more.',
  });
}

{
  const store = makeStore();
  const t0 = Date.parse('2026-12-07T07:00:00Z');
  transcribe(store, {
    recordingId: 'rec-long',
    requestedSeconds: DAILY_SECONDS,
    openaiEmptyJson: false,
    now: t0,
  });
  const blocked = transcribe(store, {
    recordingId: 'rec-more',
    requestedSeconds: 60,
    openaiEmptyJson: false,
    now: t0 + 1000,
  });
  rows.push({
    id: 'daily-cap-on-success',
    title: 'One successful 3-hour job, then another minute',
    jobs: store.jobs.length,
    succeeded: store.jobs.filter((j) => j.status === 'succeeded').length,
    failed: 0,
    usageSeconds: store.usageSeconds,
    openaiMicros: 0,
    blockedAt: blocked.ok ? null : 2,
    dailyCapTripped: /Daily cloud/.test(blocked.reason),
    note: 'The daily cap works when jobs succeed. Failures never increment it.',
  });
}

{
  rows.push({
    id: 'survey-talk-retries',
    title: 'Survey Talk client retries',
    jobs: 0,
    succeeded: 0,
    failed: 0,
    usageSeconds: 0,
    openaiMicros: 0,
    blockedAt: null,
    dailyCapTripped: false,
    note: 'withRetries retries network / busy_try_again / model_unavailable (2 extra). monthly_cap_reached is not retried. Server reserve_survey_agent_request is atomic per request. Cost cap can still overshoot by in-flight turns (comment in survey-agent/index.ts).',
  });
}

const report = {
  ran: new Date().toISOString(),
  live_key: false,
  limits: {
    max_active: MAX_ACTIVE,
    max_jobs_per_hour: MAX_HOUR,
    daily_transcription_seconds: DAILY_SECONDS,
  },
  rows,
};

const outDir = join(here, 'results');
mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, 'paid-ai-guard.json'), JSON.stringify(report, null, 2));

const md = [
  '# paid-ai-guard vs a retry storm',
  '',
  'Product limits: 2 active jobs/user, 8 jobs/hour/user, 3 hours/day of **successful** cloud transcription (`billing_usage_events`). Failed jobs are not in the reusable list or the unique index.',
  '',
  '| case | jobs created | daily seconds counted | OpenAI credit settled | daily cap tripped? | what stopped it |',
  '| --- | --- | --- | --- | --- | --- |',
];
for (const r of rows) {
  md.push(
    `| ${r.id} | ${r.jobs} | ${r.usageSeconds} | ${r.openaiMicros} µ$ | ${r.dailyCapTripped} | ${r.blockedAt ? `blocked at click ${r.blockedAt}` : (r.note.split('.')[0])} |`,
  );
}
md.push(
  '',
  '## What is wrong',
  '',
  '1. **A failed Transcribe does not count toward the 3-hour daily cap.** Only `billing_usage_events` after a successful publish. Empty OpenAI JSON still settles the OpenAI hold (#837), then the job fails, then the person can press Transcribe again.',
  '2. **Failed is not a reusable status.** Lookup skips it. The unique index is only queued/running/retrying/succeeded. A new job with the same recording hash is inserted. Looping Transcribe after fail creates a new paid job each time until **8/hour**.',
  '3. **8/hour is the only brake on that loop.** 8 × 15-minute walks × empty-JSON OpenAI bill ≈ 8 minutes billed on the OpenAI ledger with 0 seconds on the Walkthru daily cap. Deepgram/AssemblyAI are also called on each fail-through.',
  '4. **In-flight monthly reserve is a process Map** (`inFlightByAccountMonth`). Two serverless workers do not see each other. Concurrent successful Transcribes can overshoot the plan seconds until the DB RPC is the source of truth.',
  '',
  'Survey Talk: `monthly_cap_reached` is not in the client retry set. `busy_try_again` is retried twice; each attempt calls `reserve_survey_agent_request` (atomic). Cost cap can still overshoot by turns already in flight — the server says so.',
);
writeFileSync(join(outDir, 'paid-ai-guard.md'), `${md.join('\n')}\n`);
console.log(md.join('\n'));
