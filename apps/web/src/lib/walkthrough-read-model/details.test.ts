import { describe, expect, it, vi } from "vitest";

const { createClientMock } = vi.hoisted(() => ({
  createClientMock: vi.fn(),
}));

vi.mock("@/utils/supabase/server", () => ({
  createClient: createClientMock,
}));

import { getWalkthroughDetails } from "./details";

describe("walkthrough detail query shape", () => {
  it("loads notes through walkthrough RLS without owner-only filtering", async () => {
    const queries: QueryForTest[] = [];
    const supabase = {
      from: vi.fn((table: string) => {
        const query = makeQuery(table);
        queries.push(query);
        return query;
      }),
      storage: {
        from: vi.fn(() => ({
          createSignedUrls: vi.fn(async () => ({ data: [], error: null })),
        })),
      },
    };
    createClientMock.mockResolvedValueOnce(supabase);

    await getWalkthroughDetails("walkthrough-1");

    const notesQuery = queries.find((query) => query.table === "notes");
    expect(notesQuery?.eq).toHaveBeenCalledWith("walkthrough_id", "walkthrough-1");
    const notesEqCalls =
      (notesQuery?.eq.mock.calls as unknown as Array<[string, unknown]>) ?? [];
    expect(notesEqCalls.some(([column]) => column === "owner_id")).toBe(false);
  });
});

type QueryForTest = ReturnType<typeof makeQuery>;

function makeQuery(table: string) {
  const query = {
    table,
    select: vi.fn(() => query),
    eq: vi.fn(() => query),
    is: vi.fn(() => query),
    order: vi.fn(() => query),
    maybeSingle: vi.fn(async () => ({
      data:
        table === "walkthroughs"
          ? {
              id: "walkthrough-1",
              name: "Org walkthrough",
              address: null,
              status: "draft",
              updated_at: "2026-05-31T00:00:00.000Z",
              owner_id: "owner-1",
            }
          : null,
      error: null,
    })),
    then: (
      resolve: (value: { data: unknown[]; error: null }) => unknown,
      reject?: (reason: unknown) => unknown,
    ) => Promise.resolve({ data: rowsForTable(table), error: null }).then(resolve, reject),
  };
  return query;
}

function rowsForTable(table: string) {
  if (table === "notes") {
    return [
      {
        id: "note-1",
        node_id: "node-1",
        floor_id: null,
        walkthrough_id: "walkthrough-1",
        input_kind: "typed",
        text: "Org-member note",
        updated_at: "2026-05-31T00:00:00.000Z",
        created_during_recording_id: null,
      },
    ];
  }
  return [];
}
