# Named sheet search in the link picker

At root054c528d, sheet titles participated in search and accessible labels but were absent from the visible candidate copy. With small, pending or unavailable previews, a matching named plan could not be identified from its title. The picker now shows the supplied title using its existing wrapping small-text style, alongside page number, explicit physical level and existing-neighbor captions. No edge-hit dimensions, adjacency rules, navigation or tracking authority changed.

Source d949a5e8 adds one actual PageLinkPicker regression: empty previews, uppercase title search, visible matching title and existing-neighbor caption, then explicit pending-floor review before any connection callback. That one case passed (1.79s; file12.30s).

The whole focused verification failed. Attempt1 executed zero tests due to an incorrect installed Vitest path and remains failed. Attempt2 corrected only that tool path, passed the test, then stopped during two-file lint when/tmp fell below the unchanged512MiB reserve. Both owned groups were absent and OOM counters remained zero. Lint is incomplete. No retry, browser, whole-viewer, full-app or latency pass is claimed. Exact plans, command logs, receipts and independent postfailure source check are retained here. The new owned Node compile cache is retained outside Git; no cache or raw data was deleted.
