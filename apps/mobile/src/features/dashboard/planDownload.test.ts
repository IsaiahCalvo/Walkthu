import { expect, it, vi } from "vitest";

vi.mock("react-native", () => ({ Linking: { openURL: vi.fn() }, Platform: { OS: "ios" }, Share: { share: vi.fn() } }));
vi.mock("expo-file-system/legacy", () => ({ cacheDirectory: null }));
vi.mock("@/lib/supabase", () => ({ supabase: {} }));

import { downloadDocuments } from "./planDownload";

const one = { id: "a", name: "Level 2" };
const two = { id: "b", name: "Annex" };

it("downloads each document's plan files one after another and says how it went, as Survey does", async () => {
  const notify = vi.fn();
  const save = vi.fn(async () => {});
  const list = vi.fn(async (doc: { id: string }) => doc.id === "a"
    ? [{ url: "https://x/1", name: "Level 2.pdf" }]
    : [{ url: "https://x/2", name: "Annex 1.pdf" }, { url: "https://x/3", name: "Annex 2.png" }]);
  expect(await downloadDocuments([one, two], notify, { list, save })).toEqual({ done: 2, failed: 0 });
  expect(save).toHaveBeenCalledTimes(3);
  expect(notify.mock.calls.map(([text]) => text)).toEqual(["Downloading 1 of 2…", "Downloading 2 of 2…", "Downloaded 2 documents"]);
});

it("names the document that couldn't be downloaded, or how many", async () => {
  const notify = vi.fn();
  const list = vi.fn(async () => { throw new Error("This document has no plan file."); });
  expect(await downloadDocuments([one], notify, { list, save: vi.fn() })).toEqual({ done: 0, failed: 1 });
  expect(notify).toHaveBeenLastCalledWith("Couldn’t download Level 2. Try again.");
  await downloadDocuments([one, two], notify, { list, save: vi.fn() });
  expect(notify).toHaveBeenLastCalledWith("Couldn’t download 2 of 2 documents. Try again.");
});
