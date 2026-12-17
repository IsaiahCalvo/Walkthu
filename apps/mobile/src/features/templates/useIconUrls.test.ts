import { beforeEach, describe, expect, it, vi } from "vitest";

const sign = vi.hoisted(() => vi.fn());
const signAll = async (paths: readonly string[]) => Object.fromEntries(paths.map((path) => [path, `https://signed/${path}`]));
vi.mock("@/lib/templateEdits", () => ({ signIconUrls: (paths: readonly string[]) => sign(paths) }));

import { freshIconUrl, iconFileName, resolveIconUrls, setIconFilesForTests } from "./useIconUrls";

function fakeFiles(onDisk: string[] = []) {
  const disk = new Set(onDisk);
  return {
    disk,
    files: {
      documentDirectory: "file:///docs/",
      getInfoAsync: vi.fn(async (uri: string) => ({ exists: disk.has(uri) })),
      makeDirectoryAsync: vi.fn(async () => undefined),
      downloadAsync: vi.fn(async (_from: string, to: string) => { disk.add(to); return { status: 200, uri: to }; }),
      moveAsync: vi.fn(async ({ from, to }: { from: string; to: string }) => { disk.delete(from); disk.add(to); }),
      deleteAsync: vi.fn(async (uri: string) => { disk.delete(uri); }),
    },
  };
}

const path = "me/templates/node-types/cat/abc.png";
const file = `file:///docs/category-icons/${iconFileName(path)}`;

beforeEach(() => {
  sign.mockReset();
  sign.mockImplementation(signAll);
});

describe("Category icons kept on the device (KAL-945)", () => {
  it("signs an icon once, keeps its file, then draws from the file with no signing", async () => {
    const fake = fakeFiles();
    setIconFilesForTests(fake.files);
    expect(await resolveIconUrls([path])).toEqual({ [path]: `https://signed/${path}` });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(fake.disk.has(file)).toBe(true);
    expect(freshIconUrl(path)).toBe(file);
    sign.mockClear();
    expect(await resolveIconUrls([path])).toEqual({ [path]: file });
    expect(sign).not.toHaveBeenCalled();
  });

  it("finds a file kept in an earlier session, offline too", async () => {
    const fake = fakeFiles([file]);
    setIconFilesForTests(fake.files);
    expect(await resolveIconUrls([path])).toEqual({ [path]: file });
    expect(sign).not.toHaveBeenCalled();
  });

  it("works with no file system, on signed addresses alone", async () => {
    setIconFilesForTests(null);
    expect(await resolveIconUrls([path])).toEqual({ [path]: `https://signed/${path}` });
    expect(iconFileName("a/b c.png")).toBe("a_b_c.png");
  });
});
