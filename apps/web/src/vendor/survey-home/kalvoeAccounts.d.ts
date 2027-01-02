// Types for Survey's kalvoeAccounts.js (copied byte for byte; see README.md).
export type AccountsPage = "signIn" | "create" | "forgot" | "reset" | "password" | "link" | "security";
export type AccountsReason = "expired" | "confirmed" | "reset";
export type AccountsOptions = { returnTo?: string; noAccount?: boolean; company?: string; popup?: boolean; reason?: AccountsReason | ""; provider?: "google" | "azure" | "" };
export declare const ACCOUNTS_ORIGIN: "https://accounts.kalvoe.com";
export declare const SUITE_APP_HOSTS: Readonly<Record<string, "survey" | "walkthru" | "plot">>;
export declare const SUITE_APPS: readonly { id: "survey" | "walkthru" | "plot"; name: string; home: string }[];
export declare const ACCOUNTS_PAGES: Readonly<Record<AccountsPage, string>>;
export declare const ACCOUNTS_REASONS: readonly AccountsReason[];
export declare function suiteAppAt(hostname: string | null | undefined): "survey" | "walkthru" | "plot" | null;
export declare function isAccountsHost(browser?: Window | null): boolean;
export declare function usesAccountsPage(browser?: Window | null): boolean;
export declare function returnAddress(href: string): string;
export declare function safeReturnTo(value: unknown): string | null;
export declare function accountsUrl(page?: AccountsPage, options?: AccountsOptions, browser?: Window | null): string;
export declare function openAccountsWindow(browser?: Window | null): boolean;
export declare function goToAccounts(page?: AccountsPage, options?: AccountsOptions, browser?: Window | null): boolean;
