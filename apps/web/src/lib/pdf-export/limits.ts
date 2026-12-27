// Set from real job files (up to 26 MB, 158 pages, 50,000 PDF objects) and
// from a plan with thousands of Nodes. They stop a runaway export; a walk that
// Walkthru can hold must fit well inside them.
export const PDF_EXPORT_LIMITS = {
  /** Uploads stop at 50 MB. */
  maxSourceBytes: 60 * 1024 * 1024,
  maxOutputBytes: 200 * 1024 * 1024,
  maxPages: 5_000,
  /** One plan's marks. A Node counts as two: its dot and its label. */
  maxAnnotations: 20_000,
  maxSourceNativeAnnotations: 50_000,
  maxPoints: 1_000_000,
  maxSnapshotJsonBytes: 64 * 1024 * 1024,
  maxBakeMs: 90_000,
  maxTotalMs: 240_000,
} as const;
