/**
 * A Node named as an IT closet ("MDF", "IDF 2", "IT closet 3") with no Category. It goes to Plot in the job file's
 * `closets`, and Plot makes it a closet on the same spot (KAL-1010). Plot's `src/document/walk-closets.ts` keeps the
 * same rule.
 */
const CLOSET_NAME =
  /^(?:(?:mdf|idf)(?:\s?\/\s?(?:mdf|idf))?(?: (?:room|closet))?|(?:it|network|data|telecom|server) (?:room|closet))(?:[\s#-]*(?:\d{1,3}[a-z]?|[a-z])(?:[.-]\d{1,3}[a-z]?)?)?$/i;

export const isClosetName = (name: string): boolean =>
  CLOSET_NAME.test(name.trim().replace(/\s+/g, " "));
