I=/opt/esp/esp-idf/components
INC=$(cat chk/inc.txt)
for f in "$@"; do echo "== $f"; gcc -m32 -fsyntax-only -std=gnu17 -Werror=implicit-function-declaration -Werror=incompatible-pointer-types -Werror=int-conversion -Wno-cpp -DESP_PLATFORM -D__XTENSA__ -D__XTENSA_WINDOWED_ABI__ -D_GNU_SOURCE -nostdinc -isystem /usr/lib/gcc/x86_64-linux-gnu/13/include -I$I/newlib/platform_include -isystem /usr/include/newlib $INC -I../core $f 2>&1 | grep -E "error|implicit" | head -${N:-8}; done
