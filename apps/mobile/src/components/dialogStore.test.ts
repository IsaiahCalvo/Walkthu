import { describe, expect, it } from "vitest";
import { createDialogStore } from "./dialogStore";

describe("the in-app confirm dialog (SH-04)", () => {
  it("shows one dialog at a time and answers each in turn", async () => {
    const store = createDialogStore();
    const first = store.open({ title: "Sign out of Walkthru?", confirmLabel: "Sign out", danger: true });
    const second = store.open({ title: "Account deleted", cancelLabel: null });
    const shown = store.current()!;
    expect(shown).toMatchObject({ title: "Sign out of Walkthru?", confirmLabel: "Sign out", cancelLabel: "Cancel", danger: true });
    store.answer(shown.id + 1, true); // not the one on screen: ignored
    expect(store.current()!.id).toBe(shown.id);
    store.answer(shown.id, false);
    await expect(first).resolves.toBe(false);
    const next = store.current()!;
    expect(next).toMatchObject({ title: "Account deleted", confirmLabel: "OK", cancelLabel: null, danger: false });
    store.answer(next.id, true);
    await expect(second).resolves.toBe(true);
    expect(store.current()).toBeNull();
  });
});
