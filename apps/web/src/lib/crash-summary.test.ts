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

  it("leaves an empty or noise-only day with no crashes to email", () => {
    expect(summarizeCrashes([])).toEqual({ total: 0, groups: [] });
    expect(summarizeCrashes([
      row("ResizeObserver loop completed with undelivered notifications.", { repeats: 25 }),
      row("ResizeObserver loop limit exceeded", { platform: "web-phone" }),
    ])).toEqual({ total: 0, groups: [] });
  });

  it("keeps real crashes and escapes every report field in the branded card", () => {
    const summary = summarizeCrashes([
      row("ResizeObserver loop limit exceeded"),
      row("<script>x</script>", { kind: "<error>", platform: '"web"', route: "/a&b" }),
      row("ResizeObserver loop limit exceeded while saving"),
    ]);
    const email = crashSummaryEmail(summary, "2026-11-12");
    expect(summary.total).toBe(2);
    expect(email.subject).toBe("Walkthru: 2 crashes on 2026-11-12");
    expect(email.text).toContain("1× [<error>] <script>x</script>");
    expect(email.html).toContain('role="presentation"');
    expect(email.html).toContain("max-width:600px");
    expect(email.html).toContain("border-top:1px solid");
    expect(email.html).toContain('bgcolor="#ba4f2c" style="padding:4px 8px');
    expect(email.html).toContain("1×</td>");
    expect(email.html).toContain("KAL VOE");
    expect(email.html).toContain("https://kalvoe.com");
    expect(email.html).toContain("&lt;error&gt;");
    expect(email.html).toContain("&lt;script&gt;x&lt;/script&gt;");
    expect(email.html).toContain("&quot;web&quot; · /a&amp;b");
    expect(email.html).not.toContain("<script>");
    expect(crashSummaryEmail(summary, "<date>").html).toContain("&lt;date&gt; · UTC");
  });

  it.each([
    ["notifications@kalvoe.com", "alert@example.com", { name: "Kal Voe — Walkthru", email: "notifications@kalvoe.com" }],
    [" ", " alert@example.com ", { email: "alert@example.com" }],
    [undefined, " ", { email: "invite@example.com" }],
  ])("picks the first configured sender (%s, %s)", async (branded, alert, sender) => {
    const fetchImpl = vi.fn<typeof fetch>(async () => new Response());
    await expect(sendOwnerEmail(
      { subject: "s", text: "t", html: "h" },
      {
        BREVO_API_KEY: "k",
        ALERT_EMAIL_TO: "owner@example.com",
        KALVOE_EMAIL_FROM: branded,
        ALERT_EMAIL_FROM: alert,
        INVITE_EMAIL_FROM: "invite@example.com",
      },
      fetchImpl,
    )).resolves.toEqual({ sent: true });

    expect(JSON.parse(String(fetchImpl.mock.calls[0][1]?.body)).sender).toEqual(sender);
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
