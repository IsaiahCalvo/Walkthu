const NOT_LOADED = /dynamically imported module|Importing a module script failed|Unable to preload/i;
const WAITS_MS = [1000, 2000, 3000, 4000];

/**
 * Loads a part of the app, and asks again for ten seconds when its file does
 * not come: right after a release the site can lack a file for some seconds
 * (KAL-1054). With no internet it fails at once, so the person is told.
 * Safari keeps the first answer for good, so there only a reload helps.
 */
export async function loadAgain<T>(load: () => Promise<T>): Promise<T> {
  for (const wait of WAITS_MS) {
    try {
      return await load();
    } catch (error) {
      const message = error instanceof Error ? error.message : "";
      if (!NOT_LOADED.test(message) || navigator.onLine === false) throw error;
      await new Promise((resolve) => setTimeout(resolve, wait));
    }
  }
  return load();
}
