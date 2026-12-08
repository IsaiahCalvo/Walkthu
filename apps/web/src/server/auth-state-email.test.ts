// #928: the Vite /auth page fills the email from auth-state. The cookie that
// reaches this path is the one scoped to /api/_page-data.
import { describe, expect, it } from "vitest";
import { runWithRequestContext } from "@/lib/web-runtime/request-context";
import {
  SIGN_IN_EMAIL_COOKIE,
  SIGN_IN_EMAIL_PAGE_DATA_COOKIE,
} from "@/lib/sign-in-email-cookie";
import { handleAuthStateRequest } from "./page-data";

async function typedEmailFor(cookie: string) {
  const request = new Request("https://walkthru.test/api/_page-data/auth-state", {
    headers: cookie ? { cookie } : {},
  });
  const { result } = await runWithRequestContext({ request }, () => handleAuthStateRequest());
  return ((await result.json()) as { typedEmail: string }).typedEmail;
}

describe("auth-state's typed email", () => {
  it("reads the cookie scoped to /api/_page-data", async () => {
    expect(await typedEmailFor(`${SIGN_IN_EMAIL_PAGE_DATA_COOKIE}=new%40example.com`)).toBe("new@example.com");
  });

  it("still reads the older cookie when it is sent", async () => {
    expect(await typedEmailFor(`${SIGN_IN_EMAIL_COOKIE}=old%40example.com`)).toBe("old@example.com");
  });

  it("is empty with no cookie", async () => {
    expect(await typedEmailFor("")).toBe("");
  });
});
