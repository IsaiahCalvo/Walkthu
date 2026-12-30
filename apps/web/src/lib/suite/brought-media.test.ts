import { expect, it } from "vitest";
import { broughtClientId, broughtMarkId, broughtMediaId, broughtPage, broughtPageClientId, pageCameFrom } from "./brought-media";

it("keeps a photo's id from the job file, and nothing that isn't one (KAL-1055)", () => {
  expect(broughtMediaId(broughtClientId("photo-1"))).toBe("photo-1");
  for (const id of [null, undefined, "", "a/b", "x".repeat(201)]) expect(broughtClientId(id)).toBeNull();
  for (const id of [null, undefined, "", "8a4b", "job:", "job:a/b"]) expect(broughtMediaId(id)).toBeNull();
});

it("names a mark the way Survey does", async () => {
  // Survey's surveyWalkReturn1055.test.mjs holds the same id.
  await expect(broughtMarkId("11111111-1111-4111-8111-111111111111", "red-1")).resolves.toBe("27682f8e-e663-8e6f-bd78-46db3a96ea3e");
});

it("keeps the page of the job a plan was made from, and nothing that isn't one (KAL-1055)", () => {
  const plan = { app: "plot", jobId: "job-1", nativeId: "sheet-b01", part: "plan" } as const;
  expect(broughtPage(broughtPageClientId(plan))).toEqual(plan);
  const printed = { app: "survey", jobId: "job-1", nativeId: "doc-1" } as const;
  expect(broughtPage(broughtPageClientId(printed))).toEqual(printed);
  expect(broughtPageClientId(undefined)).toBeNull();
  for (const from of [{}, { ...plan, app: "other" }, { ...plan, jobId: "" }, { ...plan, nativeId: undefined }, { ...plan, nativeId: "x".repeat(201) }]) {
    expect(pageCameFrom(from)).toBeUndefined();
  }
  for (const id of [null, undefined, "", "8a4b", "job:photo-1", "job-page:", "job-page:{", "job-page:[]"]) expect(broughtPage(id)).toBeUndefined();
});
