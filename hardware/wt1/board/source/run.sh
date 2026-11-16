#!/bin/sh
# Rebuilds the WT-1 board from design.py. Run from anywhere: sh board/source/run.sh [build-dir]
# Needs KiCad 7 (pcbnew Python module, kicad-cli), numpy, scipy, matplotlib. Takes a few minutes.
# Results land in board/: wt1.kicad_pcb, wt1-bom.csv, wt1-wiring.csv, wt1-positions.csv, wt1-design-check.txt, wt1-netlist-check.txt.
# Gerbers, drill files, board pictures and the STEP model stay in <build-dir>/out (they are not kept in the repo).
set -e
S=$(cd "$(dirname "$0")" && pwd); BOARD=$(dirname "$S")
B=${1:-/tmp/wt1-build}; mkdir -p "$B/out/gerbers"; cd "$B"
python3 "$S/check.py" netlist > out/wt1-netlist-check.txt || { cat out/wt1-netlist-check.txt; exit 1; }
python3 "$S/build.py" p1.kicad_pcb
python3 "$S/prep_route.py" p1.kicad_pcb r1.kicad_pcb r1.dsn > /dev/null
python3 "$S/export_pads.py" r1.kicad_pcb pads.json
# These nets go first (short pairs, wide power tracks, buses). The router then pushes nets aside and retries until none are open.
python3 "$S/router.py" pads.json routes.json "${EARLY:-XTAL_32K_P,XTAL_32K_N,MAG_CAP,VBAT,VSYS,VBUS,BAT_NTC,USB_DP_C,USB_DN_C,I2C_SDA,I2C_SCL,I2S_SCK,I2S_WS,I2S_SD,UART_RX,UART_TX}" | tee route.log
grep -q "fails \[\]" route.log || { echo "ROUTER LEFT NETS OPEN"; exit 1; }
python3 "$S/apply_routes.py" r1.kicad_pcb routes.json routed.kicad_pcb
python3 "$S/finish.py" routed.kicad_pcb wt1.kicad_pcb
python3 "$S/drc.py" wt1.kicad_pcb drc.txt
python3 "$S/check.py" board wt1.kicad_pcb >> out/wt1-netlist-check.txt
(cd "$S" && python3 bom.py "$B/out")
B=wt1.kicad_pcb
kicad-cli pcb export gerbers -o out/gerbers/ -l F.Cu,In1.Cu,In2.Cu,B.Cu,F.Paste,B.Paste,F.Silkscreen,B.Silkscreen,F.Mask,B.Mask,Edge.Cuts --subtract-soldermask $B >/dev/null
kicad-cli pcb export drill -o out/gerbers/ --format excellon --excellon-separate-th $B >/dev/null
(cd out/gerbers && rm -f ../wt1-gerbers.zip && zip -q ../wt1-gerbers.zip *)
kicad-cli pcb export pos -o out/wt1-positions.csv --format csv --units mm --side both $B >/dev/null
kicad-cli pcb export step -o out/wt1-board.step --subst-models --force $B >/dev/null 2>&1 || true
kicad-cli pcb export svg -o out/wt1-top.svg -l F.Cu,F.Silkscreen,F.Mask,Edge.Cuts --page-size-mode 2 --exclude-drawing-sheet $B >/dev/null
kicad-cli pcb export svg -o out/wt1-bottom.svg -l B.Cu,B.Silkscreen,Edge.Cuts --mirror --page-size-mode 2 --exclude-drawing-sheet $B >/dev/null
python3 -c "import cairosvg;cairosvg.svg2png(url='out/wt1-top.svg',write_to='out/wt1-board-top.png',output_width=1400,background_color='white');cairosvg.svg2png(url='out/wt1-bottom.svg',write_to='out/wt1-board-bottom.png',output_width=1400,background_color='white')" || true
cp drc.txt out/wt1-design-check.txt
cp wt1.kicad_pcb out/; [ -f wt1.kicad_pro ] && cp wt1.kicad_pro out/ || true
for f in wt1.kicad_pcb wt1-bom.csv wt1-wiring.csv wt1-positions.csv wt1-design-check.txt wt1-netlist-check.txt; do cp "out/$f" "$BOARD/$f"; done
echo "done: $BOARD"
