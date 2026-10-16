# Extraction-only correction after strict safety failure

The one fixed author room1 archive completed1707110400 bytes in one network
attempt,369.442447567s; original MD5 gate passed. Original strict extraction then
rejected publisher symlinks and removed partial output. Exact traceback retained.
Metadata-only TAR inspection (no sensor decode/GT rows/error read) shows11dirs,
5658regular files and exactly2symlinks: dso/cam0/images and dso/cam1/images,
relative aliases to ../../mav0/cam0/data and ../../mav0/cam1/data respectively.

Do NOT create or follow those aliases: they are unused by the frozen candidate,
which only opens mav0 camera/IMU paths. New extraction helper skips exactly those
2 named relative DSO aliases and rejects any other link/special member. All regular
members retain exact bytes, with path/duplicate/count/per-file/6GiB/disk guards.
Require all actual candidate directories/indexes and at least one author GT CSV
to be REGULAR source paths; no alias substitute. No new download, input session,
source/algorithm/config/scoring changes or error-selected adjustment. Frozen207
runtime input hashes remain4decd2de006b6567a13405f471bae49df5af7d985b0d74e820194a8ef15c0501.
The archive has been acquired/metadata-inspected; do not call it unopened. Real
candidate output/GT have not been evaluated. Review primary/internal data rights
before any replay; raw imagery/IMU/GT/output stay outside Git.
