// MIT. Production-reusable standard Worker fetch; no Playwright or sensor/calibration inputs.
export async function loadPinnedAsset({ url, origin, expectedBytes, expectedSha256, maximumMs = 5000 }, phase = () => {}, fetcher = globalThis.fetch) {
  const location = new URL(url);
  if (location.origin !== origin || !['/frontend.wasm', '/backend.wasm','/backend-host.js'].includes(location.pathname) || location.search || location.hash ||
      !(location.protocol === 'https:' || location.protocol === 'http:' && ['127.0.0.1', 'localhost'].includes(location.hostname)) ||
      !Number.isSafeInteger(expectedBytes) || expectedBytes < 1 || expectedBytes > 64 * 1024 * 1024 ||
      typeof expectedSha256 !== 'string' || !/^[0-9a-f]{64}$/.test(expectedSha256) || maximumMs !== 5000 || typeof fetcher !== 'function') throw Error('module-asset-authority');
  if(location.pathname==='/backend-host.js'&&(expectedBytes!==83508||expectedSha256!=='dc47a7674c5568e907a3eac73933000a588c2afdf8c52434e7a1b1f80e3102b8'))throw Error('exact-generic-host-asset-authority');
  const started = performance.now(), controller = new AbortController(); let last = started, reader;
  const check = () => { const now = performance.now(); if (!Number.isFinite(now) || now < last || now >= started + maximumMs) throw Error('module-fetch-deadline-or-clock'); last = now; };
  const timer = setTimeout(() => controller.abort(), maximumMs);
  try {
    phase('module-network-begin');
    const response = await fetcher(location.href, { signal: controller.signal, cache: 'no-store', credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer' }); check();
    if (!response.ok || response.status !== 200 || response.headers.get('content-type') !== (location.pathname==='/backend-host.js'?'application/javascript':'application/wasm') || response.headers.get('content-length') !== String(expectedBytes) || !response.body) throw Error('module-response-size-or-MIME');
    phase('module-header'); const bytes = new Uint8Array(expectedBytes); let at = 0; reader = response.body.getReader();
    while (true) { const next = await reader.read(); check(); if (next.done) break;
      if (!(next.value instanceof Uint8Array) || next.value.byteLength > expectedBytes - at) throw Error('module-stream-cap');
      bytes.set(next.value, at); at += next.value.byteLength;
    }
    if (at !== expectedBytes) throw Error('module-truncated'); phase('module-bytes-ready'); phase('module-hash-begin');
    const digest = [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].map(v => v.toString(16).padStart(2, '0')).join(''); check();
    if (digest !== expectedSha256) throw Error('module-content-hash'); phase('module-hash-end'); return bytes;
  } finally { clearTimeout(timer); controller.abort(); if (reader) void reader.cancel().catch(() => undefined); }
}
