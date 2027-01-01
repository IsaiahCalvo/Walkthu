// Types for Survey's secondStep.js (copied byte for byte; see README.md).
export type SignInFactor = { id: string; status: string };
/** Any user or session, as Supabase or a saved cookie gives it. */
type WithFactors = { factors?: SignInFactor[] | null } | null | undefined;
type SavedSignIn = { access_token?: string | null; user?: unknown } | null | undefined;
export declare function tokenClaims(accessToken: string | null | undefined): Record<string, unknown> | null;
export declare function provenFactors(user: WithFactors): SignInFactor[];
export declare function needsSecondStep(accessToken: string | null | undefined, user: WithFactors): boolean;
export declare function sessionNeedsSecondStep(session: SavedSignIn): boolean;
export declare const SECOND_STEP_REFUSED_MESSAGE: string;
