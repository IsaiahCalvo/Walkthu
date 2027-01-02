// TEMPORARY (KAL-1088): pictures of Settings, read back from the job's log. Never merged.
import { chromium } from "playwright";
const ORIGIN = "http://127.0.0.1:4173";
const ago = (days) => new Date(Date.now() - days * 864e5).toISOString();
const ME = "00000000-0000-4000-8000-0000000000aa";
const user = {
  id: ME, aud: "authenticated", role: "authenticated", email: "sam.tester@example.com", app_metadata: { provider: "email" },
  user_metadata: {}, created_at: "2026-01-01T00:00:00Z", factors: [],
  identities: [{ id: "1", identity_id: "1", provider: "email", identity_data: {} }, { id: "2", identity_id: "2", provider: "google", identity_data: { email: "sam.tester@example.com" } }],
};
const link = (n, name, walkName, more = {}) => ({ floorId: `f${n}`, walkthroughId: `w${n}`, walkName, name, webUrl: null, lastSavedAt: new Date(Date.now() - 7 * 60_000).toISOString(), syncMinutes: 5, syncOff: false, ...more });
const ACTIONS = {
  myFloorDriveLinksAction: { ok: true, links: [link(1, "Tower 5 Security Drawings.pdf", "Tower 5 site walk"), link(2, "North_School_E-101_Floor_Plans_Rev_C_2026.pdf", "North school cameras", { syncOff: true })] },
  myNodeSheetLinksAction: { ok: true, links: [{ walkthroughId: "w1", walkName: "Tower 5 site walk", name: "Tower 5 nodes.xlsx", webUrl: "https://example.sharepoint.com/a.xlsx", lastSyncedAt: new Date(Date.now() - 12 * 60_000).toISOString() }] },
  getAccountUsageAction: { plan: "pro", documents: { used: 12, limit: null }, templates: { used: 3, limit: null }, storageBytes: { used: 4.2e9, limit: 53687091200 } },
  getCloudTranscriptionQuotaAction: { per: "month", remainingSeconds: 61200, limitSeconds: 72000 },
};
const BEN = "22222222-2222-4222-8222-222222222222", CAM = "33333333-3333-4333-8333-333333333333";
const RPC = {
  get_my_organization: { id: "o1", name: "Hill Electric", my_role: "owner", my_seat_paid: true, seat_limit: 10, seats_used: 4, member_count: 3, storage_used_bytes: 7.4e9, storage_limit_bytes: 53687091200, billing_status: "active" },
  list_organization_members: [
    { user_id: ME, email: user.email, full_name: "Sam Tester", role: "owner", last_sign_in_at: ago(0), storage_bytes: 4.1e9 },
    { user_id: BEN, email: "ben.okafor@example.test", full_name: "Ben Okafor", role: "admin", last_sign_in_at: ago(1), storage_bytes: 2.9e9 },
    { user_id: CAM, email: "camila.rodriguez-fernandez@example.test", full_name: "Camila Rodriguez-Fernandez", role: "member", last_sign_in_at: ago(6), storage_bytes: 4e8 },
  ],
  my_organization_invites: [],
  list_connected_agent_links: [
    { id: "a1", agent_name: "Claude", scopes: ["read", "write"], allowed_apps: ["survey", "walkthru", "plot"], last_used_at: ago(1) },
    { id: "a2", agent_name: "ChatGPT", scopes: ["read"], allowed_apps: ["survey"], last_used_at: null },
  ],
  organization_invites: [{ id: "i1", email: "dana@example.test", role: "member", created_at: ago(2), expires_at: ago(-12) }],
  organization_activity: [["document.edited", "Level 2.pdf"], ["member.invited", "dana@example.test", { role: "member" }], ["project.created", "Hill School"], ["member.joined", "camila.rodriguez-fernandez@example.test"]]
    .map(([action, target_label, details = {}], at) => ({ id: 90 - at, actor_id: ME, actor_email: at % 2 ? user.email : "ben.okafor@example.test", action, target_type: null, target_label, details, created_at: ago(at) })),
  holds_suite_plan: false,
};
const json = (route, value, status = 200) => route.fulfill({ status, contentType: "application/json", headers: { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" }, body: JSON.stringify(value) });
const screen = (width, height, more = {}) => ({ viewport: { width, height }, screen: { width, height }, ...more });
const SIZES = {
  phone: screen(390, 844, { hasTouch: true, isMobile: true }), web: { viewport: { width: 1280, height: 800 } }, small: screen(320, 568, { hasTouch: true, isMobile: true }),
  side: screen(667, 375, { hasTouch: true, isMobile: true }), tablet: screen(820, 1180, { hasTouch: true }),
};
const ALL = ["account", "security", "notifications", "plan", "general", "annotations", "media", "connected-services", "sync", "company", "privacy", "help"];
const PLAN = [["phone", "dark"], ["web", "dark"], ["phone", "light"], ["web", "light"], ["small", "dark"], ["side", "dark"], ["tablet", "dark"], ["phone", "dark", "guest"], ["web", "dark", "nocompany"], ["web", "dark", "failed"]];

const browser = await chromium.launch();
const shot = async (page, name) => {
  const data = (await page.screenshot({ type: "jpeg", quality: 62, animations: "disabled" })).toString("base64");
  const parts = Math.ceil(data.length / 30_000);
  for (let i = 0; i < parts; i += 1) console.log(`SHOT|${name}|${i}|${parts}|${data.slice(i * 30_000, (i + 1) * 30_000)}`);
};
/** What lies outside its box, or the screen. */
const measure = (page) => page.evaluate(() => {
  const win = document.querySelector(".kvset"), body = win.querySelector(".kvset-page"), list = win.querySelector(".kvset-list");
  const seen = (one) => one.getClientRects().length > 0;
  return {
    listScrolls: seen(list) && list.scrollHeight > list.clientHeight + 1,
    wide: body.scrollWidth - body.clientWidth,
    spill: [...win.querySelectorAll("*")].filter((one) => seen(one) && !one.closest("[inert]") && one.getBoundingClientRect().right > innerWidth + 1).slice(0, 5).map((one) => String(one.className?.baseVal ?? one.className)),
    small: [...body.querySelectorAll("button, a, select, input")].filter((one) => seen(one) && matchMedia("(pointer: coarse)").matches && one.getBoundingClientRect().height < 28).map((one) => `${one.className} ${Math.round(one.getBoundingClientRect().height)}`).slice(0, 5),
    unnamed: [...body.querySelectorAll("button, a")].filter((one) => !(one.getAttribute("aria-label") || one.getAttribute("aria-labelledby") || one.textContent.trim())).length,
    titles: [...win.querySelectorAll("[title]")].length,
  };
});
for (const [size, theme, who = ""] of PLAN) {
  const tag = `${size}-${theme}${who === "guest" ? "-out" : who ? `-${who}` : ""}`;
  const context = await browser.newContext({ ...SIZES[size], deviceScaleFactor: size === "web" ? 1 : 1.5, serviceWorkers: "allow" });
  const page = await context.newPage();
  page.on("pageerror", (error) => console.log(`PAGEERROR|${tag}|${error.message}`));
  await page.addInitScript((mode) => localStorage.setItem("kalvoe.appearance", mode), theme);
  await page.route("**/api/**", (route) => {
    const name = new URL(route.request().url()).pathname.split("/").pop();
    if (who === "failed") return json(route, { message: "no" }, 500);
    return name in ACTIONS ? json(route, { ok: true, result: ACTIONS[name] }) : json(route, { ok: true, configured: true, trialUsed: false, changed: false, result: { ok: true } });
  });
  await page.route("http://signin.test/**", (route) => {
    const path = new URL(route.request().url()).pathname, last = path.split("/").pop();
    if (path.endsWith("/auth/v1/user")) return json(route, user);
    if (who === "failed") return json(route, { message: "Failed" }, 500);
    if (path.endsWith("/auth/v1/settings")) return json(route, { passkeys_enabled: true });
    if (path.endsWith("/auth/v1/passkeys")) return json(route, [{ id: "1", friendly_name: "Sam's laptop" }, { id: "2", friendly_name: "Sam's phone" }]);
    if (path.includes("/functions/v1/")) return json(route, { microsoft: { connected: true, email: "sam.tester@example.com" }, google: { connected: false } });
    if (who === "nocompany" && /organization/.test(last)) return json(route, last === "my_organization_invites" ? [{ id: "x", organization_name: "Hill Electric", role: "member", invited_by_email: "ben.okafor@example.test" }] : null);
    return json(route, last in RPC ? RPC[last] : []);
  });
  await page.goto(`${ORIGIN}/zz-shots.html?${who}`);
  const settings = page.locator(".kvset").first();
  await settings.locator(".kvset-item, .kvset-page").first().waitFor({ timeout: 120_000 });
  await page.waitForTimeout(900);
  const phone = ["phone", "small", "side"].includes(size), full = ["web", "phone"].includes(size) && theme === "dark";
  if (!["nocompany", "failed"].includes(who)) await shot(page, `${tag}-00-open`);
  const there = await settings.locator(".kvset-item").evaluateAll((all) => all.map((one) => one.dataset.section));
  console.log(`SECTIONS|${tag}|${there.join(",")}`);
  const wanted = who === "nocompany" ? ["company"] : who === "failed" ? ["plan", "connected-services", "sync", "company", "security"] : there.filter((id) => full || ["security", "annotations", "connected-services", "company"].includes(id));
  for (const id of wanted) {
    const back = settings.getByRole("button", { name: "Back to all settings" });
    if (phone && await back.isVisible()) { await back.click(); await page.waitForTimeout(450); }
    await settings.locator(`.kvset-item[data-section="${id}"]`).click();
    await page.waitForTimeout(1100);
    const at = String(ALL.indexOf(id) + 1).padStart(2, "0");
    console.log(`MEASURE|${tag}|${id}|${JSON.stringify(await measure(page))}`);
    await shot(page, `${tag}-${at}-${id}`);
    const scroll = settings.locator(".kvset-scroll");
    const more = full ? await scroll.evaluate((el) => el.scrollHeight - el.clientHeight) : 0;
    if (more > 40) {
      await scroll.evaluate((el) => { el.scrollTop = el.scrollHeight; });
      await page.waitForTimeout(200);
      await shot(page, `${tag}-${at}-${id}-end`);
    }
    if (id === "security" && full && !who) {
      await settings.locator(`[data-setting="password"] button`).first().click();
      await page.waitForTimeout(400);
      await shot(page, `${tag}-02-security-password`);
    }
  }
  if (!who) {
    const back = settings.getByRole("button", { name: "Back to all settings" });
    if (phone && await back.isVisible()) { await back.click(); await page.waitForTimeout(450); }
    const find = settings.getByRole("combobox", { name: "Search settings" });
    for (const words of ["link", "password", "emails are too much", "zebra"]) {
      await find.fill(words);
      await page.waitForTimeout(250);
      await shot(page, `${tag}-20-search-${words.replace(/\W+/g, "-")}`);
    }
    await find.fill("passkey");
    await find.press("Enter");
    await page.waitForTimeout(500);
    await shot(page, `${tag}-21-landed-passkey`);
  }
  await context.close();
}
await browser.close();
