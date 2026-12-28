import { IDBFactory } from "fake-indexeddb";
import { beforeEach, describe, expect, it } from "vitest";

import { newDeviceWalkthrough } from "./model";
import {
  addDeviceWalkthrough,
  listDeviceWalkthroughs,
  readDeviceWalkthrough,
  readDeviceWalkthroughBytes,
  removeDeviceWalkthrough,
  updateDeviceWalkthrough,
  type DeviceStoreEnv,
} from "./store";

const FLOOR = "44444444-4444-4444-8444-444444444444";
const ASSET = "55555555-5555-4555-8555-555555555555";

function fileOf(id: string, now: string) {
  return newDeviceWalkthrough({ id, floorId: FLOOR, assetId: ASSET, filename: `${id}.pdf`, size: 4, now });
}

function bytes() {
  return new Uint8Array([37, 80, 68, 70]).buffer;
}

let env: DeviceStoreEnv;

beforeEach(() => {
  env = { indexedDb: new IDBFactory() };
});

describe("the no-account file store", () => {
  it("keeps a file and its bytes, and reads them back", async () => {
    expect(await addDeviceWalkthrough(fileOf("a", "2026-11-16T12:00:00.000Z"), bytes(), env)).toBe(true);

    expect((await readDeviceWalkthrough("a", env))?.name).toBe("a");
    const kept = await readDeviceWalkthroughBytes("a", env);
    expect(kept && [...new Uint8Array(kept)]).toEqual([37, 80, 68, 70]);
    expect(await readDeviceWalkthrough("missing", env)).toBeNull();
    expect(await readDeviceWalkthroughBytes("missing", env)).toBeNull();
  });

  it("lists the files, newest change first", async () => {
    await addDeviceWalkthrough(fileOf("old", "2026-11-15T12:00:00.000Z"), bytes(), env);
    await addDeviceWalkthrough(fileOf("new", "2026-11-16T12:00:00.000Z"), bytes(), env);

    expect((await listDeviceWalkthroughs(env)).map((file) => file.id)).toEqual(["new", "old"]);
  });

  it("keeps showing every file when one saved record is damaged", async () => {
    await addDeviceWalkthrough(fileOf("good", "2026-11-16T12:00:00.000Z"), bytes(), env);
    const damaged = { id: "bad", filename: "Level 2.pdf", annotations: [null, { id: "m" }] };
    await addDeviceWalkthrough(damaged as unknown as ReturnType<typeof fileOf>, bytes(), env);

    expect((await listDeviceWalkthroughs(env)).map((file) => file.id)).toEqual(["good", "bad"]);
    expect(await readDeviceWalkthrough("bad", env)).toMatchObject({ name: "Level 2", annotations: [], pageOrder: [] });
    expect(await updateDeviceWalkthrough("bad", (file) => ({ file: { ...file, name: "Mended" }, result: true }), env)).toBe(true);
    expect((await readDeviceWalkthrough("bad", env))?.name).toBe("Mended");
  });

  it("changes the newest saved record, so a second change builds on the first", async () => {
    await addDeviceWalkthrough(fileOf("a", "2026-11-16T12:00:00.000Z"), bytes(), env);
    const bump = () =>
      updateDeviceWalkthrough(
        "a",
        (file) => ({ file: { ...file, pageOrderRevision: file.pageOrderRevision + 1 }, result: file.pageOrderRevision + 1 }),
        env,
      );

    expect(await Promise.all([bump(), bump()])).toEqual([1, 2]);
    expect((await readDeviceWalkthrough("a", env))?.pageOrderRevision).toBe(2);
  });

  it("saves nothing when the change hands back the same record", async () => {
    const file = fileOf("a", "2026-11-16T12:00:00.000Z");
    await addDeviceWalkthrough(file, bytes(), env);

    expect(await updateDeviceWalkthrough("a", (current) => ({ file: current, result: "refused" }), env)).toBe("refused");
    expect(await readDeviceWalkthrough("a", env)).toEqual(file);
  });

  it("says so when the file is gone", async () => {
    expect(await updateDeviceWalkthrough("missing", (file) => ({ file, result: true }), env)).toBeNull();
  });

  it("deletes a file with its bytes", async () => {
    await addDeviceWalkthrough(fileOf("a", "2026-11-16T12:00:00.000Z"), bytes(), env);

    expect(await removeDeviceWalkthrough("a", env)).toBe(true);
    expect(await readDeviceWalkthrough("a", env)).toBeNull();
    expect(await readDeviceWalkthroughBytes("a", env)).toBeNull();
    expect(await listDeviceWalkthroughs(env)).toEqual([]);
  });

  it("fails softly in a browser with no storage", async () => {
    const none: DeviceStoreEnv = { indexedDb: null };

    expect(await addDeviceWalkthrough(fileOf("a", "2026-11-16T12:00:00.000Z"), bytes(), none)).toBe(false);
    expect(await listDeviceWalkthroughs(none)).toEqual([]);
    expect(await readDeviceWalkthrough("a", none)).toBeNull();
    expect(await updateDeviceWalkthrough("a", (file) => ({ file, result: true }), none)).toBeNull();
    expect(await removeDeviceWalkthrough("a", none)).toBe(false);
  });
});
