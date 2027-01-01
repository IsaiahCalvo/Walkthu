import { AuthSessionMissingError, type Session, type User } from "@supabase/supabase-js";
import { needsSecondStep, sessionNeedsSecondStep } from "../../vendor/survey-home/secondStep.js";

// A sign-in that still waits for the code from the authenticator app (KAL-1086)
// is nobody's: the database refuses it, so nothing in Walkthru may take it for
// a signed-in person. Here every Supabase client says "nobody" for one. Only
// the card that asks for the code sees it (waitingSignIn). The phone app uses
// this file too, so its imports are relative.

type SessionAnswer = { data: { session: Session | null }; error: unknown };
type UserAnswer = { data: { user: User | null }; error: unknown };
type ClaimsAnswer = { data: { claims?: { sub?: unknown }; header?: { alg?: string } } | null; error: unknown };
type AuthMethods = {
  getSession?: () => Promise<SessionAnswer>;
  getUser?: (jwt?: string) => Promise<UserAnswer>;
  getClaims?: (jwt?: string, options?: unknown) => Promise<ClaimsAnswer>;
  onAuthStateChange?: (callback: (event: string, session: Session | null) => void) => unknown;
};

const NOBODY = { data: { session: null }, error: null };
const savedSession = new WeakMap<object, () => Promise<SessionAnswer>>();

/** Makes an auth client leave out a sign-in that is only half done. Returns the same object. */
export function withSecondStep<T extends object>(auth: T): T {
  const methods = auth as unknown as AuthMethods;
  if (savedSession.has(auth) || typeof methods.getSession !== "function") return auth;
  const getSession = methods.getSession.bind(auth);
  savedSession.set(auth, getSession);
  methods.getSession = async () => {
    const answer = await getSession();
    return sessionNeedsSecondStep(answer.data?.session) ? NOBODY : answer;
  };
  if (typeof methods.getUser === "function") {
    const getUser = methods.getUser.bind(auth);
    methods.getUser = async (jwt) => {
      const answer = await getUser(jwt);
      if (!answer.data?.user) return answer;
      const token = jwt ?? (await getSession()).data.session?.access_token;
      return needsSecondStep(token, answer.data.user)
        ? { data: { user: null }, error: new AuthSessionMissingError() }
        : answer;
    };
  }
  if (typeof methods.onAuthStateChange === "function") {
    const onAuthStateChange = methods.onAuthStateChange.bind(auth);
    methods.onAuthStateChange = (callback) =>
      onAuthStateChange((event, session) => callback(event, sessionNeedsSecondStep(session) ? null : session));
  }
  return auth;
}

/** The sign-in here that waits for its code, or null. */
export async function waitingSignIn(auth: object): Promise<Session | null> {
  const session = (await savedSession.get(auth)?.())?.data.session ?? null;
  return sessionNeedsSecondStep(session) ? session : null;
}

/** Whether a key could belong to a sign-in that waits for its code: the server alone knows. */
const mayWait = (token: string) => needsSecondStep(token, { factors: [{ id: "", status: "verified" }] });

/**
 * The same on Walkthru's server. The saved user there is only what the browser
 * sent, so who must still enter a code is asked of the sign-in server. That is
 * the question getClaims() already asks (claims-cache.ts keeps its answer),
 * unless the project signs its keys so that they are checked right here.
 */
export function withCheckedSecondStep<T extends object>(auth: T): T {
  const methods = auth as unknown as AuthMethods & { suppressGetSessionWarning?: boolean };
  if (savedSession.has(auth)) return auth;
  // Reading the saved user only ever hides a sign-in here, never trusts one.
  methods.suppressGetSessionWarning = true;
  withSecondStep(auth);
  if (typeof methods.getClaims !== "function" || typeof methods.getUser !== "function") return auth;
  const getClaims = methods.getClaims.bind(auth);
  methods.getClaims = async (jwt, options) => {
    const token = jwt ?? (await methods.getSession?.())?.data.session?.access_token;
    const answer = await getClaims(token, options);
    if (!token || !answer.data?.claims?.sub || answer.data.header?.alg?.startsWith("HS") || !mayWait(token)) return answer;
    const { error } = await methods.getUser!(token);
    return error ? { data: null, error } : answer;
  };
  return auth;
}
