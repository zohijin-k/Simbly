#!/bin/sh
# Waits (max 30 min) until external CPU <= 100% on 3 consecutive checks 15 s apart, then runs one DEV-1 attempt.
# Same waiting rule as wait-and-record.sh (EVP-2). The recorder re-checks the precondition before every run.
ATTEMPT="$1"
cd "$(dirname "$0")/../.." || exit 2
ok=0; tries=0
while [ $tries -lt 120 ]; do
  p=$(node -e 'import("./research/measure/record-tiles.mjs").then(m=>console.log(Math.round(m.externalCpuPercent())))')
  if [ "$p" -le 100 ]; then ok=$((ok+1)); else ok=0; fi
  echo "$(date +%H:%M:%S) external=${p}% quiet_checks=${ok}"
  if [ $ok -ge 3 ]; then
    node research/measure/record-dev.mjs --attempt "$ATTEMPT" 2>&1 | tr '\r' '\n' | tail -2
    exit 0
  fi
  tries=$((tries+1)); sleep 15
done
echo "precondition never met within 30 min; DEV-1 attempt $ATTEMPT not started"
exit 3
