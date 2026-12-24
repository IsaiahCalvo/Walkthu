export type PageThumbStore = {
  clear: () => Promise<void>;
  /** Drops every picture kept for another account. */
  retainOnly: (actorId: string) => Promise<void>;
};

export function pageThumbStore(): PageThumbStore;
