#!/usr/bin/env node
// Watch probe: Walkthru transcribe fallback (OpenAI → Deepgram → AssemblyAI).
// Product control flow copied into this mock. No live key, no spend.
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));

const SAFE = {
  provider_timeout: 'The provider timed out. Retry in a moment.',
  provider_rate_limited: 'The provider is busy. Retry in a moment.',
  provider_5xx: 'The provider is temporarily unavailable.',
  empty_output: 'The provider returned no usable output.',
  invalid_provider_output: 'The provider returned output we could not use.',
  unknown: 'The job failed. Retry or contact support if it continues.',
};

function classifyFromReason(reason) {
  const r = String(reason || '');
  if (/timed out/i.test(r)) return 'provider_timeout';
  if (/429|rate limit|too many requests/i.test(r)) return 'provider_rate_limited';
  if (/\b5\d\d\b|temporarily unavailable|internal server/i.test(r)) return 'provider_5xx';
  if (/no text|no usable|malformed|not valid json/i.test(r)) return 'empty_output';
  return 'unknown';
}

function uiCopy(errorCode) {
  return SAFE[errorCode] ?? SAFE.unknown;
}

async function transcribeOpenAi(fetchImpl, hold) {
  const settle = await hold({ provider: 'openai', micros: 4500 });
  if (!settle) return { ok: false, reason: "This month's AI allowance is used up.", settleMicros: null };
  let spent = 0;
  try {
    const response = await fetchImpl('openai');
    if (!response.ok) {
      const error = response.json?.error;
      return {
        ok: false,
        reason: typeof error?.message === 'string' ? error.message : 'Cloud transcription failed.',
        settleMicros: 0,
      };
    }
    spent = 4500;
    const text = typeof response.json?.text === 'string' ? response.json.text.trim() : '';
    if (!text) return { ok: false, reason: 'Cloud transcription returned no text.', settleMicros: spent };
    return { ok: true, text, providerName: 'openai', settleMicros: spent };
  } catch (error) {
    return {
      ok: false,
      reason: error instanceof Error ? error.message : 'Cloud transcription failed.',
      settleMicros: 0,
    };
  } finally {
    // settle is called from the caller with the returned settleMicros so tests can see it.
  }
}

async function transcribeDeepgram(fetchImpl) {
  try {
    const response = await fetchImpl('deepgram');
    if (!response.ok) {
      return { ok: false, reason: response.json?.message ?? 'Cloud transcription failed.' };
    }
    const text = response.json?.text?.trim?.() ?? '';
    if (!text) return { ok: false, reason: 'Cloud transcription returned no text.' };
    return { ok: true, text, providerName: 'deepgram' };
  } catch (error) {
    return { ok: false, reason: error instanceof Error ? error.message : 'Cloud transcription failed.' };
  }
}

async function transcribeAssembly(fetchImpl) {
  try {
    const response = await fetchImpl('assemblyai');
    if (!response.ok) {
      return { ok: false, reason: response.json?.error ?? 'Cloud transcription failed.' };
    }
    const text = response.json?.text?.trim?.() ?? '';
    if (!text) return { ok: false, reason: 'Cloud transcription returned no text.' };
    return { ok: true, text, providerName: 'assemblyai' };
  } catch (error) {
    return { ok: false, reason: error instanceof Error ? error.message : 'Cloud transcription failed.' };
  }
}

async function transcribeWithCloudProviders(fetchImpl, hold, keys) {
  const calls = [];
  const wrap = (name) => async (who) => {
    calls.push(who);
    return fetchImpl(who);
  };
  const f = wrap();
  let openaiSettle = 0;
  if (keys.openai) {
    const openai = await transcribeOpenAi(f, hold);
    openaiSettle = openai.settleMicros ?? 0;
    if (openai.ok || (!keys.deepgram && !keys.assemblyai)) {
      return { ...openai, calls, openaiSettle, writes: openai.ok ? 1 : 0 };
    }
  }
  if (keys.deepgram) {
    const deepgram = await transcribeDeepgram(f);
    if (deepgram.ok) return { ...deepgram, calls, openaiSettle, writes: 1 };
    if (!keys.assemblyai) return { ...deepgram, calls, openaiSettle, writes: 0 };
  }
  if (keys.assemblyai) {
    const assembly = await transcribeAssembly(f);
    return { ...assembly, calls, openaiSettle, writes: assembly.ok ? 1 : 0 };
  }
  return { ok: false, reason: 'Cloud transcription failed.', calls, openaiSettle, writes: 0 };
}

function makeHold() {
  const settled = [];
  const hold = async () => async (actual) => {
    settled.push(actual);
  };
  hold.settled = settled;
  return hold;
}

const KEYS = { openai: true, deepgram: true, assemblyai: true };

const CASES = [
  {
    id: 'openai-timeout-deepgram-ok',
    title: 'OpenAI timeout, Deepgram 200',
    fetch: (who) => {
      if (who === 'openai') throw new Error('Billable provider request timed out.');
      if (who === 'deepgram') return { ok: true, json: { text: 'Door 4.2 closer is missing.' } };
      throw new Error('unexpected ' + who);
    },
  },
  {
    id: 'openai-429-deepgram-ok',
    title: 'OpenAI 429, Deepgram 200',
    fetch: (who) => {
      if (who === 'openai') return { ok: false, json: { error: { message: 'Rate limit reached (429).' } } };
      if (who === 'deepgram') return { ok: true, json: { text: 'Door 4.2 closer is missing.' } };
      throw new Error('unexpected ' + who);
    },
  },
  {
    id: 'openai-500-deepgram-ok',
    title: 'OpenAI 500, Deepgram 200',
    fetch: (who) => {
      if (who === 'openai') return { ok: false, json: { error: { message: 'Internal server error.' } } };
      if (who === 'deepgram') return { ok: true, json: { text: 'Door 4.2 closer is missing.' } };
      throw new Error('unexpected ' + who);
    },
  },
  {
    id: 'openai-empty-json-deepgram-ok',
    title: 'OpenAI 200 with empty JSON, Deepgram 200',
    fetch: (who) => {
      if (who === 'openai') return { ok: true, json: {} };
      if (who === 'deepgram') return { ok: true, json: { text: 'Door 4.2 closer is missing.' } };
      throw new Error('unexpected ' + who);
    },
  },
  {
    id: 'openai-malformed-deepgram-ok',
    title: 'OpenAI 200 not-an-object JSON, Deepgram 200',
    fetch: (who) => {
      if (who === 'openai') return { ok: true, json: null };
      if (who === 'deepgram') return { ok: true, json: { text: 'Door 4.2 closer is missing.' } };
      throw new Error('unexpected ' + who);
    },
  },
  {
    id: 'all-timeout',
    title: 'Every provider times out',
    fetch: () => {
      throw new Error('Billable provider request timed out.');
    },
  },
  {
    id: 'all-429',
    title: 'Every provider 429',
    fetch: (who) => {
      if (who === 'openai') return { ok: false, json: { error: { message: 'Rate limit reached (429).' } } };
      if (who === 'deepgram') return { ok: false, json: { message: '429 Too Many Requests' } };
      return { ok: false, json: { error: '429 rate limited' } };
    },
  },
  {
    id: 'all-500',
    title: 'Every provider 500',
    fetch: (who) => {
      if (who === 'openai') return { ok: false, json: { error: { message: 'Internal server error.' } } };
      if (who === 'deepgram') return { ok: false, json: { message: '500 Internal Server Error' } };
      return { ok: false, json: { error: '500 Internal Server Error' } };
    },
  },
  {
    id: 'all-bad-json',
    title: 'Every provider 200 with no text',
    fetch: () => ({ ok: true, json: {} }),
  },
];

const rows = [];
for (const c of CASES) {
  const hold = makeHold();
  const result = await transcribeWithCloudProviders(c.fetch, hold, KEYS);
  if (typeof result.settleMicros === 'number') hold.settled.push(result.settleMicros);
  else if (result.openaiSettle != null) hold.settled.push(result.openaiSettle);

  const productJobCode = result.ok ? null : 'unknown';
  const honestCode = result.ok ? null : classifyFromReason(result.reason);
  rows.push({
    id: c.id,
    title: c.title,
    ok: result.ok,
    text: result.ok ? result.text : null,
    provider: result.ok ? result.providerName : null,
    reason: result.ok ? null : result.reason,
    calls: result.calls,
    writes: result.writes,
    openaiSettleMicros: result.openaiSettle,
    productUi: result.ok ? '(transcript shown, no fail copy)' : uiCopy(productJobCode),
    honestUi: result.ok ? '(transcript shown)' : uiCopy(honestCode),
    copyHonest: result.ok ? true : uiCopy(productJobCode) === uiCopy(honestCode),
    doubleWrite: result.writes > 1,
    doubleChargeLedger: result.ok && result.openaiSettle > 0 && result.providerName !== 'openai',
  });
}

const report = {
  ran: new Date().toISOString(),
  live_key: false,
  chain: 'OpenAI gpt-transcribe → Deepgram nova-3 → AssemblyAI universal-2 (then local whisper in auto)',
  rows,
};

const outDir = join(here, 'results');
mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, 'fallback-chain.json'), JSON.stringify(report, null, 2));

const md = [
  '# Walkthru transcribe fallback chain',
  '',
  'Mocked providers. No live key. Product order: OpenAI → Deepgram → AssemblyAI. One job writes once on success.',
  '',
  '| case | fall through? | who wrote | OpenAI credit settled | writes | product UI if the chain ends | honest UI |',
  '| --- | --- | --- | --- | --- | --- | --- |',
];
for (const r of rows) {
  md.push(
    `| ${r.id} | ${r.calls.join(' → ')} | ${r.provider ?? 'none'} | ${r.openaiSettleMicros} µ$ | ${r.writes} | ${r.productUi} | ${r.honestUi} |`,
  );
}
md.push(
  '',
  '## What is wrong',
  '',
  '1. **Empty or malformed OpenAI JSON still bills the hold, then Deepgram runs.** Product sets `spent` after `response.ok` and before checking `text` (`openai-transcription-provider.ts`). A 200 with `{}` settles ~$0.0045, then the chain still calls Deepgram. Two bills for one transcript.',
  '2. **When every provider fails, the job is tagged `unknown`.** `transcription-job-worker.ts` failJob always uses `errorCode: "unknown"` unless the daily quota blocked the job. The Audio tab then shows “The job failed. Retry or contact support…” even for a timeout or a 429. Named lines already exist (`provider_timeout`, `provider_rate_limited`, `provider_5xx`).',
  '3. **Last error wins.** An OpenAI 429 followed by a Deepgram timeout shows only the timeout. The 429 is dropped.',
  '',
  'Timeout / 429 / 500 that **do** fall through to a working Deepgram: one transcript, one write, OpenAI hold settled at 0. Recording stays. That path is clean except the person is not told OpenAI failed (acceptable if Deepgram is good).',
  '',
  'Auto mode still tries local whisper after the whole cloud chain fails. That is a third engine, still one write.',
);
writeFileSync(join(outDir, 'fallback-chain.md'), `${md.join('\n')}\n`);
console.log(md.join('\n'));
