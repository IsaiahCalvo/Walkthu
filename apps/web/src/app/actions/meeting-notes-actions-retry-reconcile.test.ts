import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { MeetingDocumentJson } from "@walkthrough/shared";

const mocks = vi.hoisted(() => ({
  createClient: vi.fn(),
  requireUser: vi.fn(),
  revalidatePath: vi.fn(),
  authorizeWalkthroughAction: vi.fn(),
}));

vi.mock("@/utils/supabase/server", () => ({
  createClient: mocks.createClient,
}));

vi.mock("@/lib/auth", () => ({
  requireUser: mocks.requireUser,
}));

vi.mock("next/cache", () => ({
  revalidatePath: mocks.revalidatePath,
}));

vi.mock("@/lib/walkthrough-action-access", () => ({
  authorizeWalkthroughAction: mocks.authorizeWalkthroughAction,
}));

import { updateMeetingNotesDocumentAction } from "./transcript-actions";

const BASE_UPDATED_AT = "2026-12-01T12:00:00.000Z";
const COMMITTED_UPDATED_AT = "2026-12-01T12:01:00.000Z";

const DRAFT_DOC: MeetingDocumentJson = {
  type: "doc",
  content: [
    {
      type: "heading",
      attrs: { level: 2 },
      content: [{ type: "text", text: "Key Outcomes" }],
    },
    {
      type: "paragraph",
      content: [{ type: "text", text: "Lobby camera verified." }],
    },
    {
      type: "paragraph",
      content: [{ type: "text", text: "Added offline line." }],
    },
  ],
};

// Same document with reordered object keys, as returned by PostgreSQL jsonb.
const REORDERED_STORED_DOC = {
  content: [
    {
      content: [{ text: "Key Outcomes", type: "text" }],
      attrs: { level: 2 },
      type: "heading",
    },
    {
      content: [{ text: "Lobby camera verified.", type: "text" }],
      type: "paragraph",
    },
    {
      content: [{ text: "Added offline line.", type: "text" }],
      type: "paragraph",
    },
  ],
  type: "doc",
} as unknown as MeetingDocumentJson;

const CONCURRENT_DOC: MeetingDocumentJson = {
  type: "doc",
  content: [
    {
      type: "heading",
      attrs: { level: 2 },
      content: [{ type: "text", text: "Key Outcomes" }],
    },
    {
      type: "paragraph",
      content: [{ type: "text", text: "Edited from another tab." }],
    },
  ],
};

type StoredRow = {
  id: string;
  walkthrough_id: string;
  document_json: MeetingDocumentJson;
  updated_at: string;
  deleted_at: string | null;
  superseded_at: string | null;
};

function createInsightSupabaseMock(initialRow: StoredRow | null) {
  let storedRow = initialRow ? { ...initialRow } : null;
  const updateAttempts: Array<{
    payload: Record<string, unknown>;
    eqFilters: Array<[string, unknown]>;
    matched: boolean;
  }> = [];
  const selectQueries: Array<{ columns: string }> = [];

  return {
    getRow: () => storedRow,
    updateAttempts,
    selectQueries,
    from(table: string) {
      if (table !== "transcript_insights") {
        throw new Error(`Unexpected table: ${table}`);
      }
      return {
        update(payload: Record<string, unknown>) {
          const eqFilters: Array<[string, unknown]> = [];
          const isFilters: Array<[string, unknown]> = [];
          const builder = {
            eq(column: string, value: unknown) {
              eqFilters.push([column, value]);
              return builder;
            },
            is(column: string, value: unknown) {
              isFilters.push([column, value]);
              return builder;
            },
            select() {
              return builder;
            },
            maybeSingle: vi.fn(async () => {
              const matches =
                storedRow !== null &&
                eqFilters.every(
                  ([col, val]) =>
                    (storedRow as Record<string, unknown>)[col] === val,
                ) &&
                isFilters.every(
                  ([col, val]) =>
                    (storedRow as Record<string, unknown>)[col] === val,
                );
              updateAttempts.push({ payload, eqFilters, matched: matches });
              if (!matches || !storedRow) {
                return { data: null, error: null };
              }
              storedRow = {
                ...storedRow,
                document_json: payload.document_json as MeetingDocumentJson,
                updated_at: COMMITTED_UPDATED_AT,
              };
              return {
                data: {
                  document_json: storedRow.document_json,
                  updated_at: storedRow.updated_at,
                },
                error: null,
              };
            }),
          };
          return builder;
        },
        select(columns: string) {
          selectQueries.push({ columns });
          const eqFilters: Array<[string, unknown]> = [];
          const isFilters: Array<[string, unknown]> = [];
          const builder = {
            eq(column: string, value: unknown) {
              eqFilters.push([column, value]);
              return builder;
            },
            is(column: string, value: unknown) {
              isFilters.push([column, value]);
              return builder;
            },
            maybeSingle: vi.fn(async () => {
              const matches =
                storedRow !== null &&
                eqFilters.every(
                  ([col, val]) =>
                    (storedRow as Record<string, unknown>)[col] === val,
                ) &&
                isFilters.every(
                  ([col, val]) =>
                    (storedRow as Record<string, unknown>)[col] === val,
                );
              if (!matches || !storedRow) {
                return { data: null, error: null };
              }
              return {
                data: {
                  document_json: storedRow.document_json,
                  updated_at: storedRow.updated_at,
                  superseded_at: storedRow.superseded_at,
                },
                error: null,
              };
            }),
          };
          return builder;
        },
      };
    },
  };
}

describe("meeting notes save guard and lost-reply retry reconciliation (#582)", () => {
  beforeEach(() => {
    mocks.requireUser.mockResolvedValue({ id: "owner-1" });
    mocks.authorizeWalkthroughAction.mockResolvedValue({
      walkthroughId: "walk-1",
      organizationId: null,
      actorId: "owner-1",
      canRead: true,
      canWrite: true,
      canManage: true,
    });
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it("saves once with an atomic updated_at guard on Retry after an offline failure", async () => {
    const supabase = createInsightSupabaseMock({
      id: "insight-1",
      walkthrough_id: "walk-1",
      document_json: { type: "doc", content: [] },
      updated_at: BASE_UPDATED_AT,
      deleted_at: null,
      superseded_at: null,
    });
    mocks.createClient.mockResolvedValue(supabase);

    const result = await updateMeetingNotesDocumentAction({
      walkthroughId: "walk-1",
      insightId: "insight-1",
      documentJson: DRAFT_DOC,
      expectedUpdatedAt: BASE_UPDATED_AT,
      isRetry: true,
    });

    expect(result).toEqual({
      ok: true,
      documentJson: DRAFT_DOC,
      updatedAt: COMMITTED_UPDATED_AT,
    });
    expect(supabase.updateAttempts).toHaveLength(1);
    expect(supabase.updateAttempts[0]?.matched).toBe(true);
    expect(supabase.updateAttempts[0]?.eqFilters).toContainEqual([
      "updated_at",
      BASE_UPDATED_AT,
    ]);
    expect(supabase.selectQueries).toHaveLength(0);
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/walkthroughs/walk-1");
  });

  it("confirms a lost-reply Retry without a second write when stored jsonb equals the draft", async () => {
    const supabase = createInsightSupabaseMock({
      id: "insight-1",
      walkthrough_id: "walk-1",
      document_json: REORDERED_STORED_DOC,
      updated_at: COMMITTED_UPDATED_AT,
      deleted_at: null,
      superseded_at: null,
    });
    mocks.createClient.mockResolvedValue(supabase);

    const result = await updateMeetingNotesDocumentAction({
      walkthroughId: "walk-1",
      insightId: "insight-1",
      documentJson: DRAFT_DOC,
      expectedUpdatedAt: BASE_UPDATED_AT,
      isRetry: true,
    });

    expect(result).toEqual({
      ok: true,
      documentJson: REORDERED_STORED_DOC,
      updatedAt: COMMITTED_UPDATED_AT,
    });
    expect(supabase.updateAttempts).toHaveLength(1);
    expect(supabase.updateAttempts[0]?.matched).toBe(false);
    expect(supabase.selectQueries).toHaveLength(1);
    expect(supabase.getRow()?.updated_at).toBe(COMMITTED_UPDATED_AT);
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/walkthroughs/walk-1");
  });

  it("reports a conflict and never overwrites on a real concurrent edit during Retry", async () => {
    const supabase = createInsightSupabaseMock({
      id: "insight-1",
      walkthrough_id: "walk-1",
      document_json: CONCURRENT_DOC,
      updated_at: COMMITTED_UPDATED_AT,
      deleted_at: null,
      superseded_at: null,
    });
    mocks.createClient.mockResolvedValue(supabase);

    const result = await updateMeetingNotesDocumentAction({
      walkthroughId: "walk-1",
      insightId: "insight-1",
      documentJson: DRAFT_DOC,
      expectedUpdatedAt: BASE_UPDATED_AT,
      isRetry: true,
    });

    expect(result).toEqual({
      ok: false,
      conflict: true,
      reason: "Summary changed. Refresh and try again.",
    });
    expect(supabase.updateAttempts).toHaveLength(1);
    expect(supabase.updateAttempts[0]?.matched).toBe(false);
    expect(supabase.getRow()?.document_json).toEqual(CONCURRENT_DOC);
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("reports a conflict on a non-retry save even if the stored document happens to match", async () => {
    const supabase = createInsightSupabaseMock({
      id: "insight-1",
      walkthrough_id: "walk-1",
      document_json: REORDERED_STORED_DOC,
      updated_at: COMMITTED_UPDATED_AT,
      deleted_at: null,
      superseded_at: null,
    });
    mocks.createClient.mockResolvedValue(supabase);

    const result = await updateMeetingNotesDocumentAction({
      walkthroughId: "walk-1",
      insightId: "insight-1",
      documentJson: DRAFT_DOC,
      expectedUpdatedAt: BASE_UPDATED_AT,
    });

    expect(result).toEqual({
      ok: false,
      conflict: true,
      reason: "Summary changed. Refresh and try again.",
    });
    expect(supabase.updateAttempts[0]?.matched).toBe(false);
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("reports a conflict on Retry if the insight was superseded", async () => {
    const supabase = createInsightSupabaseMock({
      id: "insight-1",
      walkthrough_id: "walk-1",
      document_json: DRAFT_DOC,
      updated_at: COMMITTED_UPDATED_AT,
      deleted_at: null,
      superseded_at: COMMITTED_UPDATED_AT,
    });
    mocks.createClient.mockResolvedValue(supabase);

    const result = await updateMeetingNotesDocumentAction({
      walkthroughId: "walk-1",
      insightId: "insight-1",
      documentJson: DRAFT_DOC,
      expectedUpdatedAt: BASE_UPDATED_AT,
      isRetry: true,
    });

    expect(result).toEqual({
      ok: false,
      conflict: true,
      reason: "Summary changed. Refresh and try again.",
    });
  });

  it("returns not found when the insight is missing or soft-deleted", async () => {
    const supabase = createInsightSupabaseMock(null);
    mocks.createClient.mockResolvedValue(supabase);

    const result = await updateMeetingNotesDocumentAction({
      walkthroughId: "walk-1",
      insightId: "insight-1",
      documentJson: DRAFT_DOC,
      expectedUpdatedAt: BASE_UPDATED_AT,
      isRetry: true,
    });

    expect(result).toEqual({
      ok: false,
      reason: "Summary not found.",
    });
  });

  it("rejects an invalid expectedUpdatedAt before touching the database", async () => {
    const supabase = createInsightSupabaseMock(null);
    mocks.createClient.mockResolvedValue(supabase);

    const result = await updateMeetingNotesDocumentAction({
      walkthroughId: "walk-1",
      insightId: "insight-1",
      documentJson: DRAFT_DOC,
      expectedUpdatedAt: "not-a-timestamp",
    });

    expect(result).toEqual({
      ok: false,
      reason: "This Summary couldn’t be read. Refresh and try again.",
    });
    expect(supabase.updateAttempts).toHaveLength(0);
  });
});
