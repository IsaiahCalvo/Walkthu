// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readKeptAccount, watchDesktopAccount } from "./kept-account";
import { loadFailureWords, newWalkFailureReason } from "./desktop-app";

type Account = { user: { id: string } | null; name?: string };
const me: Account = { user: { id: "me" }, name: "old" };
const wait = (ms: number) => vi.advanceTimersByTimeAsync(ms);
const never = () => new Promise<never>(() => {});

function start(ask: () => Promise<Account | null>, answers = async () => true) {
  const shown: (Account | null)[] = [];
  const env = { answers: vi.fn(answers), forget: vi.fn(async () => {}), reload: vi.fn() };
  const stop = watchDesktopAccount<Account>(ask, (account) => shown.push(account), env);
  return { shown, env, stop };
}
const keep = (account: Account) => window.localStorage.setItem("walkthru.desktop.account.v1", JSON.stringify(account));

beforeEach(() => {
  vi.useFakeTimers();
  window.localStorage.clear();
  window.kalvoeDesktop = { platform: "linux" };
});
afterEach(() => {
  vi.useRealTimers();
  delete window.kalvoeDesktop;
});

describe("who is signed in, in the desktop app", () => {
  it("shows the server's answer and keeps it for the next start", async () => {
    const { shown, env, stop } = start(async () => me);
    await wait(0);
    expect(shown).toEqual([me]);
    expect(env.forget).toHaveBeenCalledWith("me");
    expect(readKeptAccount()).toEqual(me);
    stop();
  });

  it("opens signed in with no answer, then takes the server's when it comes", async () => {
    keep(me);
    let ask: () => Promise<Account | null> = async () => null;
    const { shown, env, stop } = start(() => ask(), async () => true);
    await wait(0);
    expect(shown).toEqual([me]);
    ask = async () => ({ ...me, name: "new" });
    await wait(20_000);
    expect(shown.at(-1)?.name).toBe("new");
    expect(env.reload).not.toHaveBeenCalled();
    stop();
  });

  it("doesn't wait long for a Wi-Fi with no internet", async () => {
    keep(me);
    const known = start(never);
    await wait(3_100);
    expect(known.shown).toEqual([me]);
    known.stop();
    window.localStorage.clear();
    const first = start(never, async () => false);
    await wait(100);
    expect(first.shown).toEqual([null]);
    first.stop();
  });

  it("empties the kept account when the server says nobody is signed in", async () => {
    keep(me);
    const { shown, env, stop } = start(async () => ({ user: null }));
    await wait(0);
    expect(shown).toEqual([{ user: null }]);
    expect(env.forget).toHaveBeenCalledWith(null);
    stop();
  });

  it("starts clean when someone else turns out to be signed in", async () => {
    keep(me);
    let ask: () => Promise<Account | null> = async () => null;
    const { shown, env, stop } = start(() => ask());
    await wait(0);
    ask = async () => ({ user: { id: "other" } });
    await wait(20_000);
    expect(env.reload).toHaveBeenCalledOnce();
    expect(shown).toEqual([me]);
    stop();
  });
});

describe("words", () => {
  const words = { title: "Couldn't load walkthrough", message: "Try again." };
  it("says why, in the desktop app and in a browser", () => {
    expect(loadFailureWords(true, words).title).toMatch(/isn’t on this computer yet/);
    expect(loadFailureWords(false, words)).toBe(words);
    expect(newWalkFailureReason("Try again.")).toMatch(/needs a connection/);
    delete window.kalvoeDesktop;
    expect(loadFailureWords(true, words)).toEqual({ ...words, message: "We can’t reach the server. Check your connection and try again." });
    const online = vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    expect(loadFailureWords(true, words).title).toBe("You’re offline");
    expect(loadFailureWords(false, words)).toBe(words);
    online.mockRestore();
    expect(newWalkFailureReason("Try again.")).toBe("Try again.");
    keep(me);
    expect(readKeptAccount()).toBeNull();
  });
});
