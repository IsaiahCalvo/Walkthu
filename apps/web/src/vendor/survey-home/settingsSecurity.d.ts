// Walkthru's types for Survey's settingsSecurity.js (copied byte for byte; see README.md).
export type SignInServer = { url: string; publicKey: string; token: string; fetchImpl?: typeof fetch };
export type SignInSecurity = {
  password: boolean;
  twoStep: boolean;
  /** Their names; null where the account can't have any. */
  passkeys: string[] | null;
  linked: Array<"google" | "azure">;
  /** It signs in through its company. */
  company: boolean;
};
export type SignInSecurityRow = {
  key: "password" | "passkeys" | "two-step" | "companies" | "company";
  title: string;
  hint: string;
  state: string;
  button: string;
  page: "" | "password" | "security";
};
export declare function readSignInSecurity(server: SignInServer): Promise<SignInSecurity>;
export declare function signOutEverywhereElse(server: SignInServer): Promise<unknown>;
export declare function signInSecurityRows(now: SignInSecurity | null): SignInSecurityRow[];
export declare const SIGN_OUT_ELSEWHERE: Readonly<Record<"title" | "hint" | "button" | "ask" | "done" | "failed", string>>;
export declare const SECURITY_UNREAD: string;
