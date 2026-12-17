import { expect, it, vi } from "vitest";

vi.mock("expo-file-system/legacy", () => ({}));

const { iconsForPage } = await import("./phonePlanIcons");

it("copies kept icons under the page's root once, keeps signed links, and leaves the rest out", async () => {
  const files = new Set<string>();
  const deps = {
    exists: async (path: string) => files.has(path),
    makeDir: vi.fn(async () => undefined),
    copy: vi.fn(async (_from: string, to: string) => void files.add(to)),
  };
  const root = "file:///docs/phone-plan-root/";
  const urls = {
    "a.png": "file:///docs/category-icons/a.png",
    "b.png": "https://project.supabase.co/storage/v1/object/sign/b.png?token=t",
    "c.png": "file:///docs/category-icons/../../secret",
    "d.png": "content://elsewhere/d.png",
  };
  const expected = { "a.png": `${root}icons/a.png`, "b.png": urls["b.png"] };
  await expect(iconsForPage(urls, root, deps)).resolves.toEqual(expected);
  await expect(iconsForPage(urls, root, deps)).resolves.toEqual(expected);
  expect(deps.copy).toHaveBeenCalledTimes(1);
  expect(deps.copy).toHaveBeenCalledWith("file:///docs/category-icons/a.png", `${root}icons/a.png`);
});
