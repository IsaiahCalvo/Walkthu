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
        "https://walkthru.kalvoe.com/storage/v1/object/sign/walkthrough-assets/floors/plan.pdf?token=signed",
      ),
    );

    expect(updateSession).not.toHaveBeenCalled();
    expect(response.headers.get("x-middleware-next")).toBe("1");
  });

  it("keeps unsigned and unrelated paths behind the normal session flow", async () => {
    const unsigned = new NextRequest(
      "https://walkthru.kalvoe.com/storage/v1/object/sign/walkthrough-assets/floors/plan.pdf",
    );
    const unrelated = new NextRequest("https://walkthru.kalvoe.com/settings");

    await proxy(unsigned);
    await proxy(unrelated);

    expect(updateSession).toHaveBeenNthCalledWith(1, unsigned);
    expect(updateSession).toHaveBeenNthCalledWith(2, unrelated);
  });
});
