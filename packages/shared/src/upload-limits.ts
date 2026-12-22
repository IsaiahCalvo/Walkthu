/**
 * The most one stored file can hold. The database's free plan takes nothing
 * bigger, so every upload path stops here with a plain message (KAL-980).
 */
export const MAX_UPLOAD_BYTES = 50 * 1024 * 1024;

/**
 * How finely a walk's sound is recorded. Standard fits a walk of almost three
 * hours in one file, and three hours is the longest a take can run.
 */
export const RECORDING_BITS_PER_SECOND = {
  low: 32_000,
  std: 40_000,
  high: 64_000,
} as const;
