/**
 * What a mark made with Survey's Hyperlink, Audio note and Counter tools
 * keeps, and the checks the database makes on it (KAL-1000).
 */

export const LINK_STYLES = ["box", "dashed", "underline", "none"] as const;
export type LinkStyle = (typeof LINK_STYLES)[number];
/** A part of a page, as fractions of it. */
export type LinkRect = { x: number; y: number; width: number; height: number };
export type MarkLink = (
  | { kind: "url"; href: string }
  | { kind: "page"; floorId: string; pageIndex: number }
  | { kind: "area"; floorId: string; pageIndex: number; rect: LinkRect }
) & { style?: LinkStyle };

export type MarkAudio = { src: string; durationMs: number; name: string };

export type MarkCounter = {
  /** The pins that count together. */
  seriesId: string;
  createdAt: number;
  seriesStart: number;
  displayNumber: number;
  /** Which way the pin's tail points, in degrees. */
  pointerAngle: number;
  seriesName?: string;
  seriesOrder?: number;
  numberColor?: string;
};

export const MAX_AUDIO_SRC_CHARS = 921_600;
const MAX_HREF = 2048;
const MAX_INT = 2_147_483_647;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const HREF = /^(https?:\/\/|mailto:|tel:)\S+$/i;
const AUDIO_SRC =
  /^data:audio\/(webm|ogg|mp4|mpeg|mp3|aac|wav|x-wav|wave|x-m4a|m4a|flac|x-flac)(;[^,;]*)*;base64,[a-z0-9+/=]+$/i;
const HEX6 = /^#[0-9a-f]{6}$/i;

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}
const only = (value: Record<string, unknown>, keys: string[]) => Object.keys(value).every((key) => keys.includes(key));
const between = (value: unknown, min: number, max: number) =>
  typeof value === "number" && Number.isFinite(value) && value >= min && value <= max;
const whole = (value: unknown, min: number, max: number) => Number.isInteger(value) && between(value, min, max);
const words = (value: unknown, max: number) => typeof value === "string" && value.length > 0 && value.length <= max;

function isLinkRect(value: unknown): value is LinkRect {
  if (!isRecord(value) || Object.keys(value).length !== 4) return false;
  const { x, y, width, height } = value;
  return (
    between(x, 0, 1) && between(y, 0, 1) && between(width, 0, 1) && between(height, 0, 1) &&
    (width as number) > 0 && (height as number) > 0
  );
}

export function isMarkLink(value: unknown): value is MarkLink {
  if (!isRecord(value)) return false;
  if (value.style !== undefined && !(LINK_STYLES as readonly unknown[]).includes(value.style)) return false;
  if (value.kind === "url") {
    return only(value, ["kind", "href", "style"]) && words(value.href, MAX_HREF) && HREF.test(value.href as string);
  }
  const toPage = typeof value.floorId === "string" && UUID.test(value.floorId) && whole(value.pageIndex, 0, MAX_INT);
  if (value.kind === "page") return only(value, ["kind", "floorId", "pageIndex", "style"]) && toPage;
  return (
    value.kind === "area" && only(value, ["kind", "floorId", "pageIndex", "rect", "style"]) && toPage && isLinkRect(value.rect)
  );
}

export function isMarkAudio(value: unknown): value is MarkAudio {
  return (
    isRecord(value) &&
    only(value, ["src", "durationMs", "name"]) &&
    words(value.src, MAX_AUDIO_SRC_CHARS) &&
    AUDIO_SRC.test(value.src as string) &&
    between(value.durationMs, 0, 3_600_000) &&
    words(value.name, 120)
  );
}

export function isMarkCounter(value: unknown): value is MarkCounter {
  return (
    isRecord(value) &&
    only(value, [
      "seriesId", "createdAt", "seriesStart", "displayNumber", "pointerAngle", "seriesName", "seriesOrder", "numberColor",
    ]) &&
    typeof value.seriesId === "string" &&
    /^[a-z0-9_-]{1,64}$/i.test(value.seriesId) &&
    between(value.createdAt, 0, Number.MAX_SAFE_INTEGER) &&
    whole(value.seriesStart, 0, 999_999) &&
    whole(value.displayNumber, 0, 9_999_999) &&
    between(value.pointerAngle, -720, 720) &&
    (value.seriesName === undefined || words(value.seriesName, 120)) &&
    (value.seriesOrder === undefined || between(value.seriesOrder, -1e9, 1e9)) &&
    (value.numberColor === undefined || (typeof value.numberColor === "string" && HEX6.test(value.numberColor)))
  );
}

const defined = <T extends object>(value: T): T =>
  Object.fromEntries(Object.entries(value).filter(([, part]) => part !== undefined)) as T;

export function copyMarkLink(link: MarkLink): MarkLink {
  return defined(link.kind === "area" ? { ...link, rect: { ...link.rect } } : { ...link });
}
export const copyMarkAudio = (audio: MarkAudio): MarkAudio => ({
  src: audio.src, durationMs: audio.durationMs, name: audio.name,
});
export const copyMarkCounter = (counter: MarkCounter): MarkCounter => defined({ ...counter });
