set -e
B=wt1.kicad_pcb
kicad-cli pcb export gerbers -o out/gerbers/ -l F.Cu,In1.Cu,In2.Cu,B.Cu,F.Paste,B.Paste,F.Silkscreen,B.Silkscreen,F.Mask,B.Mask,Edge.Cuts --subtract-soldermask $B >/dev/null
kicad-cli pcb export drill -o out/gerbers/ --format excellon --excellon-separate-th $B >/dev/null
(cd out/gerbers && rm -f ../wt1-gerbers.zip && zip -q ../wt1-gerbers.zip *)
kicad-cli pcb export pos -o out/wt1-positions.csv --format csv --units mm --side both $B >/dev/null
kicad-cli pcb export step -o out/wt1-board.step --subst-models --force $B >/dev/null 2>&1 || true
kicad-cli pcb export svg -o out/wt1-top.svg -l F.Cu,F.Silkscreen,F.Mask,Edge.Cuts --page-size-mode 2 --exclude-drawing-sheet $B >/dev/null
kicad-cli pcb export svg -o out/wt1-bottom.svg -l B.Cu,B.Silkscreen,Edge.Cuts --mirror --page-size-mode 2 --exclude-drawing-sheet $B >/dev/null
python3 -c "import cairosvg;cairosvg.svg2png(url='out/wt1-top.svg',write_to='out/wt1-board-top.png',output_width=1400,background_color='white');cairosvg.svg2png(url='out/wt1-bottom.svg',write_to='out/wt1-board-bottom.png',output_width=1400,background_color='white')"
cp drc.txt out/wt1-design-check.txt; cp $B wt1.kicad_pro out/ 2>/dev/null || cp $B out/
ls out out/gerbers
