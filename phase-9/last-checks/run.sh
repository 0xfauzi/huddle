#!/bin/bash
# run.sh jobs parallel: each job's log in out/, a line per result in results.txt
L=$SCRATCH/fin; mkdir -p $L/out; : > $L/results.txt; cd ${WT:-/home/user/huddle-l-hand}
one(){ n=$(echo "$1"|tr ' /' '__'); s=$(date +%s); timeout 1500 python3 tests/e2e/$1 > $L/out/$n.log 2>&1; r=$?; echo "$r $(( $(date +%s)-s ))s $1 | $(grep -E '[0-9]+/[0-9]+ checks|passed' $L/out/$n.log | tail -1 | cut -c1-120)" >> $L/results.txt; }
export -f one; export L
xargs -P${2:-2} -I{} bash -c 'one "{}"' < $1; echo ALL DONE >> $L/results.txt
