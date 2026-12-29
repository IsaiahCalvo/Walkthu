import { expect, it, vi } from "vitest";
import { signInParts } from "./sign-in-parts";
import { createStorageUrlSigner } from "./walkthrough-read-model/storage-urls";

const paths = Array.from({ length: 2300 }, (_, n) => `me/${n}.jpg`);
/** As Supabase: more than 1,000 in one call is refused. */
const createSignedUrls = vi.fn(async (some: string[]) =>
  some.length > 1000
    ? { data: null, error: { message: "body/paths must NOT have more than 1000 items" } }
    : { data: some.map((path) => ({ path, signedUrl: `https://files.test/${path}`, error: null })), error: null },
);

it("gives every photo of a very big walk its link, in as few calls as it can (KAL-1048)", async () => {
  const createSignedUrl = vi.fn();
  const signer = createStorageUrlSigner(
    { storage: { from: () => ({ createSignedUrls, createSignedUrl }) } } as never,
    { mediaR2Link: async () => null },
  );
  const links = await signer.signedMediaUrls(paths);
  expect(paths.filter((path) => !links.get(path))).toEqual([]);
  expect(createSignedUrls.mock.calls.map(([some]) => some.length)).toEqual([1000, 1000, 300]);
  expect(createSignedUrl).not.toHaveBeenCalled();
});

it("says so when a part fails", async () => {
  const sign = vi.fn(async (some: string[]) => (some.length < 1000 ? { data: null, error: "no" } : { data: some, error: null }));
  expect(await signInParts(sign, paths)).toEqual({ data: null, error: "no" });
});
