/**
 * Sends what this walk still keeps on this device before a file is made from
 * the server's copy (Send to Plot or Survey, an export). A note typed a
 * moment before was missing from the file. Resolves with what didn't get
 * there, in words, or "" when the file has everything.
 */
export async function sendWorkFirst(walkthroughId: string): Promise<string> {
  // Loaded on use: it brings every outbox, which Home doesn't need.
  const left = await import("./send-waiting-work").then(
    ({ sendWaitingWork }) => sendWaitingWork(walkthroughId),
    () => 0,
  );
  return notSentWarning(left);
}

export function notSentWarning(count: number): string {
  if (count <= 0) return "";
  return count === 1
    ? "1 change on this device is left out: it hasn’t been sent yet. Check your connection, then try again."
    : `${count} changes on this device are left out: they haven’t been sent yet. Check your connection, then try again.`;
}
