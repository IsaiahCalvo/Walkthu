// MIT. Real page clock, one-flight RPC and original runtime/UI engineering gates.
(() => {
  let worker = null, pending = null, next = 0, retired = false, pulse = null;
  const heartbeat = { startMs: null, lastMs: null, maximumGapMs: 0, samples: 0, phase: 'setup', gaps: [] };
  function sample() {
    const now = performance.now();
    if (!Number.isFinite(now) || now < heartbeat.lastMs) throw Error('page-clock-rollback');
    const gap = now - heartbeat.lastMs; heartbeat.lastMs = now;
    heartbeat.maximumGapMs = Math.max(heartbeat.maximumGapMs, gap); heartbeat.samples++;
    if (heartbeat.gaps.length >= 8192) throw Error('heartbeat-evidence-cap');
    heartbeat.gaps.push({ gapMs: gap, monotonicMs: now, phase: heartbeat.phase });
  }
  function retire(reason) {
    if (retired) return;
    retired = true;
    if (worker) { worker.onmessage = null; worker.onerror = null; worker.terminate(); worker = null; }
    if (pending) { const owned = pending; pending = null; clearTimeout(owned.timer); owned.reject(Error(reason)); }
  }
  function rpc(action, body = {}, transfer = []) {
    if (retired || pending || !worker) return Promise.reject(Error('one-flight-retired'));
    const id = ++next, sent = performance.now(), cap = action === 'init' ? 5000 : 900;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => retire('real-worker-rpc-deadline'), cap);
      pending = { id, sent, deadline: sent + cap, resolve, reject, timer };
      worker.postMessage({ id, action, ...body }, transfer);
    });
  }
  window.startFlow = async () => {
    if (worker || heartbeat.startMs !== null) throw Error('fresh-page-worker-only');
    heartbeat.startMs = heartbeat.lastMs = performance.now();
    pulse = setInterval(sample, 20); // Armed adjacent to start, before any await.
    worker = new Worker('/worker.js');
    worker.onerror = event => retire('actual-worker-error:' + event.message);
    worker.onmessage = ({ data }) => {
      const owned = pending, now = performance.now();
      if (!owned || data.id !== owned.id) { retire('unexpected-worker-response'); return; }
      if (!Number.isFinite(now) || now < owned.sent || now >= owned.deadline) { retire('late-or-clock-rollback-worker-response'); return; }
      pending = null; clearTimeout(owned.timer);
      if (data.status !== 'ok') { owned.reject(Error(data.reason || 'actual-worker-failed')); retire('actual-worker-failed'); return; }
      owned.resolve({ ...data, pageReceiptMs: now, rpcWallMs: now - owned.sent });
    };
    heartbeat.phase = 'init';
    const result = await rpc('init'); heartbeat.phase = 'ready'; return result;
  };
  window.processFlow = async (header, encoded) => {
    const began = performance.now(); const watchdog = setTimeout(() => retire('real-frame-watchdog-1001ms'), 1001);
    try { heartbeat.phase = 'packet-decode';
    const binary = atob(encoded), pixels = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) pixels[i] = binary.charCodeAt(i);
    if (pixels.byteLength !== 76800) throw Error('exact-frame-byte-cap');
    heartbeat.phase = 'processing';
    const result = await rpc('frame', { header, pixels: pixels.buffer }, [pixels.buffer]);
    const finished = performance.now();
    if (finished < began || finished >= began + 1000) { retire('real-frame-deadline'); throw Error('real-frame-deadline'); }
    heartbeat.phase = 'research-durable-drain';
    return { ...result, pageFrameWallMs: finished - began };
    } finally { clearTimeout(watchdog); }
  };
  window.stopFlow = async () => {
    let disposal = null, error = null;
    heartbeat.phase = 'dispose';
    try { if (!retired && worker) disposal = await rpc('dispose'); } catch (e) { error = String(e.message); }
    finally { retire('case-retired'); if (pulse !== null) clearInterval(pulse); pulse = null; sample(); }
    return { disposal, error, heartbeat, workerTerminated: worker === null, pending: pending !== null,
      uiGatePassed: heartbeat.samples >= 2 && heartbeat.maximumGapMs <= 250, nativeQualified: false };
  };
})();
