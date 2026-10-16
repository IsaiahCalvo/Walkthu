# ATD35 archive: exact directory and extraction size

Strict HTTP Range inspection of the [official AOSP ATD35 x86_64 revision1 archive](https://dl.google.com/android/repository/sys-img/aosp_atd/x86_64-35_r01.zip) succeeded. The ZIP contains24 members totaling **1,778,783,536 decoded bytes**. This is **1,048,342B larger** than the standard AOSP35 archive's previously recorded decoded total, even though the ATD download is92MB smaller. ATD does not reduce declared decoded file lengths; actual allocated storage remains unmeasured.

Only100,892B of archive ranges were read across26 requests, plus20,188B of official filesystem-format source: **121,080B total response bodies**, below the2MiB task cap. Every archive response was206 with the exact requested Content-Range, object size690,340,274B, ETag `"35a5d93"`, and Last-Modified `Mon, 28 Oct 2024 19:10:11 GMT`. Later prefix reads also sent If-Match. Non206 or ignored Range responses would be closed before consuming their body; there is no full-response fallback. This counts consumed response bodies, not TLS/socket/header bytes.

The central directory is2,019B at offset690,338,233, SHA256 `6c42123152612722d258cbe62c15f912dec9ac3d50e02cc1531f1ca705afe5fb`. Its exact records—names, offsets, methods, CRC32, compressed/decoded sizes and attributes—are in [receipt.json](receipt.json). No encryption, duplicate/unsafe paths, symlink or unsupported compression entries were admitted. Whole archive publisher SHA1 `e150a7d402da4248f2901989dc856a9caf42a35d` remains **unverified** because the full archive was not downloaded. Consistent server validators and observed range hashes do not replace that future check.

| Member | Compressed bytes | ZIP decoded bytes |
| --- | ---: | ---: |
| `system.img` | 633,145,308 | 1,622,147,072 |
| `vendor.img` | 37,593,294 | 111,149,056 |
| `kernel-ranchu` | 16,944,224 | 19,137,536 |
| `ramdisk.img` | 1,939,564 | 2,141,831 |
| `encryptionkey.img` | 19,539 | 18,874,368 |
| `NOTICE.txt` | 680,726 | 5,269,142 |
| Other18 metadata/data members | 13,591 | 64,531 |

The first five payloads already total **1,773,449,863 decoded bytes**. All remaining files add only5,333,673B, almost all the NOTICE. Omitting license notices is not the proposed optimization. Preserve all24 members if this image is eventually admitted; there is no demonstrated useful trim that makes the current storage sufficient.

## Which dependencies can safely be omitted?

The archive's actual `advancedFeatures.ini` enables `EncryptUserData`, `DynamicPartition`, `ModemSimulator` and related features. The cached [official emulator main source](https://android.googlesource.com/platform/external/qemu/+/refs/heads/emu-master-dev/android-qemu2-glue/main.cpp?format=TEXT), retained as bounded excerpts with its decoded hash, loads vendor/system images, requires kernel/ramdisk, and initializes the AVD encryption partition by copying `encryptionkey.img` from the system-image directory. With EncryptUserData enabled, that initialization can fail if the seed is absent. It also reads verified-boot parameters and the image's kernel command line. This branch is supporting source evidence, not an attestation of the selected emulator37 release binary.

Keep `source.properties`, `advancedFeatures.ini`, `kernel_cmdline.txt`, `VerifiedBootParams.textproto`, the small `data/` templates and NOTICE alongside the image payloads. The data templates cost only tens of kilobytes and match configured modem/display features. There is no safe source-backed reason to delete the18.9MB encryption seed, disable the feature, omit vendor/ramdisk or substitute another image. SDK emulator/platform-tools are already cached separately; their bytes and writable AVD files are additional to this archive total. No userdata image appears among these24 members; future writable state still needs a separately measured allowance.

## Sparse format and allocated storage remain separate

All four `.img` entries' decoded first64 bytes lack the Android sparse-file magic. Two additional bounded4KiB-prefix passes for system/vendor did not match the admitted ext-filesystem or EROFS superblock predicates. Those results and the official EROFS definition used for interpretation are retained, with no guessed filesystem classification. No whole image CRC, filesystem traversal or allocation scan occurred.

The ZIP decoded size is the future file length. It does not prove how many host blocks a sparse-aware writer would allocate, how much overlay/tmpfs memory is needed, how a logical partition is laid out, or how large AVD/QCOW writes and guest RAM become. A future sparse-aware extraction would need its own actual correctness and allocation evidence; no such saving is assumed here.

At the final read-only filesystem snapshot, overlay free space was445,767,680B and `/tmp` free space1,613,336,576B. The complete compressed archive alone exceeds current overlay free space by244,572,594B. A straightforward full-write extraction exceeds current `/tmp` free space by165,446,960B **before** mutable AVD files or guest memory. Even `system.img` alone exceeds that `/tmp` snapshot. These are changing free-space snapshots, not an immutable resource limit or a request to delete retained evidence. This method cannot honestly admit acquisition/extraction now without additional measured headroom or a separately validated allocation method.

## Actual public image identity, not capability

The full small `source.properties`, `build.prop` and `advancedFeatures.ini` were range-read, decoded and CRC32-verified. They identify AOSP ATD35/x86_64 revision1, product `sdk_slim_x86_64`, build `AE3A.240806.019`/12368160, userdebug/test-keys, and September2024 build metadata. This confirms the published archive's product identity aligns with the earlier source investigation. It does not enumerate the installed WebView inside the image or prove its Worker/WASM/camera behavior.

There was no full image acquisition, installation, extraction, emulator launch, SDK mutation, APK work, test run or guest execution. Startup speed, WebView capability, native capture and physical accuracy remain unmeasured. The initial script parser typo failed before any network request and is retained separately. All metadata passes and exact scripts remain in this directory; prior failed/running guest and APK evidence was untouched. The sparse documentation worktree occupied only about0.1MB, avoiding another full checkout.
