// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FormValueRow } from "@/lib/form-values";

const db = vi.hoisted(() => ({
  rows: [] as Array<Record<string, unknown>>,
  readError: null as { code: string } | null,
  writeError: null as { code: string } | null,
  offline: false,
  writes: 0,
  note: null as (() => void) | null,
}));

vi.mock("@/lib/row-notes", () => ({
  listenToRowNotes: (_client: unknown, { onNote }: { onNote: () => void }) => {
    db.note = onNote;
    return () => {
      db.note = null;
    };
  },
}));
vi.mock("@/utils/supabase/client", () => ({
  createClient: () => ({
    channel: () => ({}),
    from: () => ({
      select: () => ({
        eq: () => ({
          order: () => ({
            range: async () => {
              if (db.offline) return { data: null, error: { code: "" } };
              return db.readError ? { data: null, error: db.readError } : { data: db.rows.map((row) => ({ ...row })), error: null };
            },
          }),
        }),
      }),
      upsert: async (rows: Array<Record<string, unknown>>) => {
        if (db.offline) return { error: { code: "" } };
        if (db.writeError) return { error: db.writeError };
        db.writes += 1;
        for (const row of rows) {
          db.rows = [...db.rows.filter((other) => other.field_id !== row.field_id), row];
        }
        return { error: null };
      },
    }),
  }),
}));

import {
  formValuesForExport,
  formValuesWaiting,
  getFormValues,
  openFormValues,
  resetFormValuesForTests,
  sendFormValues,
  setFormValues,
} from "./form-values-store";

const WALK = "walk-1";
const row = (fieldId: string, value: string | boolean): FormValueRow => ({ assetId: "a1", fieldId, fieldName: "n", fieldType: "text", value });
const serverRow = (fieldId: string, value: string | boolean) => ({ asset_id: "a1", field_id: fieldId, field_name: "n", field_type: "text", value });
const shown = () => Object.fromEntries((getFormValues(WALK).byAsset.get("a1") ?? []).map((r) => [r.fieldId, r.value]));
const settle = async () => {
  for (let i = 0; i < 20; i += 1) await Promise.resolve();
};
/** The page is closed and opened again: only what the browser kept is left. */
const reopen = () => {
  resetFormValuesForTests();
  return openFormValues(WALK);
};

beforeEach(() => {
  vi.useFakeTimers();
  window.localStorage.clear();
  Object.assign(db, { rows: [], readError: null, writeError: null, offline: false, writes: 0, note: null });
});
afterEach(() => {
  resetFormValuesForTests();
  vi.useRealTimers();
});

describe("what people type into a PDF's form fields", () => {
  it("shows at once and saves once the typing stops", async () => {
    openFormValues(WALK);
    await settle();
    expect(getFormValues(WALK).ready).toBe(true);
    for (const value of ["A", "An", "Ana"]) setFormValues(WALK, [row("11R", value)]);
    expect(shown()).toEqual({ "11R": "Ana" });
    expect(db.writes).toBe(0);
    await vi.advanceTimersByTimeAsync(400);
    expect(db.writes).toBe(1);
    expect(db.rows).toEqual([expect.objectContaining({ walkthrough_id: WALK, field_id: "11R", value: "Ana" })]);
    expect(formValuesWaiting(WALK)).toBe(0);
  });

  it("keeps the last letter when the page closes right after it, with no internet", async () => {
    openFormValues(WALK);
    await settle();
    db.offline = true;
    setFormValues(WALK, [row("11R", "Ana")]);
    reopen();
    await settle();
    expect(getFormValues(WALK).ready).toBe(true);
    expect(shown()).toEqual({ "11R": "Ana" });
    expect(formValuesWaiting(WALK)).toBe(1);
    db.offline = false;
    window.dispatchEvent(new Event("online"));
    await settle();
    expect(db.rows).toEqual([expect.objectContaining({ field_id: "11R", value: "Ana" })]);
    expect(formValuesWaiting(WALK)).toBe(0);
  });

  it("shows other people's values live, under what still waits here", async () => {
    openFormValues(WALK);
    await settle();
    setFormValues(WALK, [row("11R", "mine")]);
    db.rows = [serverRow("11R", "theirs"), serverRow("12R", true)];
    db.note!();
    await settle();
    expect(shown()).toEqual({ "11R": "mine", "12R": true });
  });

  it("has no live fields while the database has no table for them", async () => {
    db.readError = { code: "PGRST205" };
    openFormValues(WALK);
    await settle();
    expect(getFormValues(WALK).ready).toBe(false);
  });

  it("keeps typed text on this device when the database turns it down", async () => {
    openFormValues(WALK);
    await settle();
    db.writeError = { code: "42501" };
    setFormValues(WALK, [row("11R", "Ana")]);
    await vi.advanceTimersByTimeAsync(400);
    reopen();
    expect(shown()).toEqual({ "11R": "Ana" });
  });

  it("does not drop a letter typed while an earlier save is on its way", async () => {
    openFormValues(WALK);
    await settle();
    setFormValues(WALK, [row("11R", "An")]);
    const sending = sendFormValues(WALK);
    setFormValues(WALK, [row("11R", "Ana")]);
    await sending;
    expect(shown()).toEqual({ "11R": "Ana" });
    await vi.advanceTimersByTimeAsync(400);
    expect(db.rows.at(-1)).toMatchObject({ value: "Ana" });
  });

  it("gives Export PDF what is typed but not saved yet", async () => {
    db.rows = [serverRow("11R", "old"), serverRow("12R", "kept")];
    openFormValues(WALK);
    await settle();
    setFormValues(WALK, [row("11R", "new")]);
    const values = await formValuesForExport(WALK, "a1");
    expect(Object.fromEntries(values.map((r) => [r.fieldId, r.value]))).toEqual({ "11R": "new", "12R": "kept" });
  });
});
