import { expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ user: vi.fn(), run: vi.fn(), admin: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/auth", () => ({ requireUser: mocks.user }));
vi.mock("@/lib/supabase-admin", () => ({ createSupabaseAdminClient: mocks.admin }));
vi.mock("@/lib/walkthrough-action-access", () => ({
  authorizeWalkthroughAction: async () => ({ walkthroughId: "shared-walk", organizationId: "org-test" }),
}));
vi.mock("@/utils/supabase/server", () => ({
  createClient: async () => {
    const query = {
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      is: vi.fn().mockReturnThis(),
      async maybeSingle() {
        return { data: {
          id: "same-take",
          storage_path: "same-audio.webm",
          ended_at: "2026-12-02T11:00:00Z",
          duration_ms: 1500,
          updated_at: "2026-12-02T11:00:01Z",
        }, error: null };
      },
    };
    return { from: () => query };
  },
}));
vi.mock("@/lib/transcription-job-worker", () => ({ executeTranscriptionJob: mocks.run }));

import { transcribeWalkthroughAudioAction } from "./transcript-actions";

it("runs one transcription when two editors request the same recording revision", async () => {
  const rows: Record<string, unknown>[] = [];
  mocks.admin.mockReturnValue({
    from(table: string) {
      if (table !== "ai_jobs") throw new Error("Unexpected table " + table);
      const filters = new Map<string, unknown>();
      let inserted: Record<string, unknown> | null = null;
      return {
        select() { return this; },
        eq(column: string, value: unknown) {
          filters.set(column, value);
          return this;
        },
        in() { return this; },
        order() { return this; },
        limit() { return this; },
        async maybeSingle() {
          const data = rows.find((row) =>
            [...filters].every(([field, value]) => row[field] === value));
          return { data: data ?? null, error: null };
        },
        insert(value: Record<string, unknown>) {
          inserted = { ...value, id: "job-" + rows.length, attempts: 0 };
          rows.push(inserted);
          return this;
        },
        async single() { return { data: inserted, error: null }; },
      };
    },
    rpc(_name: string, { p_job_id }: { p_job_id: string }) {
      return {
        async maybeSingle() {
          const job = rows.find((row) => row.id === p_job_id)!;
          // Like walkthru.claim_ai_job: a claim sets the lock time.
          Object.assign(job, { status: "running", attempts: 1, locked_at: new Date().toISOString() });
          return { data: { job, attempt: { id: p_job_id + "-attempt" } }, error: null };
        },
      };
    },
  });
  mocks.user
    .mockResolvedValueOnce({ id: "editor-a", accountPlan: "pro", billingPlanId: "pro_50" })
    .mockResolvedValueOnce({ id: "editor-b", accountPlan: "pro", billingPlanId: "pro_50" });

  let firstEntered!: () => void;
  const firstStarted = new Promise<void>((resolve) => { firstEntered = resolve; });
  let finishFirst!: () => void;
  const finishGate = new Promise<void>((resolve) => { finishFirst = resolve; });
  mocks.run.mockImplementation(async ({ ownerId }) => {
    if (ownerId === "editor-a") {
      firstEntered();
      await finishGate;
    }
    return { ok: true };
  });

  const input = { walkthroughId: "shared-walk", recordingId: "same-take", mode: "offline" } as const;
  const first = transcribeWalkthroughAudioAction(input);
  await firstStarted;
  await transcribeWalkthroughAudioAction(input).finally(finishFirst);
  await first;

  expect(mocks.run.mock.calls.map(([input]) => input.ownerId)).toEqual(["editor-a"]);
});
