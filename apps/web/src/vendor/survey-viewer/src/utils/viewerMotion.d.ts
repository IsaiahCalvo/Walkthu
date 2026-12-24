/** Resolves once every viewer on the page is still, or after `maxMs`; null when they are still already. */
export function whenViewersStill(options?: { quietMs?: number; maxMs?: number }): Promise<unknown> | null;
