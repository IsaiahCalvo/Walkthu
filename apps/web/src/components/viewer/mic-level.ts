/**
 * How loud the mic is, 0 to 1. A live one is given as a function that the
 * meter reads on each frame it draws: kept in React state it drew the whole
 * control 60 times a second, and held up everything else (KAL-1054).
 */
export type MicLevel = number | (() => number);

export function readMicLevel(level: MicLevel): number {
  return typeof level === "function" ? level() : level;
}
