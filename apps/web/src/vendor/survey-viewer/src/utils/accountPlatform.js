// Walkthru shim for Survey's src/utils/accountPlatform.js: only what a link on
// the page needs. Walkthru's own file, never synced.
export const openExternalDestination = async (url) => {
  window.open(url, '_blank', 'noopener,noreferrer');
};
