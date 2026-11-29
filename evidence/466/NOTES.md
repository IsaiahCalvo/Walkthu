# Walkthu #466: [UI] Walkthru: Audio quality options run off the right edge on a phone

Original issue: https://github.com/IsaiahCalvo/Walkthu/issues/466
State when backfilled: open

## Steps taken

1. Sign in to Walkthru Nightly.
2. Set the window to 390×844 (phone).
3. Open Settings › Capture & Audio.
4. Look at the Audio quality options (Low / Standard / High).

## What went wrong

On Settings › Capture & Audio, at 390px wide, the Audio quality segmented control runs off the right edge. The last option shows as "High (128 kb" (Tester also saw "High (128 kbps)" clipped this way). The end of the label is hidden. Tester noted the control uses `w-fit overflow-hidden nowrap`.

The Photo size control on the same screen (Original, Resized 2400px, Resized 1200px) still fits.

Searched open and closed Walkthu issues for "audio quality", kbps, Capture, and overflow. No existing issue covers this. #411 is about phone control sizes, not this clipped label.

## What it should do

The options wrap or shrink to fit, and every label is readable. No new UI.

## Files

- `audio-quality-390.png`

These files were stored only on the shared tester/Lens machine and are now on the `qa-evidence` branch so any agent or machine with repo access can see them.
