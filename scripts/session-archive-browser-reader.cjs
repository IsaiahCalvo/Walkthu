/* Bounded fixture audit reader. Never reconstructs or restores a live engine snapshot. */
const fs = require("node:fs");
const { gunzipSync } = require("node:zlib");
const MAX_INPUT = 32 * 1024 * 1024, MAX_OUTPUT = 16 * 1024 * 1024, MAX_ROWS = 30_000;
function check(value, message) { if (!value) throw new Error(message); }
function inspect(value) {
  const stack = [[value, 0]]; let nodes = 0;
  while (stack.length) {
    const [v, depth] = stack.pop(); check(++nodes <= 100_000 && depth <= 40, "Fixture JSON structure exceeds bound");
    if (v && typeof v === "object") for (const child of Object.values(v)) stack.push([child, depth + 1]);
  }
  return value;
}
function parseArchiveBytes(bytes, { requireDiagnostic = true } = {}) {
  check(bytes.byteLength <= MAX_INPUT, "Fixture file exceeds input bound");
  const gzip = bytes[0] === 0x1f && bytes[1] === 0x8b;
  const decoded = gzip ? gunzipSync(bytes, { maxOutputLength: MAX_OUTPUT }) : bytes;
  check(decoded.byteLength <= MAX_OUTPUT, "Fixture expansion exceeds output bound");
  const text = decoded.toString("utf8");
  const firstEnd = text.indexOf("\n"); const firstLine = firstEnd < 0 ? text : text.slice(0, firstEnd);
  let first;
  // Legacy tail exports can be pretty-printed JSON, whose first line is just "{".
  try { if (Buffer.byteLength(firstLine) <= 256 * 1024) first = inspect(JSON.parse(firstLine)); } catch { /* Whole legacy document is validated below. */ }
  if (!first?.archiveHeader) {
    const legacy = inspect(JSON.parse(text)); check(Array.isArray(legacy.events) && legacy.events.length <= MAX_ROWS, "Invalid legacy fixture journal");
    return { ...legacy, archiveCompatibility: { format: "legacy-tail", encoding: gzip ? "gzip" : "plain",
      partial: true, archiveThrough: legacy.counts?.attemptedEvents ?? null, diagnosticThrough: null, excludedLaterRows: 0 } };
  }
  check(first.archiveHeader.format === "walkthu-indoor-archive-ndjson" && first.archiveHeader.version === 1, "Unknown archive fixture format");
  check(typeof first.archiveHeader.sessionId === "string" && first.archiveHeader.sessionId.length > 0 &&
    Number.isSafeInteger(first.archiveHeader.lastSequence) && first.archiveHeader.lastSequence >= 0 && first.archiveHeader.lastSequence <= 300_000,
    "Invalid archive fixture identity/coverage");
  const lines = text.trimEnd().split("\n"); check(lines.length <= MAX_ROWS + 3, "Fixture row count exceeds bound");
  const events = []; const gaps = []; let through = 0, diagnostic = null, footer = null;
  for (let i = 1; i < lines.length; i++) {
    check(Buffer.byteLength(lines[i]) <= 256 * 1024, "Fixture record exceeds bound");
    const row = inspect(JSON.parse(lines[i]));
    if (row.archiveDiagnostic) { check(!diagnostic && through === 0, "Duplicate/late fixture diagnostic"); diagnostic = row.archiveDiagnostic; }
    else if (row.archiveFooter) { check(i === lines.length - 1 && !footer, "Duplicate/nonterminal archive footer"); footer = row.archiveFooter; }
    else if (row.archiveGap) {
      const g = row.archiveGap;
      check(Number.isSafeInteger(g.firstSequence) && Number.isSafeInteger(g.lastSequence) && g.firstSequence === through + 1 && g.lastSequence >= g.firstSequence, "Invalid fixture gap");
      through = g.lastSequence; gaps.push(g);
    } else {
      check(Number.isSafeInteger(row.sequence) && row.sequence === through + 1 && Object.hasOwn(row, "rawEvent") && Object.hasOwn(row, "decision"), "Invalid fixture source sequence");
      through = row.sequence; events.push({ sequence: row.sequence, event: row.rawEvent, decision: row.decision });
    }
  }
  check(footer && footer.throughSequence === through && through === first.archiveHeader.lastSequence, "Missing/incomplete fixture footer");
  check(footer.rawRecords === events.length && footer.gapAttempts === gaps.reduce((n, g) => n + g.lastSequence - g.firstSequence + 1, 0), "Fixture coverage totals differ");
  if (!requireDiagnostic && diagnostic?.reason !== "captured") {
    // Historical export has no actual snapshot of that old engine. Preserve that absence.
    check(footer.diagnosticCoverage === "not-available", "Historical diagnostic coverage differs");
    return { format: "walkthu-indoor-archive-ndjson", sessionId: first.archiveHeader.sessionId,
      snapshot: null, events, archiveGaps: gaps, archiveHeader: first.archiveHeader, archiveFooter: footer,
      archiveCompatibility: { format: "archive-ndjson", encoding: gzip ? "gzip" : "plain", partial: true,
        diagnosticPrefixComplete: false, sourceSuffixCoverage: "unknown", archiveThrough: through,
        diagnosticThrough: null, excludedLaterRows: 0, gapAttempts: footer.gapAttempts } };
  }
  check(diagnostic?.reason === "captured" && diagnostic.value && typeof diagnostic.value.snapshot === "object", "Actual click-time snapshot unavailable");
  const value = diagnostic.value, M = value.observedThroughSequence;
  check(Number.isSafeInteger(M) && M >= 0 && M <= through && Number.isFinite(value.queryAtSessionMs) && value.queryAtSessionMs >= 0, "Invalid actual diagnostic watermark/time");
  check(value.snapshot && value.snapshot.sessionId === first.archiveHeader.sessionId && value.snapshot.atSessionMs === value.queryAtSessionMs, "Diagnostic source/session/query mismatch");
  check(!gaps.some(g => g.firstSequence <= M) && footer.diagnosticCoverage === "contiguous-through-observation", "Actual diagnostic prefix contains gaps");
  return { format: "walkthu-indoor-archive-ndjson", sessionId: first.archiveHeader.sessionId,
    snapshot: value.snapshot, events: events.filter(e => e.sequence <= M), archiveHeader: first.archiveHeader,
    archiveFooter: footer, exportDiagnostic: value, archiveCompatibility: { format: "archive-ndjson", encoding: gzip ? "gzip" : "plain",
      partial: true, diagnosticPrefixComplete: true, sourceSuffixCoverage: "unknown", archiveThrough: through, diagnosticThrough: M, excludedLaterRows: through - M } };
}
function readArchiveJournal(filename, options) {
  check(fs.statSync(filename).size <= MAX_INPUT, "Fixture file exceeds input bound");
  return parseArchiveBytes(fs.readFileSync(filename), options);
}
module.exports = { readArchiveJournal, parseArchiveBytes };
