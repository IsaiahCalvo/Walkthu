// How a Node looks in an exported plan: the ring, fill, letters and picture
// its Category wears on the page (components/viewer/pin-layer/pin.tsx).

import { fetchFile } from "@/lib/fetch-file";
import { firstGrapheme } from "./unicode-text-appearance";

/** The ring a Node with no Category wears on the page. */
export const DEFAULT_NODE_COLOR = "#E07A5E";
const HEX_COLOR = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i;

export type NodePicture = {
  /** Where it is read from, until `src` holds it. */
  url?: string;
  /** PNG or JPEG data URL. */
  src?: string;
  width?: number;
  height?: number;
  /** The picture is the whole Node: no ring, no fill. */
  bare: boolean;
  /** As Adjust icon saves them: -1 to 1 is half a Node either way. */
  x: number;
  y: number;
  scale: number;
};

export type NodeLook = {
  /** null: none, as chosen in the Template. */
  ring: string | null;
  fill: string | null;
  ink: string;
  /** White letters with nothing behind them get a black edge. */
  outlined: boolean;
  glyph: string;
  picture?: NodePicture;
};

/** The columns of a Category that say how it looks. */
export type NodeLookSource = {
  name?: unknown;
  color?: unknown;
  fill_color?: unknown;
  text_color?: unknown;
  glyph?: unknown;
  icon_mode?: unknown;
  icon_offset_x?: unknown;
  icon_offset_y?: unknown;
  icon_scale?: unknown;
  icon_storage_path?: unknown;
  iconSignedUrl?: unknown;
};

export const NODE_LOOK_COLUMNS =
  "id,name,color,fill_color,text_color,glyph,icon_mode,icon_offset_x,icon_offset_y,icon_scale,icon_storage_path";

const hex = (value: unknown) => {
  const text = typeof value === "string" ? value.trim() : "";
  return HEX_COLOR.test(text) ? text : undefined;
};
/** null in the database is a colour taken away; anything unreadable falls back. */
const paint = (value: unknown, fallback: string) => (value === null ? null : (hex(value) ?? fallback));
const number = (value: unknown, fallback: number) =>
  typeof value === "number" && Number.isFinite(value) ? value : fallback;

function contrastInk(color: string): string {
  const full = color.length === 4 ? `#${[...color.slice(1)].map((c) => c + c).join("")}` : color;
  const [r, g, b] = [1, 3, 5].map((at) => Number.parseInt(full.slice(at, at + 2), 16)) as [number, number, number];
  return (r * 299 + g * 587 + b * 114) / 1000 >= 128 ? "#000000" : "#ffffff";
}

export function nodeLook(category: NodeLookSource | null | undefined, badge = ""): NodeLook {
  if (!category) return { ring: DEFAULT_NODE_COLOR, fill: "#ffffff", ink: DEFAULT_NODE_COLOR, outlined: false, glyph: badge };
  const ring = paint(category.color, DEFAULT_NODE_COLOR);
  const fill = paint(category.fill_color, "#ffffff");
  const ink = hex(category.text_color) ?? (fill === null ? (ring ? contrastInk(ring) : "#ffffff") : (ring ?? "#000000"));
  const url = typeof category.iconSignedUrl === "string" && category.icon_storage_path !== null ? category.iconSignedUrl : "";
  const glyph = typeof category.glyph === "string" ? category.glyph.trim() : "";
  return {
    ring,
    fill,
    ink,
    outlined: fill === null && ink.toLowerCase() === "#ffffff",
    glyph: glyph || firstGrapheme(typeof category.name === "string" ? category.name : ""),
    ...(url
      ? {
          picture: {
            url,
            bare: category.icon_mode === "fullbleed",
            x: number(category.icon_offset_x, 0),
            y: number(category.icon_offset_y, 0),
            scale: Math.max(0.05, number(category.icon_scale, 1)),
          },
        }
      : {}),
  };
}

/** Longer side, in pixels, of a picture on a Node: plenty for one 22 pt wide. */
const PICTURE_PX = 256;

/** Reads each Category's picture once. One that can't be read leaves the Node its letters. */
export async function loadNodePictures(
  nodes: readonly { look?: NodeLook }[],
  signal: AbortSignal,
  read: (url: string, signal: AbortSignal) => Promise<{ src: string; width: number; height: number } | null> = readPicture,
) {
  const looks = new Set(nodes.flatMap(({ look }) => (look?.picture && !look.picture.src ? [look] : [])));
  await Promise.all([...looks].map(async (look) => {
    try {
      const picture = await read(look.picture!.url!, AbortSignal.any([signal, AbortSignal.timeout(8_000)]));
      if (picture) Object.assign(look.picture!, picture);
      else delete look.picture;
    } catch {
      delete look.picture;
    }
  }));
  signal.throwIfAborted();
}

async function readPicture(url: string, signal: AbortSignal) {
  const response = await fetchFile(url, { signal });
  if (!response.ok) return null;
  const { pictureToPng } = await import("@/lib/inserted-image");
  return pictureToPng(await response.blob(), PICTURE_PX);
}
