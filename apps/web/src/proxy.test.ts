import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest, NextResponse } from "next/server";

const updateSession = vi.hoisted(() => vi.fn());

vi.mock("@/utils/supabase/middleware", () => ({ updateSession }));

import { proxy } from "./proxy";

describe("app proxy signed Storage bypass", () => {
  beforeEach(() => {
    updateSession.mockReset();
    updateSession.mockResolvedValue(NextResponse.next());
  });

  it("skips session refresh only for tokenized signed Storage paths", async () => {
    const response = await proxy(
      new NextRequest(
        "https://walkthru.tools/storage/v1/object/sign/walkthrough-assets/floors/plan.pdf?token=signed",
      ),
    );

    expect(updateSession).not.toHaveBeenCalled();
    expect(response.headers.get("x-middleware-next")).toBe("1");
  });

  it("skips session refresh for public share paths and still stamps the path", async () => {
    const response = await proxy(
      new NextRequest("https://walkthru.tools/shared/token"),
    );

    expect(updateSession).not.toHaveBeenCalled();
    expect(response.headers.get("x-middleware-next")).toBe("1");
    expect(response.headers.get("x-middleware-request-x-pathname")).toBe(
      "/shared/token",
    );
  });

  it("keeps unsigned and unrelated paths behind the normal session flow", async () => {
    const unsigned = new NextRequest(
      "https://walkthru.tools/storage/v1/object/sign/walkthrough-assets/floors/plan.pdf",
    );
    const unrelated = new NextRequest("https://walkthru.tools/settings");

    await proxy(unsigned);
    await proxy(unrelated);

    expect(updateSession).toHaveBeenNthCalledWith(1, unsigned);
    expect(updateSession).toHaveBeenNthCalledWith(2, unrelated);
  });
});
