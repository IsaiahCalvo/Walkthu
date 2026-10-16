# Receipt/frame scope clarification before any recording experiment

The original15 authored controls passed. Source inspection then identified that
numeric receivedMs comparisons also need a declared common receipt clock/epoch,
separate from either source clock; a camera optical frame change cannot hide
inside the same source clock. The additive API now requires receipt_clock and
per-row receiptEpoch/frameEpoch. A mismatched domain or frame is failed metadata,
not numerically comparable. This is a provenance correction, no scoring/grid/
threshold change. Original15-control evidence remains unchanged. The amended
source and16-control actual check are separately hashed; no public/private
recording, actual Go or phone input has been read by this experiment.
