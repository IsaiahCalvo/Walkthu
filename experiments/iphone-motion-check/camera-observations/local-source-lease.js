'use strict';

/** A local consumer is attached before camera start and retired before disposal.
 * Its callbacks belong to this exact pipeline; replacement sessions never inherit
 * an old callback or cleanup. Consumer failure leaves observation recording alone.
 */
function createLocalSourceLease({ pipeline, onSource, onFeatures }) {
  let active = true, delivering = false, cleanup = null;
  function close() {
    if (!active) return;
    active = false;
    const release = cleanup; cleanup = null;
    try {
      const result = release?.();
      // Cleanup is synchronous authority withdrawal. A returned Promise cannot
      // defer it, but its rejection must not escape into observation recording.
      if (result !== undefined) {
        try { Promise.prototype.then.call(result, () => {}, () => {}); } catch { /* Not a Promise. */ }
      }
    } catch { /* A local consumer cannot prevent camera disposal. */ }
  }
  try {
    if (typeof onSource === 'function') {
      const result = onSource(pipeline);
      if (typeof result === 'function') cleanup = result;
      else if (result !== undefined) {
        try { Promise.prototype.then.call(result, () => {}, () => {}); } catch { /* Not a Promise. */ }
        close();
      }
    }
  } catch { close(); }
  return Object.freeze({
    deliver(read) {
      if (!active || typeof onFeatures !== 'function') return;
      if (delivering) { close(); return; }
      delivering = true;
      try {
        const result = onFeatures(read);
        if (result !== undefined) {
          try { Promise.prototype.then.call(result, () => {}, () => {}); } catch { /* Not a Promise. */ }
          close();
        }
      } catch { close(); }
      finally { delivering = false; }
    },
    close,
  });
}

module.exports = { createLocalSourceLease };
