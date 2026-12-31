// Walkthru's types for Survey's webFilterAnswer.js (copied byte for byte; see README.md).
export const FILTER_ANSWERED: string;
/** Is this a web page that a company's filter sent in the server's place? */
export function isFilterAnswer(response: Response | null | undefined, url?: string): boolean;
/** `fetchImpl`, but such a page counts as no answer at all: it throws a TypeError. */
export function withoutFilterAnswers(fetchImpl: typeof fetch): typeof fetch;
