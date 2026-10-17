Independent source ACK for selective NDK ABI2 reuse

Reviewed `d39b57f6b91b5f8cc2ffbdc8b51177b44e0dc34f`, stage `c8d7e4410c810043f85b7a9876360eed161d54f748de9fd9fe51a20861b857ab`, wrapper `2264900980c1d2494fbfec2715f03785f918b485bc3aa4f2c8bfe24a432f1da0`. Both concrete findings are resolved: final-only guard failure now returns nonzero; overlay output now prospectively admits the actual stronger512MiB reserve plus64MiB output budget.

The recipe preserves19 actual NDK contexts, rebuilds3 glue units, reconciles preprocessor/actual depfiles and22 link objects, and statically inspects a distinct ABI2 library. Combined55 evidence preserves the original failed209.960s/tool137/zombie result.

Actual acceptance still requires caller exit/wall/cleanup plus a final memory/OOM/disk/output observation. The reused supervisor does not sample its cleanup/publication tail. Own/per-compiler RSS remains UNKNOWN. Five new fault controls and all compiler/link/static checks remain unrun by this reviewer.

No tests, compilers, SDK commands, estimator, ELF or raw records were executed. Exact selected Git-byte bindings and limits are in [final.json](./final.json).
