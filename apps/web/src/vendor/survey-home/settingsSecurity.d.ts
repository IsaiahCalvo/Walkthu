// Walkthru's types for Survey's settingsSecurity.js (copied byte for byte; see README.md).
export type SignInServer = { url: string; publicKey: string; token: string; fetchImpl?: typeof fetch };
/** One of the sign-in server's own rows, one for each way in. */
export type SignInIdentity = { provider: string; identity_data?: { email?: string } & Record<string, unknown> } & Record<string, unknown>;
export type SignInSecurity = {
  password: boolean;
  twoStep: boolean;
  /** Their names; null where the account can't have any. */
  passkeys: string[] | null;
  identities: SignInIdentity[];
  /** It signs in through its company. */
  company: boolean;
};
export type SignInSecurityRow = {
  key: "password" | "passkeys" | "two-step" | "company";
  /** Only the company's row, which is no setting. */
  name?: string;
  line: string;
  state: string | null;
  button: string;
  page: "" | "password" | "security";
};
export type SignInRow = {
  key: "sign-in-google" | "sign-in-microsoft";
  provider: "google" | "azure";
  icon: "google" | "microsoft";
  name: string;
  on: boolean;
  line: string | null;
  action: "add" | "remove" | null;
  identities: SignInIdentity[];
  /** Why it can't be taken off; empty when it can. */
  why: string;
};
export declare function readSignInSecurity(server: SignInServer): Promise<SignInSecurity>;
export declare function signOutEverywhereElse(server: SignInServer): Promise<unknown>;
export declare function signInSecurityRows(now: SignInSecurity | null): SignInSecurityRow[];
export declare function signInRows(now: { identities: readonly SignInIdentity[] | null; hidden?: readonly string[] }): SignInRow[];
export declare function removeLoginWords(login: { name: string }): { title: string; message: string; confirmLabel: string; danger: true };
export declare const SIGN_OUT_ELSEWHERE: Readonly<Record<"title" | "line" | "button" | "confirm" | "ask" | "done" | "failed", string>>;
export declare const SECURITY_UNREAD: string;
