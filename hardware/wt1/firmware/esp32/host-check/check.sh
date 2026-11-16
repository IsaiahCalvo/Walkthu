#!/bin/sh
# Syntax-checks the ESP-IDF layer (esp32/main/*.c) against the real ESP-IDF headers with the
# computer's own gcc. No Espressif compiler needed. It catches wrong function names, wrong
# argument types and missing fields; it cannot link or run anything.
#   sh host-check/check.sh            all files
#   sh host-check/check.sh main/ble.c one file
# Needs: ESP-IDF v5.3.x source (IDF_PATH, default /opt/esp/esp-idf), gcc with -m32, newlib headers
# (libnewlib-dev), and the esp-idf-kconfig Python package for the real sdkconfig.h.
cd "$(dirname "$0")/.." || exit 2
IDF=${IDF_PATH:-/opt/esp/esp-idf}
OUT=${WT_CHECK_OUT:-host-check/out}
python3 host-check/gen_sdkconfig.py "$IDF" sdkconfig.defaults "$OUT" 2>"$OUT.log" || { cat "$OUT.log"; echo "could not make sdkconfig.h"; exit 2; }
grep "unknown kconfig symbol" "$OUT.log" && { echo "sdkconfig.defaults names a setting ESP-IDF does not have"; rm -f "$OUT.log"; exit 1; }
rm -f "$OUT.log"
INC=$(sed -e "s#-Ichk#-I$OUT -Ihost-check/shim#" -e "s#/opt/esp/esp-idf#$IDF#g" host-check/inc.txt)
GCCINC=$(gcc -m32 -print-file-name=include)
[ $# -eq 0 ] && set -- main/*.c
bad=0
for f in "$@"; do
  echo "== $f"
  # -Wno-cpp, -fpermissive-style relaxations: IDF headers assume the Xtensa compiler; only real mistakes in our files should stop this
  if ! gcc -m32 -fsyntax-only -std=gnu17 -Wall -Wno-cpp -Wno-unused-parameter -Wno-address-of-packed-member \
      -Werror=implicit-function-declaration -Werror=incompatible-pointer-types -Werror=int-conversion \
      -DESP_PLATFORM -D__XTENSA__ -D__XTENSA_WINDOWED_ABI__ -D_GNU_SOURCE -DIDF_VER=\"v5.3.1\" -nostdinc -isystem "$GCCINC" \
      -I"$IDF/components/newlib/platform_include" -isystem /usr/include/newlib $INC -I../core "$f" 2>"$OUT/err.txt"; then bad=1; fi
  grep -E "error|warning: .*(main/|core/)|^main/.*warning|^\.\./core/.*warning" "$OUT/err.txt" | head -${N:-12}
done
[ $bad -eq 0 ] && echo "all files pass the syntax check" || echo "FAILED"
exit $bad
