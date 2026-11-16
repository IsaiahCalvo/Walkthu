#!/bin/sh
# Builds the set of simulated walks the stress test scores. Run from hardware/wt1/firmware.
set -e
make -s build/wt1_sim
run() { # name seed [ENV=...]
  name=$1; seed=$2; shift 2
  mkdir -p runs/$name
  env "$@" python3 sim/walk_sim.py runs/$name $seed > /dev/null
  ./build/wt1_sim runs/$name/walk.bin runs/$name/ble.bin 2> runs/$name/fw.json
}
run base 7 BUILDING=building
run school 3 BUILDING=school
run tower 5 BUILDING=tower
run warehouse 4 BUILDING=warehouse
run school-drift 3 BUILDING=school GYRO_WANDER=6
run school-lanyard 8 BUILDING=school MOUNT=lanyard
run warehouse-pocket 9 BUILDING=warehouse MOUNT=pocket TWIST=25
run base-hard 11 BUILDING=building HARD=3
run tower-farnodes 12 BUILDING=tower NODE_FAR=0.6
run school-farnodes 13 BUILDING=school NODE_FAR=0.6
# Walks through walls pulled from real plans (kept outside the repo): REAL_PLANS=/folder/of/rowNN.json
if [ -n "$REAL_PLANS" ]; then
  for f in "$REAL_PLANS"/*.json; do
    n=$(basename "$f" .json)
    run real-$n 1 BUILDING=from_walls PLAN_JSON="$f"
  done
fi
