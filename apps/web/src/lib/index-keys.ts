/** The different values one IndexedDB index holds, without reading its rows. */
export function indexKeys(index: IDBIndex): Promise<string[]> {
  return new Promise((resolve, reject) => {
    const keys: string[] = [];
    const request = index.openKeyCursor(null, "nextunique");
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const cursor = request.result;
      if (!cursor) return resolve(keys);
      keys.push(String(cursor.key));
      cursor.continue();
    };
  });
}
