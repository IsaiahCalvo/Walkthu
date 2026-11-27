import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { crashSummaryEmail, sendOwnerEmail, summarizeCrashes } from "./crash-summary";

const row = (message: string, extra: Partial<Record<string, unknown>> = {}) => ({
  kind: "error",
  message,
  platform: "web-desktop",
  route: "/walkthroughs/:id",
  repeats: 1,
  received_at: "2026-11-12T00:00:00Z",
  ...extra,
});

describe("crash summary", () => {
  it("groups by kind and message, counts repeats, biggest first", () => {
    const summary = summarizeCrashes([
      row("a"),
      row("b", { repeats: 5, platform: "web-phone" }),
      row("a", { platform: "ios-app" }),
    ]);
    expect(summary.total).toBe(7);
    expect(summary.groups.map((g) => [g.message, g.count])).toEqual([
      ["b", 5],
      ["a", 2],
    ]);
    expect(summary.groups[1].platforms).toEqual(["web-desktop", "ios-app"]);
  });

  it("escapes report text in the email", () => {
    const email = crashSummaryEmail(summarizeCrashes([row("<script>x</script>")]), "2026-11-12");
    expect(email.subject).toBe("Walkthru: 1 crash on 2026-11-12");
    expect(email.html).not.toContain("<script>");
  });

  it("only emails when it has a key, a sender and an owner address", async () => {
    const fetchImpl = vi.fn(async () => new Response("{}", { status: 200 }));
    const message = { subject: "s", text: "t", html: "h" };
    expect((await sendOwnerEmail(message, {}, fetchImpl)).sent).toBe(false);
    expect(fetchImpl).not.toHaveBeenCalled();
    const result = await sendOwnerEmail(
      message,
      { BREVO_API_KEY: "k", INVITE_EMAIL_FROM: "a@b.co", ALERT_EMAIL_TO: "o@b.co" },
      fetchImpl,
    );
    expect(result.sent).toBe(true);
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.brevo.com/v3/smtp/email");
    const body = JSON.parse(String(init.body));
    expect(body.to).toEqual([{ email: "o@b.co" }]);
    expect(body.sender).toEqual({ email: "a@b.co" });
  });
});
