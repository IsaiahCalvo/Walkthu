// Walkthru's types for Survey's userColors.js (copied byte for byte; see README.md).
export type UserColor = { readonly name: string; readonly fill: string; readonly line: string };
export declare const USER_COLORS: readonly UserColor[];
export declare const USER_INITIALS_INK: string;
export declare const USER_INACTIVE_FILL: string;
export declare const USER_INACTIVE_INK: string;
export declare function hashUserId(id: unknown): number;
export declare function userColorIndex(id: unknown): number;
export declare function userColor(id: unknown): UserColor;
export declare function userColorFill(id: unknown): string;
export declare function assignUserColors(ids?: readonly unknown[], selfId?: unknown): Map<unknown, UserColor>;
