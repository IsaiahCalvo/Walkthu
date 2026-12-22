import { describe, expect, it, vi } from "vitest";

vi.mock("react-native", () => ({ Platform: { OS: "ios" }, Share: { share: vi.fn() } }));
vi.mock("expo-file-system/legacy", () => ({ cacheDirectory: "file:///cache/", EncodingType: { Base64: "base64" } }));

import { createShellFileSaver, safeShellFileName, type ShellFileStore } from "./shellFiles";

function fakeStore(overrides: Partial<ShellFileStore> = {}) {
  const written: string[] = [];
  const store: ShellFileStore = {
    create: vi.fn(async (name) => `file:///cache/a/${name}`),
    append: vi.fn(async (_uri, data) => { written.push(data); }),
    present: vi.fn(async () => undefined),
    remove: vi.fn(async () => undefined),
    ...overrides,
  };
  return { store, written };
}
const chunk = (index: number, last: boolean, data: string, id = "f1") =>
  ({ v: 1, type: "file-chunk", id, index, last, name: "Level 1.pdf", mime: "application/pdf", data }) as const;

describe("saving the web screens' files", () => {
  it("writes the pieces in order, shows the file once, then clears it", async () => {
    const { store, written } = fakeStore();
    const answer = vi.fn();
    const saver = createShellFileSaver(answer, store);
    void saver.take(chunk(0, false, "AAAA"));
    await saver.take(chunk(1, true, "BBBB"));
    expect(written).toEqual(["AAAA", "BBBB"]);
    expect(store.present).toHaveBeenCalledExactlyOnceWith("file:///cache/a/Level 1.pdf", "Level 1.pdf", "application/pdf");
    expect(store.remove).toHaveBeenCalledOnce();
    expect(answer.mock.calls).toEqual([["f1", true]]);
  });

  it("answers once when a write fails, and still takes the next file", async () => {
    let full = true;
    const { store } = fakeStore({ append: vi.fn(async () => { if (full) throw new Error("full"); }) });
    const answer = vi.fn();
    const saver = createShellFileSaver(answer, store);
    void saver.take(chunk(0, false, "AAAA"));
    await saver.take(chunk(1, true, "BBBB"));
    expect(answer.mock.calls).toEqual([["f1", false]]);
    expect(store.present).not.toHaveBeenCalled();
    full = false;
    await saver.take(chunk(0, true, "CCCC", "f2"));
    expect(answer.mock.calls[1]).toEqual(["f2", true]);
  });

  it("keeps a file name safe and its ending", () => {
    expect(safeShellFileName("a/b:c.pdf")).toBe("a b c.pdf");
    expect(safeShellFileName("../../x.csv")).toBe("x.csv");
    expect(safeShellFileName("")).toBe("Walkthru file");
    expect(safeShellFileName(`${"n".repeat(300)}.pdf`)).toHaveLength(124);
  });
});
