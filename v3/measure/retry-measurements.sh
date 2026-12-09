#!/bin/sh
# Keeps trying the registered measurements in quiet windows (no threshold changes, never touches other processes).
# DEV-1 first (gates the development simulation), then EVP-2. Each wait-and-record pass waits up to 30 min.
#   sh v3/measure/retry-measurements.sh <dev_attempt> <evp2_attempt> <deadline_epoch>
cd "$(dirname "$0")/../.." || exit 2
DEV=$1; EVP=$2; DEADLINE=$3
conforming() { node -e "process.exit(JSON.parse(require('fs').readFileSync('$1','utf8')).conformance.conforming?0:1)"; }
dev_done=0
while [ "$(date +%s)" -lt "$DEADLINE" ] && [ $dev_done -eq 0 ]; do
  sh v3/measure/wait-and-record-dev.sh "$DEV" >> "v3/results/dev1-attempt$DEV.log" 2>&1
  f="v3/data/measurements/r1-dev1-a$DEV.json"
  if [ -f "$f" ]; then
    if conforming "$f"; then dev_done=1; else DEV=$((DEV+1)); fi
  fi
done
if [ $dev_done -eq 1 ]; then
  node v3/validation/evaluate-dev.mjs && node v3/tools/apply-dev1.mjs && node v3/tools/build-evidence.mjs > /dev/null
  if node --test v3/tests/dev-engine.test.mjs > v3/results/dev1-d3-test.log 2>&1; then D3=pass; else D3=fail; fi
  node v3/tools/apply-dev1.mjs --d3 $D3 && node v3/tools/build-evidence.mjs > /dev/null
  echo "DEV-1 judged (a$DEV), D3=$D3" >> v3/results/measurement-retry.log
fi
evp_done=0
while [ "$(date +%s)" -lt "$DEADLINE" ] && [ $evp_done -eq 0 ]; do
  sh v3/measure/wait-and-record.sh "$EVP" >> "v3/results/evp2-attempt$EVP.log" 2>&1
  f="v3/data/measurements/r1-evp2-a$EVP.json"
  if [ -f "$f" ]; then
    if conforming "$f"; then evp_done=1; else EVP=$((EVP+1)); fi
  fi
done
[ $evp_done -eq 1 ] && node v3/validation/evaluate-evp.mjs 2 >> v3/results/measurement-retry.log 2>&1
echo "$(date +%H:%M:%S) retry finished: dev_done=$dev_done (a$DEV) evp2_done=$evp_done (a$EVP)" >> v3/results/measurement-retry.log
