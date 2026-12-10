#!/bin/sh
# Phase 4 measurement queue. Runs the pending registered measurements strictly in this order, each only in a quiet window:
#   1. EVP-2   2. DEV-1   3. FX-2 (F2 eligible judged run)   4. xplat full test suite
# Same waiting rule as wait-and-record*.sh (external CPU <= 100% on 3 consecutive checks 15 s apart). Thresholds are the
# registered ones and are never changed here. Other processes are never stopped or modified.
# Non-conforming attempts (environment stop) move to the next attempt number, as the registrations allow
# ("only the first conforming attempt is judged"). A judged result is never re-run.
# While a recorder is actually measuring, v3/results/.measuring exists (operator: do not start tests or builds then).
#   sh v3/measure/phase4-queue.sh <evp2_attempt> <dev_attempt> <deadline_epoch>
cd "$(dirname "$0")/../.." || exit 2
# RETIRED in Phase 5 (2026-11-30): its FX-2 loop retried a crashing runner 700 times (v3/results/fx2-launch-failures.json).
# The file is kept unchanged below as a record; use the tested queue instead:  node v3/measure/queue.mjs --steps xplat
echo "phase4-queue.sh is retired; use: node v3/measure/queue.mjs (see v3/tests/queue.test.mjs)" >&2
exit 5
EVP=$1; DEV=$2; DEADLINE=$3
LOG=v3/results/phase4-queue.log
LOCK=v3/results/.measuring
log() { echo "$(date '+%Y-%m-%d %H:%M:%S') $*" >> "$LOG"; }
conforming() { node -e "process.exit(JSON.parse(require('fs').readFileSync('$1','utf8')).conformance.conforming?0:1)"; }
ext() { node -e 'import("./v3/measure/record-tiles.mjs").then(m=>console.log(Math.round(m.externalCpuPercent())))'; }
# wait_quiet <logfile>: returns 0 after 3 consecutive quiet checks, 1 after 30 min or deadline.
wait_quiet() {
  ok=0; tries=0
  while [ $tries -lt 120 ] && [ "$(date +%s)" -lt "$DEADLINE" ]; do
    p=$(ext)
    if [ "$p" -le 100 ]; then ok=$((ok+1)); else ok=0; fi
    echo "$(date +%H:%M:%S) external=${p}% quiet_checks=${ok}" >> "$1"
    [ $ok -ge 3 ] && return 0
    tries=$((tries+1)); sleep 15
  done
  echo "$(date +%H:%M:%S) precondition not met within this 30 min pass (or deadline)" >> "$1"
  return 1
}
trap 'rm -f "$LOCK"; log "queue interrupted"; exit 130' INT TERM HUP
log "queue start evp2=a$EVP dev1=a$DEV deadline=$(date -r "$DEADLINE" '+%Y-%m-%d %H:%M:%S')"

# A step whose registered evaluation already judged a conforming attempt is skipped — a judged result is never re-run.
judged() { [ -f "$1" ] && node -e "const e=JSON.parse(require('fs').readFileSync('$1','utf8'));process.exit((e.measurement&&e.measurement.conforming!==false&&e.verdict!=='not-judged'&&(e.V1||e.D2))?0:1)"; }

# 1. EVP-2
evp_done=0
if judged v3/results/evp2-measurement-evaluation.json; then evp_done=2; log "EVP-2 already judged — skipped"; fi
while [ "$(date +%s)" -lt "$DEADLINE" ] && [ $evp_done -eq 0 ]; do
  L="v3/results/evp2-attempt$EVP.log"
  if wait_quiet "$L"; then
    echo "EVP-2 a$EVP" > "$LOCK"; log "EVP-2 a$EVP start"
    node v3/measure/record-tiles.mjs v3/validation/EVP-2.protocol.json --attempt "$EVP" 2>&1 | tr '\r' '\n' | tail -2 >> "$L"
    rm -f "$LOCK"
    f="v3/data/measurements/r1-evp2-a$EVP.json"
    if [ -f "$f" ] && conforming "$f"; then evp_done=1; log "EVP-2 a$EVP conforming"
    elif [ -f "$f" ]; then log "EVP-2 a$EVP non-conforming: $(tail -1 "$L")"; EVP=$((EVP+1))
    else log "EVP-2 a$EVP produced no file (recorder refused?) — stopping queue"; exit 4; fi
  fi
done
if [ $evp_done -eq 1 ]; then
  node v3/validation/evaluate-evp.mjs 2 >> "$LOG" 2>&1 && node v3/tools/apply-evp2.mjs >> "$LOG" 2>&1 && node v3/tools/build-evidence.mjs > /dev/null 2>> "$LOG"
  log "EVP-2 evaluated (a$EVP)"
elif [ $evp_done -eq 2 ]; then :
else
  log "EVP-2 not judged before deadline; later steps not started (strict order)"; exit 0
fi

# 2. DEV-1
dev_done=0
if judged v3/results/dev1-evaluation.json; then dev_done=2; log "DEV-1 already judged — skipped"; fi
while [ "$(date +%s)" -lt "$DEADLINE" ] && [ $dev_done -eq 0 ]; do
  L="v3/results/dev1-attempt$DEV.log"
  if wait_quiet "$L"; then
    echo "DEV-1 a$DEV" > "$LOCK"; log "DEV-1 a$DEV start"
    node v3/measure/record-dev.mjs --attempt "$DEV" 2>&1 | tr '\r' '\n' | tail -2 >> "$L"
    rm -f "$LOCK"
    f="v3/data/measurements/r1-dev1-a$DEV.json"
    if [ -f "$f" ] && conforming "$f"; then dev_done=1; log "DEV-1 a$DEV conforming"
    elif [ -f "$f" ]; then log "DEV-1 a$DEV non-conforming: $(tail -1 "$L")"; DEV=$((DEV+1))
    else log "DEV-1 a$DEV produced no file — stopping queue"; exit 4; fi
  fi
done
if [ $dev_done -eq 1 ]; then
  node v3/validation/evaluate-dev.mjs >> "$LOG" 2>&1 && node v3/tools/apply-dev1.mjs >> "$LOG" 2>&1 && node v3/tools/build-evidence.mjs > /dev/null 2>> "$LOG"
  if node --test v3/tests/dev-engine.test.mjs > v3/results/dev1-d3-test.log 2>&1; then D3=pass; else D3=fail; fi
  node v3/tools/apply-dev1.mjs --d3 $D3 >> "$LOG" 2>&1 && node v3/tools/build-evidence.mjs > /dev/null 2>> "$LOG"
  log "DEV-1 judged (a$DEV), D3=$D3"
elif [ $dev_done -eq 2 ]; then :
else
  log "DEV-1 not judged before deadline; later steps not started"; exit 0
fi

# 3. FX-2 (registered separately; the runner itself refuses if the protocol changed or the judged file exists)
if [ -f v3/validation/FX-2.REGISTRATION.json ] && [ ! -f v3/results/fx2-browser-judged.json ]; then
  fx_done=0
  while [ "$(date +%s)" -lt "$DEADLINE" ] && [ $fx_done -eq 0 ]; do
    if wait_quiet v3/results/fx2-wait.log; then
      echo "FX-2" > "$LOCK"; log "FX-2 start"
      before=$(ls v3/results/fx2-invocation-*.json 2>/dev/null | wc -l)
      node v3/validation/run-fx2.mjs >> v3/results/fx2-wait.log 2>&1; frc=$?
      rm -f "$LOCK"
      after=$(ls v3/results/fx2-invocation-*.json 2>/dev/null | wc -l)
      [ -f v3/results/fx2-browser-judged.json ] && fx_done=1
      log "FX-2 invocation finished (exit $frc, judged file: $fx_done)"
      # Only a recorded setup-invalid invocation (exit 3 + new file) may be followed by another one.
      # Any other outcome (crash before setup, runner error, refusal) stops FX-2: F2 stays not judged.
      if [ $fx_done -eq 0 ] && { [ $frc -ne 3 ] || [ "$after" -le "$before" ]; }; then log "FX-2 runner did not reach a recorded outcome — stop, F2 not judged"; break; fi
      [ $fx_done -eq 0 ] && [ "$(ls v3/results/fx2-invocation-*.json 2>/dev/null | wc -l)" -ge 3 ] && { log "FX-2 setup failed 3 times — stop (registered limit)"; break; }
    fi
  done
else
  log "FX-2 skipped (not registered or already judged)"
fi

# 4. xplat full test suite (the kit smoke has its own background-CPU safety stop)
if [ "$(date +%s)" -lt "$DEADLINE" ] && wait_quiet v3/results/xplat-wait.log; then
  echo "xplat tests" > "$LOCK"; log "xplat tests start"
  node --test lab/v2/xplat/tests/ > v3/results/xplat-tests-phase4.log 2>&1; rc=$?
  rm -f "$LOCK"
  log "xplat tests exit=$rc ($(grep -E '^# (pass|fail)' v3/results/xplat-tests-phase4.log | tr '\n' ' '))"
fi
log "queue finished"
