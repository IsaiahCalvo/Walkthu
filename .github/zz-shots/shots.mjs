// TEMPORARY (KAL-1088): pictures of Settings, read back from the job's log. Never merged.
import { chromium } from "playwright";
const ORIGIN = "http://127.0.0.1:4173";
const user = {
  id: "00000000-0000-4000-8000-0000000000aa", aud: "authenticated", role: "authenticated", email: "sam.tester@example.com", app_metadata: { provider: "email" },
  user_metadata: {}, created_at: "2026-01-01T00:00:00Z", factors: [],
  identities: [{ id: "1", identity_id: "1", provider: "email", identity_data: {} }, { id: "2", identity_id: "2", provider: "google", identity_data: { email: "sam.tester@example.com" } }],
};
const link = (n, name, walkName, more = {}) => ({ floorId: `f${n}`, walkthroughId: `w${n}`, walkName, name, webUrl: null, lastSavedAt: new Date(Date.now() - 7 * 60_000).toISOString(), syncMinutes: 5, syncOff: false, ...more });
const ACTIONS = { myFloorDriveLinksAction: { ok: true, links: [link(1, "Tower 5 Security Drawings.pdf", "Tower 5 site walk"), link(2, "North_School_E-101_Floor_Plans_Rev_C_2026.pdf", "North school cameras", { syncOff: true })] },
  getAccountUsageAction: { plan: "pro", documents: { used: 12, limit: null }, templates: { used: 3, limit: null }, storageBytes: { used: 4.2e9, limit: 5e10 } } };
const json = (route, value) => route.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" }, body: JSON.stringify(value) });
const SIZES = {
  phone: { viewport: { width: 390, height: 844 }, screen: { width: 390, height: 844 }, hasTouch: true, isMobile: true },
  web: { viewport: { width: 1280, height: 800 } },
  small: { viewport: { width: 320, height: 568 }, screen: { width: 320, height: 568 }, hasTouch: true, isMobile: true },
  side: { viewport: { width: 667, height: 375 }, screen: { width: 667, height: 375 }, hasTouch: true, isMobile: true },
  tablet: { viewport: { width: 820, height: 1180 }, screen: { width: 820, height: 1180 }, hasTouch: true },
  narrow: { viewport: { width: 500, height: 760 } },
};
const SOME = ["General", "Sign-in and security", "Connected services", "Sync"];
const PLAN = [["phone", "dark", "company", null], ["web", "dark", "company", null], ["phone", "light", "company", SOME], ["web", "light", "company", SOME],
  ["small", "dark", "company", [...SOME, "Annotations", "Subscription", "Privacy"]], ["side", "dark", "company", SOME], ["tablet", "dark", "", ["General", "Sync"]], ["narrow", "light", "", ["Connected services", "Annotations"]], ["phone", "dark", "guest", null]];
const browser = await chromium.launch();
const shot = async (page, name) => {
  const data = (await page.screenshot({ type: "jpeg", quality: 62, animations: "disabled" })).toString("base64");
  const size = 30_000, parts = Math.ceil(data.length / size);
  for (let i = 0; i < parts; i += 1) console.log(`SHOT|${name}|${i}|${parts}|${data.slice(i * size, (i + 1) * size)}`);
};
for (const [size, theme, who, wanted] of PLAN) {
  const context = await browser.newContext({ ...SIZES[size], deviceScaleFactor: size === "web" ? 1 : 1.5, serviceWorkers: "allow" });
  const page = await context.newPage();
  page.on("pageerror", (error) => console.log(`PAGEERROR ${size} ${error.message}`));
  await page.addInitScript((mode) => localStorage.setItem("kalvoe.appearance", mode), theme);
  await page.route("**/api/**", (route) => {
    const name = new URL(route.request().url()).pathname.split("/").pop();
    return name in ACTIONS ? json(route, { ok: true, result: ACTIONS[name] }) : json(route, { ok: true, configured: true, trialUsed: false, changed: false, result: { ok: true } });
  });
  await page.route("http://signin.test/**", (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith("/auth/v1/user")) return json(route, user);
    if (path.endsWith("/auth/v1/settings")) return json(route, { passkeys_enabled: true });
    if (path.endsWith("/auth/v1/passkeys")) return json(route, [{ id: "1", friendly_name: "Sam's laptop" }, { id: "2", friendly_name: "Sam's phone" }]);
    if (path.includes("/functions/v1/")) return json(route, { microsoft: { connected: true, email: "sam.tester@example.com" }, google: { connected: false } });
    return json(route, []);
  });
  await page.goto(`${ORIGIN}/zz-shots.html?${who}`);
  const tabs = page.getByRole("tab");
  await tabs.first().waitFor({ timeout: 120_000 });
  const rail = await page.locator(".settings-rail").evaluate((el) => ({ scroll: el.scrollHeight - el.clientHeight, cut: [...el.querySelectorAll("button")].filter((b) => b.getBoundingClientRect().bottom > innerHeight + 0.5 || b.querySelector("span").scrollWidth > b.clientWidth + 1 || b.querySelector("span").getBoundingClientRect().height > b.getBoundingClientRect().height + 1).map((b) => b.textContent), h: [...el.querySelectorAll("button")].map((b) => Math.round(b.getBoundingClientRect().height)) }));
  console.log(`RAIL ${size} ${theme} ${who} ${JSON.stringify(rail)}`);
  for (const tab of await tabs.all()) {
    const label = (await tab.innerText()).trim().replace(/\s+/g, " ");
    if (wanted && !wanted.includes(label)) continue;
    await tab.click();
    await page.waitForTimeout(900);
    const wide = await page.locator("main").evaluate((el) => el.scrollWidth - el.clientWidth);
    if (wide > 0) console.log(`WIDE ${size} ${theme} ${label} ${wide}`);
    await shot(page, `${size}-${theme}${who === "guest" ? "-guest" : ""}-${label.toLowerCase().replace(/\W+/g, "-")}`);
    const long = await page.locator("main").evaluate((el) => el.scrollHeight - el.clientHeight);
    if (long > 40 && ["phone", "small"].includes(size) && theme === "dark" && who !== "guest") {
      await page.locator("main").evaluate((el) => { el.scrollTop = el.scrollHeight; });
      await page.waitForTimeout(200);
      await shot(page, `${size}-${theme}-${label.toLowerCase().replace(/\W+/g, "-")}-end`);
    }
    if (label === "Sign-in and security" && size === "phone" && theme === "dark") {
      await page.getByRole("button", { name: "Change password" }).click();
      await page.waitForTimeout(500);
      await shot(page, "phone-dark-password-form");
    }
  }
  await context.close();
}
await browser.close();
