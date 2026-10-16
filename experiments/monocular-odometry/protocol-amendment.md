# Pre-image checksum transcription correction

Before opening any real RGB image, RGB index, depth or ground-truth rows, the
external acquisition manifest revealed that the desk checksum in the frozen
protocol has 65 hexadecimal characters: a trailing `3` from its immediately
following byte count was accidentally concatenated. The actual 64-character
checksum (from the manifest, independently verified before replay) is:

`e983d6830916e66dc4a46a71368046b149b283de87769690e7aa4e0b9483530c`

The immutable original protocol SHA256 remains
`2f63c9ef1b3123b52d712482f41464b979fa435e374e0d4dba12e46812e178df`.
No algorithm, thresholds, calibration, sequence, controls or scoring changed.
This separate amendment preserves the original frozen bytes and the mistake.
