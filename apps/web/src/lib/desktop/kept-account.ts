import { keepOnlyWalksOf } from "./kept-walks";
import { KEPT_ACCOUNT, keepOnlyBrowserAccount, keepsWalksHere } from "./offline-copies";
import { serverAnswers } from "./server-answers";

// Who was signed in, as the server last said (the bootstrap answer), so the
// app opens signed in with no internet where walks are kept. No password or
// token is in it: the sign-in itself stays in its own cookie.

/** With a kept account, an answer slower than this is not waited for: it is asked again soon. */
export const ACCOUNT_ANSWER_MS = 3_000;
/** With none, a slow answer is waited for while the server is there. */
const FIRST_ANSWER_MS = 15_000;
const ASK_AGAIN_MS = 20_000;

type Bootstrap = { user: { id: string } | null };

export function readKeptAccount<T extends Bootstrap = Bootstrap>(): T | null {
  if (!keepsWalksHere()) return null;
  try {
    const kept = JSON.parse(window.localStorage.getItem(KEPT_ACCOUNT) ?? "null") as T | null;
    return kept?.user?.id ? kept : null;
  } catch {
    return null;
  }
}

export function keepAccount(bootstrap: Bootstrap) {
  try {
    window.localStorage.setItem(KEPT_ACCOUNT, JSON.stringify(bootstrap));
  } catch {
    // Storage full: the next start needs a connection.
  }
}

const KEPT_HOME = "walkthru.home.data.v1:";

/** Nothing of an account stays once the server says it isn't signed in here. */
export async function keepOnlyAccount(userId: string | null) {
  try {
    if (readKeptAccount()?.user?.id !== userId) window.localStorage.removeItem(KEPT_ACCOUNT);
    for (const key of Object.keys(window.localStorage)) {
      if (key.startsWith(KEPT_HOME) && key !== KEPT_HOME + userId) window.localStorage.removeItem(key);
    }
  } catch {
    // No storage: nothing is kept in it either.
  }
  await keepOnlyWalksOf(userId).catch(() => {});
  await keepOnlyBrowserAccount(userId).catch(() => {});
}

export type DesktopBootstrapEnv = {
  answers: () => Promise<boolean>;
  forget: (userId: string | null) => Promise<void>;
  reload: () => void;
};

/**
 * Who is signed in, in the desktop app: the server's answer, else the account
 * kept here, so the app opens with no internet. `ask` is the ordinary request
 * (load-bootstrap.ts), null when no account answer came. After an answer that
 * wasn't the server's it asks again once the server is there. Returns a stop.
 */
export function watchDesktopAccount<T extends Bootstrap>(
  ask: () => Promise<T | null>,
  onAnswer: (bootstrap: T | null) => void,
  given: Partial<DesktopBootstrapEnv> = {},
): () => void {
  const env: DesktopBootstrapEnv = {
    answers: serverAnswers,
    forget: keepOnlyAccount,
    reload: () => window.location.reload(),
    ...given,
  };
  const known = readKeptAccount<T>();
  let stopped = false;
  let settled = false;
  let asking = false;

  async function fromServer(answer: T) {
    settled = true;
    stopWatching();
    await env.forget(answer.user?.id ?? null);
    if (answer.user) keepAccount(answer);
    if (stopped) return;
    // Someone else, or nobody: start clean, as another tab signing out does.
    if (shownKept && answer.user?.id !== known?.user?.id) env.reload();
    else onAnswer(answer);
  }

  let shownKept = false;
  const again = async () => {
    if (asking || settled || stopped) return;
    asking = true;
    try {
      if (!(await env.answers())) return;
      const answer = await ask().catch(() => null);
      if (answer && !stopped && !settled) await fromServer(answer);
    } finally {
      asking = false;
    }
  };
  const timer = window.setInterval(() => void again(), ASK_AGAIN_MS);
  const onOnline = () => void again();
  window.addEventListener("online", onOnline);
  function stopWatching() {
    window.clearInterval(timer);
    window.removeEventListener("online", onOnline);
  }

  void (async () => {
    let answer: T | null = null;
    if (!known || window.navigator.onLine !== false) {
      asking = true;
      let slow = 0;
      answer = await Promise.race([
        ask().catch(() => null),
        new Promise<null>((resolve) => {
          slow = window.setTimeout(() => resolve(null), known ? ACCOUNT_ANSWER_MS : FIRST_ANSWER_MS);
          if (!known) void env.answers().then((answers) => answers || resolve(null));
        }),
      ]);
      window.clearTimeout(slow);
      asking = false;
    }
    if (stopped) return;
    if (answer) return fromServer(answer);
    shownKept = known !== null;
    // Saves then know at once whether the server is there.
    if (known) void env.answers();
    onAnswer(known);
  })();

  return () => {
    stopped = true;
    stopWatching();
  };
}
