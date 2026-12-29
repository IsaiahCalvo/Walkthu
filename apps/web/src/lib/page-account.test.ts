// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { invokeServerAction } from "@/lib/web-runtime/action-client";
import { setPageAccount, signedInAsSomeoneElse } from "./page-account";
import { isUnreachable, orUnreachable } from "./server-reach";

const now = vi.fn<() => { kind: string; id?: string }>();

afterEach(() => {
  setPageAccount(null);
  vi.unstubAllGlobals();
});

describe("a page whose person is no longer the one signed in", () => {
  it("knows it, and is never fooled by a sign-out or a half written cookie", () => {
    now.mockReturnValue({ kind: "account", id: "bob" });
    expect(signedInAsSomeoneElse()).toBe(false);
    setPageAccount("ann", now);
    expect(signedInAsSomeoneElse()).toBe(true);
    now.mockReturnValue({ kind: "account", id: "ann" });
    expect(signedInAsSomeoneElse()).toBe(false);
    now.mockReturnValue({ kind: "signed-out" });
    expect(signedInAsSomeoneElse()).toBe(false);
    now.mockReturnValue({ kind: "unreadable" });
    expect(signedInAsSomeoneElse()).toBe(false);
  });

  it("sends nothing, and what it was saving waits as with no connection", async () => {
    const fetched = vi.fn();
    vi.stubGlobal("fetch", fetched);
    setPageAccount("ann", now);
    now.mockReturnValue({ kind: "account", id: "bob" });
    const answer = await orUnreachable(invokeServerAction("app/actions/annotation-actions", "createAnnotationAction", []));
    expect(isUnreachable(answer)).toBe(true);
    expect(fetched).not.toHaveBeenCalled();
  });
});
