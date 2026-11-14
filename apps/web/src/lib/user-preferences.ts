// Account preferences live on Supabase Auth `user_metadata.preferences`.
// We keep the shape thin and serializable — Supabase stores user_metadata as
// JSON, so anything not on this whitelist is dropped on read.

export type UserPreferences = {
  shareExpiry: "24h" | "3d" | "7d" | "30d" | "never";
  watermark: boolean;
  download: "off" | "pdf" | "pdf+img";
  audioQuality: "low" | "std" | "high";
  autoPause: boolean;
  photoSize: "orig" | "2400" | "1200";
  studio: string;
  transcriptionMode: "auto" | "offline" | "cloud";
  offlineTranscriptionPack: "not-installed" | "installed";
  nodeToolbarVisibleCount: number;
  /** The salesperson's own stamp words (Survey's custom stamps). */
  customStamps: string[];
};

export const MAX_CUSTOM_STAMPS = 20;
export const MAX_STAMP_LENGTH = 40;

/** Trims, drops blanks, too-long words and repeats (any case), keeps 20. */
export function normalizeCustomStamps(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const words: string[] = [];
  for (const item of raw) {
    if (typeof item !== "string") continue;
    const word = item.replace(/\s+/g, " ").trim();
    if (!word || word.length > MAX_STAMP_LENGTH || seen.has(word.toLowerCase())) continue;
    seen.add(word.toLowerCase());
    words.push(word);
    if (words.length === MAX_CUSTOM_STAMPS) break;
  }
  return words;
}

export const DEFAULT_USER_PREFERENCES: UserPreferences = {
  shareExpiry: "7d",
  watermark: true,
  download: "pdf",
  audioQuality: "std",
  autoPause: true,
  photoSize: "2400",
  studio: "Personal",
  transcriptionMode: "auto",
  offlineTranscriptionPack: "not-installed",
  nodeToolbarVisibleCount: 6,
  customStamps: [],
};

const SHARE_EXPIRY = new Set(["24h", "3d", "7d", "30d", "never"] as const);
const DOWNLOAD = new Set(["off", "pdf", "pdf+img"] as const);
const AUDIO_QUALITY = new Set(["low", "std", "high"] as const);
const PHOTO_SIZE = new Set(["orig", "2400", "1200"] as const);
const TRANSCRIPTION_MODE = new Set(["auto", "offline", "cloud"] as const);
const OFFLINE_PACK = new Set(["not-installed", "installed"] as const);

// Defensive parse — anything stored on the JWT can be tampered with. Drop
// unknown fields, fall back to defaults for missing or out-of-range values.
export function parseUserPreferences(raw: unknown): UserPreferences {
  if (!raw || typeof raw !== "object") return { ...DEFAULT_USER_PREFERENCES };
  const r = raw as Record<string, unknown>;

  const shareExpiry = SHARE_EXPIRY.has(r.shareExpiry as never)
    ? (r.shareExpiry as UserPreferences["shareExpiry"])
    : DEFAULT_USER_PREFERENCES.shareExpiry;
  const download = DOWNLOAD.has(r.download as never)
    ? (r.download as UserPreferences["download"])
    : DEFAULT_USER_PREFERENCES.download;
  const audioQuality = AUDIO_QUALITY.has(r.audioQuality as never)
    ? (r.audioQuality as UserPreferences["audioQuality"])
    : DEFAULT_USER_PREFERENCES.audioQuality;
  const photoSize = PHOTO_SIZE.has(r.photoSize as never)
    ? (r.photoSize as UserPreferences["photoSize"])
    : DEFAULT_USER_PREFERENCES.photoSize;
  const transcriptionMode = TRANSCRIPTION_MODE.has(r.transcriptionMode as never)
    ? (r.transcriptionMode as UserPreferences["transcriptionMode"])
    : DEFAULT_USER_PREFERENCES.transcriptionMode;
  const offlineTranscriptionPack = OFFLINE_PACK.has(r.offlineTranscriptionPack as never)
    ? (r.offlineTranscriptionPack as UserPreferences["offlineTranscriptionPack"])
    : DEFAULT_USER_PREFERENCES.offlineTranscriptionPack;
  const watermark =
    typeof r.watermark === "boolean"
      ? r.watermark
      : DEFAULT_USER_PREFERENCES.watermark;
  const autoPause =
    typeof r.autoPause === "boolean"
      ? r.autoPause
      : DEFAULT_USER_PREFERENCES.autoPause;
  const studio =
    typeof r.studio === "string" && r.studio.trim()
      ? r.studio.trim().slice(0, 80)
      : DEFAULT_USER_PREFERENCES.studio;
  const nodeToolbarVisibleCount =
    typeof r.nodeToolbarVisibleCount === "number" &&
    Number.isFinite(r.nodeToolbarVisibleCount)
      ? Math.min(10, Math.max(5, Math.round(r.nodeToolbarVisibleCount)))
      : DEFAULT_USER_PREFERENCES.nodeToolbarVisibleCount;

  return {
    shareExpiry,
    watermark,
    download,
    audioQuality,
    autoPause,
    photoSize,
    studio,
    transcriptionMode,
    offlineTranscriptionPack,
    nodeToolbarVisibleCount,
    customStamps: normalizeCustomStamps(r.customStamps),
  };
}
