// Types for Survey's humanCheck.js (copied byte for byte; see README.md).
export declare const HUMAN_CHECK_PAGE: "https://accounts.kalvoe.com/check";
export type AskHuman = (options: { action?: string }) => Promise<string>;
/** The answer in the server's place when the check did not finish. */
export type HumanCheckStopped = {
  data: { user: null; session: null };
  error: Error & { code: "human_check_failed" };
};
export declare function wantsHuman(error: unknown): boolean;
export declare function askHuman(options?: { action?: string; page?: string; win?: Window }): Promise<string>;
export declare function isAskingHuman(): boolean;
export declare function withHumanCheck<T>(
  call: (pass: string) => Promise<T>,
  options?: { action?: string; pass?: string; ask?: AskHuman },
): Promise<T | HumanCheckStopped>;
