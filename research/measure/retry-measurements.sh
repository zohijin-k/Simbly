#!/bin/sh
# Keeps trying the registered measurements in quiet windows (no threshold changes, never touches other processes).
# DEV-1 first (gates the development simulation), then EVP-2. Each wait-and-record pass waits up to 30 min.
#   sh research/measure/retry-measurements.sh <dev_attempt> <evp2_attempt> <deadline_epoch>
cd "$(dirname "$0")/../.." || exit 2
DEV=$1; EVP=$2; DEADLINE=$3
conforming() { node -e "process.exit(JSON.parse(require('fs').readFileSync('$1','utf8')).conformance.conforming?0:1)"; }
dev_done=0
while [ "$(date +%s)" -lt "$DEADLINE" ] && [ $dev_done -eq 0 ]; do
  sh research/measure/wait-and-record-dev.sh "$DEV" >> "research/results/dev1-attempt$DEV.log" 2>&1
  f="research/data/measurements/r1-dev1-a$DEV.json"
  if [ -f "$f" ]; then
    if conforming "$f"; then dev_done=1; else DEV=$((DEV+1)); fi
  fi
done
if [ $dev_done -eq 1 ]; then
  node research/validation/evaluate-dev.mjs && node research/tools/apply-dev1.mjs && node research/tools/build-evidence.mjs > /dev/null
  if node --test tests/research/dev-engine.test.mjs > research/results/dev1-d3-test.log 2>&1; then D3=pass; else D3=fail; fi
  node research/tools/apply-dev1.mjs --d3 $D3 && node research/tools/build-evidence.mjs > /dev/null
  echo "DEV-1 judged (a$DEV), D3=$D3" >> research/results/measurement-retry.log
fi
evp_done=0
while [ "$(date +%s)" -lt "$DEADLINE" ] && [ $evp_done -eq 0 ]; do
  sh research/measure/wait-and-record.sh "$EVP" >> "research/results/evp2-attempt$EVP.log" 2>&1
  f="research/data/measurements/r1-evp2-a$EVP.json"
  if [ -f "$f" ]; then
    if conforming "$f"; then evp_done=1; else EVP=$((EVP+1)); fi
  fi
done
[ $evp_done -eq 1 ] && node research/validation/evaluate-evp.mjs 2 >> research/results/measurement-retry.log 2>&1
echo "$(date +%H:%M:%S) retry finished: dev_done=$dev_done (a$DEV) evp2_done=$evp_done (a$EVP)" >> research/results/measurement-retry.log
