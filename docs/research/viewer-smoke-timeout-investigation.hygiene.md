# Scope viewer smoke queries to the real interaction subtree

The smoke now queries each pin inside its actual floor/page wrapper, notes action
and editor inside the real pin popup, tool buttons inside the current viewer
toolbar, and page-link controls/picker/navigation inside the current link overlay.
Toolbar and overlay helpers re-query their actual mounted roots after rerenders
or reopen, avoiding detached-root shortcuts. The overlay/picker source confirms
these controls are actual descendants rather than separate body portals.

All four test names, action order, assertion count and original timeout values
remain unchanged. No mocks, skips, waits, test-limit or product changes were
added. The first workflow removes its notes listener in finally, including
thrown/rejected paths; this does not claim Vitest timeout cancels pending async
queries. Original failed and successful diagnostic evidence remains preserved.

The change targets expensive irrelevant-tree accessibility scans observed in the
phase diagnostic. It does not prove the prior timeout cause or promise a quiet
performance comparison. Execution is held until the parent’s public replay ends;
the next check is original four smoke cases plus six portal cases and scoped lint
under a separately scheduled120s whole bound.
