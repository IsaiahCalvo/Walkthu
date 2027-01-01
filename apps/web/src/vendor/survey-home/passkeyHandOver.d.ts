// Types for Survey's passkeyHandOver.js (copied byte for byte; see README.md).
export type PasskeyAnswer = { refreshToken: string; cancelled?: undefined } | { cancelled: true; refreshToken?: undefined };
export type PasskeyAsk = { url: string; read(address: string): PasskeyAnswer };
export declare const PASSKEY_PAGE: "https://accounts.kalvoe.com/passkey";
export declare function askForPasskey(options: {
  app: "survey" | "walkthru" | "plot";
  back: string;
  page?: string;
  random?: (count: number) => ArrayLike<number>;
}): PasskeyAsk;
export declare function readPasskeyAsk(hash: string, allowed: (back: string) => string): {
  app: string;
  finished(refreshToken: string): string;
  cancelled(): string;
} | null;
