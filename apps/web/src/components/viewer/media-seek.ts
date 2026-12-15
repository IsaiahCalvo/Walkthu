/** Shared by the audio waveforms and video slider. Times are in seconds. */
export function seekByKey(key: string, current: number, duration: number) {
  if (!Number.isFinite(duration) || duration <= 0) return null;
  switch (key) {
    case "Home": return 0;
    case "End": return duration;
    case "ArrowRight":
    case "ArrowUp": return Math.min(duration, current + 5);
    case "ArrowLeft":
    case "ArrowDown": return Math.max(0, current - 5);
    case "PageUp": return Math.min(duration, current + duration / 10);
    case "PageDown": return Math.max(0, current - duration / 10);
    default: return null;
  }
}
