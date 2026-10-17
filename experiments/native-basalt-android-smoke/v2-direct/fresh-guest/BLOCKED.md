The fresh512MiB hypothesis is not admitted.

Published modern emulator source enforces a6GiB data minimum in absent-data first-time setup for API24+, and checks1.2 times the requested data size. The separate AVD-filesystem guard uses2GiB in that source; official documentation says5GB. Exact installed37.2.12/build16428233 source equivalence remains unknown. See the independently captured primary sources in docs/research/android-emulator-disk-guard (c8fbdb8c). No source, image or guest was prepared or launched from the discarded fresh512 draft, and no old state was shrunk or mutated.

The next admitted source investigation uses the existing immutable warm image through a new privateRAM copy with a real filesystem, actual lower configured guestRAM, explicit sampled growth bound, full forensic-copy reserve and unchanged original signal/native deadlines. It must pass independent source/budget checks before execution.
