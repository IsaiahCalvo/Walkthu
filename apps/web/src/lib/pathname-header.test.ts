import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { PATHNAME_HEADER, nextWithPathname } from "./pathname-header";

describe("nextWithPathname", () => {
  it("stamps the real path over a client-supplied header", () => {
    const request = new NextRequest("https://walkthru.tools/invites/token", {
      headers: { [PATHNAME_HEADER]: "/shared/spoofed" },
    });

    const response = nextWithPathname(request);

    expect(response.headers.get("x-middleware-next")).toBe("1");
    expect(response.headers.get(`x-middleware-request-${PATHNAME_HEADER}`)).toBe(
      "/invites/token",
    );
  });
});
