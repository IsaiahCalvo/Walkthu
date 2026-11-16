# runs the whole chain for several walks: simulator -> firmware -> Walkthru tracker
set -e
cd "$(dirname "$0")"
for cfg in "1 1 0" "2 1 0" "3 1 0" "4 1 0" "5 1 0" "6 3 0" "7 3 0" "8 1 1" "9 3 1"; do
  set -- $cfg; seed=$1; hard=$2; perr=$3; d=runs/s$seed-h$hard-p$perr; mkdir -p $d
  HARD=$hard PLAN_ERROR=$perr python3 sim/walk_sim.py $d $seed > $d/sim.txt
  make -s build/wt1_sim >/dev/null; ./build/wt1_sim $d/walk.bin $d/ble.bin 2> $d/fw.json
  (cd ../../../packages/shared && WT_SIM_DIR=$OLDPWD/$d npx vitest run src/tracker/sim-e2e.test.ts > $OLDPWD/$d/ts.txt 2>&1 || true)
  python3 - $d <<'PY'
import json,sys
d=sys.argv[1]; r=json.load(open(d+"/report.json")); f=r["results"]["full"]
print(d, "live %.2f/%.1f" % (f["live"]["meanM"], f["live"]["p90M"]), "after %.2f/%.1f" % (f["smoothed"]["meanM"], f["smoothed"]["p90M"]),
      "floor %.3f" % f["smoothed"]["floorRight"], "media max %.1f" % max(m["errorM"] for m in r["media"]), [c["kind"] for c in r["floorChanges"]], "drops", r["droppedFragments"], "clock %.1f ms" % r["clockErrorMs"])
PY
done
