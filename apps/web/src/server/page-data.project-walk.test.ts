import { beforeEach, expect, it, vi } from "vitest";
import { handleSurveyProjectWalkDataRequest } from "./page-data";

const PROJECT = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";
const WALK = "33333333-3333-4333-8333-333333333333";

const db = vi.hoisted(() => ({ rpcError: null as unknown, own: null as unknown, links: [] as unknown[] }));
vi.mock("@/lib/auth", () => ({
  getCurrentUser: async () => ({ id: "ann" }), getCurrentUserProfile: vi.fn(), getCurrentUserResult: vi.fn(),
}));
/** A query that answers `data` whatever filters are put on it. */
const query = (data: () => unknown) => {
  const chain: Record<string, unknown> = {
    maybeSingle: async () => ({ data: data(), error: null }),
    then: (done: (value: unknown) => unknown) => done({ data: data(), error: null }),
  };
  for (const filter of ["select", "eq", "neq", "is", "order", "limit"]) chain[filter] = () => chain;
  return chain;
};
vi.mock("@/utils/supabase/server", () => ({
  createClient: async () => ({
    rpc: async () => ({ data: [], error: db.rpcError }),
    from: () => query(() => db.own),
    schema: () => ({ from: () => query(() => db.links) }),
  }),
}));

const ask = async () => {
  const res = await handleSurveyProjectWalkDataRequest(PROJECT, WALK);
  return { status: res.status, body: await res.json() };
};
beforeEach(() => Object.assign(db, { rpcError: null, own: null, links: [] }));

it("sends a link to a walk that left the project to the walk's own page, for someone on the walk", async () => {
  Object.assign(db, { own: { id: WALK }, links: [{ project_id: OTHER }] });
  expect(await ask()).toEqual({ status: 200, body: { movedTo: `/walkthroughs/${WALK}` } });
});

it("else sends it to the project that holds the walk now", async () => {
  db.links = [{ project_id: OTHER }];
  expect(await ask()).toEqual({ status: 200, body: { movedTo: `/survey-projects/${OTHER}/walks/${WALK}` } });
});

it("says not found only when the server answered", async () => {
  expect((await ask()).status).toBe(404);
  db.rpcError = { message: "timeout" };
  expect((await ask()).status).toBe(503);
});
