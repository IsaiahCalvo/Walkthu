// @vitest-environment jsdom

import { IDBFactory } from "fake-indexeddb";
import { describe, expect, it } from "vitest";
import {
  dropPendingMedia,
  keepPendingMedia,
  listPendingMedia,
  renamePendingMediaNode,
} from "./pending-media";

function file(name = "door.jpg") {
  return new File(["jpeg-bytes"], name, { type: "image/jpeg", lastModified: 5 });
}

describe("photos kept on this device (KAL-688)", () => {
  it("keeps a photo with its name and type, per walkthrough", async () => {
    const env = { indexedDb: new IDBFactory() };
    expect(await keepPendingMedia({ localId: "a", walkthroughId: "w1", nodeId: "n1", kind: "photo", file: file(), savedAt: 1 }, env)).toBe(true);
    expect(await keepPendingMedia({ localId: "b", walkthroughId: "w2", nodeId: "n9", kind: "photo", file: file(), savedAt: 2 }, env)).toBe(true);
    const kept = await listPendingMedia("w1", env);
    expect(kept.map((m) => m.localId)).toEqual(["a"]);
    expect(kept[0]!.file.name).toBe("door.jpg");
    expect(kept[0]!.file.type).toBe("image/jpeg");
    expect(kept[0]!.file.size).toBe(10);
  });

  it("moves waiting photos to a Node's saved id, and forgets one on remove", async () => {
    const env = { indexedDb: new IDBFactory() };
    await keepPendingMedia({ localId: "a", walkthroughId: "w1", nodeId: "optimistic-1", kind: "photo", file: file() }, env);
    await keepPendingMedia({ localId: "b", walkthroughId: "w1", nodeId: "optimistic-1", kind: "video", file: file() }, env);
    await keepPendingMedia({ localId: "c", walkthroughId: "w1", nodeId: "other", kind: "photo", file: file() }, env);
    await renamePendingMediaNode("w1", "optimistic-1", "real-1", env);
    expect((await listPendingMedia("w1", env)).map((m) => m.nodeId).sort()).toEqual(["other", "real-1", "real-1"]);
    for (const id of ["a", "b", "c"]) await dropPendingMedia(id, env);
    expect(await listPendingMedia("w1", env)).toEqual([]);
  });

  it("says when the device can't keep it", async () => {
    expect(await keepPendingMedia({ localId: "a", walkthroughId: "w1", nodeId: "n1", kind: "photo", file: file() }, { indexedDb: null })).toBe(false);
  });
});
