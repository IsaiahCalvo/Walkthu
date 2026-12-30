import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import { writeWalkPackageZip, type WalkPackageZipInput } from "./walk-package-zip";

// A 1x1 PNG, used as both the plan and a photo.
const PNG = Uint8Array.from(
  atob("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=="),
  (c) => c.charCodeAt(0),
);
const VIDEO = new Uint8Array([0, 0, 0, 24, 102, 116, 121, 112]);

function input(overrides: Partial<WalkPackageZipInput> = {}): WalkPackageZipInput {
  const files: Record<string, Uint8Array> = {
    "w/plan.png": PNG,
    "u/walkthroughs/walk-1/nodes/n1/photos/m-photo.JPG": PNG,
    "u/walkthroughs/walk-1/nodes/n1/videos/m-video.mp4": VIDEO,
    "u/walkthroughs/walk-1/nodes/n2/photos/m-plain.jpg": PNG,
  };
  return {
    walk: { id: "walk-1", name: "Collier NYC" },
    floors: [
      { id: "f1", name: "Level 1", level_index: 0, active_asset_id: "a", floor_assets: [{ id: "a", format: "png", storage_path: "w/plan.png", width: 1, height: 1 }] },
    ],
    pageOrder: null,
    nodes: [
      { id: "n1", floorId: "f1", nodeTypeId: "cam", title: "C-1", pageIndex: 0, xPct: 0.1, yPct: 0.2, suiteDeviceId: "s1" },
      { id: "n2", floorId: "f1", nodeTypeId: null, title: "Note", pageIndex: 0, xPct: 0.5, yPct: 0.5 },
    ],
    categories: [{ id: "cam", name: "Camera" }],
    pageLocations: [],
    media: [
      { id: "m-photo", nodeId: "n1", kind: "photo", capturedAtMs: Date.UTC(2026, 11, 1, 9), storagePath: "u/walkthroughs/walk-1/nodes/n1/photos/m-photo.JPG" },
      { id: "m-video", nodeId: "n1", kind: "video", capturedAtMs: Date.UTC(2026, 11, 1, 10), storagePath: "u/walkthroughs/walk-1/nodes/n1/videos/m-video.mp4" },
      { id: "m-plain", nodeId: "n2", kind: "photo", capturedAtMs: Date.UTC(2026, 11, 1, 11), storagePath: "u/walkthroughs/walk-1/nodes/n2/photos/m-plain.jpg" },
    ],
    download: async (path) => files[path] ?? null,
    exportedAt: "2026-12-02T12:00:00.000Z",
    ...overrides,
  };
}

async function open(bytes: Uint8Array) {
  const zip = await JSZip.loadAsync(bytes);
  const pkg = JSON.parse(await zip.file("package.json")!.async("string"));
  return { zip, pkg };
}

describe("Send to Plot carries a device's photos and videos (#585)", () => {
  it("puts each file under media/ and names it from the device and the media list", async () => {
    const { zip, pkg } = await open((await writeWalkPackageZip(input())).bytes);

    expect(pkg.items).toHaveLength(1);
    expect(pkg.items[0].mediaIds).toEqual(["m-photo", "m-video"]);
    expect(pkg.media).toEqual([
      { mediaId: "m-photo", kind: "photo", file: "media/m-photo.jpg", capturedAt: "2026-12-01T09:00:00.000Z", suiteId: "s1", source: { app: "walkthru", nativeId: "m-photo" } },
      { mediaId: "m-video", kind: "video", file: "media/m-video.mp4", capturedAt: "2026-12-01T10:00:00.000Z", suiteId: "s1", source: { app: "walkthru", nativeId: "m-video" } },
    ]);
    expect(await zip.file("media/m-photo.jpg")!.async("uint8array")).toEqual(PNG);
    expect(await zip.file("media/m-video.mp4")!.async("uint8array")).toEqual(VIDEO);
  });

  it("leaves a plain Node's media in Walkthru", async () => {
    const { zip, pkg } = await open((await writeWalkPackageZip(input())).bytes);
    expect(pkg.media.map((m: { mediaId: string }) => m.mediaId)).not.toContain("m-plain");
    expect(zip.file("media/m-plain.jpg")).toBeNull();
  });

  it("says so when a file can't be read, and lists only the files it holds", async () => {
    const base = input();
    const { zip, pkg } = await open(
      (
        await writeWalkPackageZip({
          ...base,
          download: async (path) => (path.endsWith("m-video.mp4") ? null : base.download(path)),
        })
      ).bytes,
    );
    expect(pkg.items[0].mediaIds).toEqual(["m-photo"]);
    expect(pkg.media).toHaveLength(1);
    expect(zip.file("media/m-video.mp4")).toBeNull();
    expect(pkg.notes.join(" ")).toContain("1 photo, video or recording could not be read");
  });

  // Codex on PR 601: with the media list unreadable (a 503), the file went
  // out with every photo dropped and no word about it.
  it("says so when the list of photos and videos could not be read", async () => {
    const { pkg } = await open(
      (await writeWalkPackageZip(input({ media: [], mediaUnreadable: true }))).bytes,
    );

    expect(pkg.media ?? []).toEqual([]);
    expect(pkg.notes).toContain(
      "The walk's photos, videos and recordings could not be read, so none are in this file. They stay in Walkthru.",
    );
  });

  it("adds no such word when the list was read", async () => {
    const { pkg } = await open((await writeWalkPackageZip(input())).bytes);
    expect((pkg.notes ?? []).join(" ")).not.toContain("photos and videos could not be read");
  });
});

describe("Send to Plot carries a device's recordings (#742)", () => {
  const audio = (id: string, name = "note.m4a") => ({ id, nodeId: "n1", kind: "audio" as const, capturedAtMs: 0, storagePath: `u/${name}` });

  it("puts a recording under media/ like a photo", async () => {
    const { zip, pkg } = await open((await writeWalkPackageZip(input({
      media: [audio("m-audio")], download: async (path) => (path.endsWith(".m4a") ? VIDEO : PNG),
    }))).bytes);
    expect(pkg.items[0].mediaIds).toEqual(["m-audio"]);
    expect(pkg.media).toMatchObject([{ mediaId: "m-audio", kind: "audio", file: "media/m-audio.m4a", suiteId: "s1" }]);
    expect(await zip.file("media/m-audio.m4a")!.async("uint8array")).toEqual(VIDEO);
  });

  it("leaves out a recording that would make the file too big to open, and says so", async () => {
    const big = new Uint8Array(80 * 1024 * 1024);
    const photo = { id: "m-photo", nodeId: "n1", kind: "photo" as const, capturedAtMs: 9, storagePath: "u/photo.jpg" };
    const { package: pkg, mediaLeftOut } = await writeWalkPackageZip(input({
      media: [audio("m-1"), audio("m-2"), photo], download: async (path) => (path.endsWith(".m4a") ? big : PNG),
    }));
    expect(pkg.media.map(({ mediaId }) => mediaId)).toEqual(["m-photo", "m-1"]);
    expect(mediaLeftOut).toBe(1);
    expect(pkg.notes?.join(" ")).toContain("1 recording would make this file too big to open in Plot");
  }, 30_000);

  it("leaves out the videos that would make the file too big, never a photo that fits", async () => {
    const big = new Uint8Array(80 * 1024 * 1024);
    const one = (id: string, kind: "photo" | "video") => ({ id, nodeId: "n1", kind, capturedAtMs: 0, storagePath: `u/${id}.${kind === "video" ? "mp4" : "jpg"}` });
    const { package: pkg, mediaLeftOut } = await writeWalkPackageZip(input({
      media: [one("v-1", "video"), one("v-2", "video"), one("p-1", "photo")], download: async (path) => (path.endsWith(".mp4") ? big : PNG),
    }));
    expect(pkg.media.map(({ mediaId }) => mediaId)).toEqual(["p-1", "v-1"]);
    expect(mediaLeftOut).toBe(1);
    expect(pkg.notes?.join(" ")).toContain("1 photo or video would make this file too big to open in Plot, so it is left out. It stays in Walkthru.");
  }, 30_000);
});

describe("the file says which media it could not take (KAL-1055)", () => {
  const whole = input();
  const unread = async (path: string) => (path.endsWith("m-video.mp4") ? null : whole.download(path));
  const leftOut = async (over: Partial<WalkPackageZipInput>) => (await open((await writeWalkPackageZip({ ...input(), ...over })).bytes)).pkg.mediaLeftOut;

  it("names none when all went", async () => {
    expect(await leftOut({})).toEqual([]);
  });

  it("names one that could not be read, by its own id and the id it came with from a job", async () => {
    expect(await leftOut({ download: unread })).toEqual(["m-video"]);
    const media = (whole.media ?? []).map((one) => (one.id === "m-video" ? { ...one, clientId: "job:v-first" } : one));
    expect(await leftOut({ download: unread, media })).toEqual(["m-video", "v-first"]);
  });

  it("says nothing when the list itself may miss some", async () => {
    expect(await leftOut({ media: [], mediaUnreadable: true })).toBeUndefined();
    expect(await leftOut({ mediaMayMiss: true })).toBeUndefined();
  });

  it("reads four files at a time and keeps them in order (KAL-1055)", async () => {
    let now = 0;
    let most = 0;
    const ids = Array.from({ length: 10 }, (_, at) => `m-${at}`);
    const base = input();
    const { pkg } = await open((await writeWalkPackageZip(input({
      media: ids.map((id, at) => ({ id, nodeId: "n1", kind: "photo", capturedAtMs: Date.UTC(2026, 11, 1, 9, at), storagePath: `photos/${id}.jpg` })),
      download: async (path) => {
        if (!path.startsWith("photos/")) return base.download(path);
        now += 1;
        most = Math.max(most, now);
        // The first ones take the longest.
        await new Promise((done) => setTimeout(done, 20 - Number(path.slice(9, 10))));
        now -= 1;
        return PNG;
      },
    }))).bytes);
    expect(most).toBe(4);
    expect(pkg.media.map((m: { mediaId: string }) => m.mediaId)).toEqual(ids);
  });
});
