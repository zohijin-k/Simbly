#!/usr/bin/env bash
set -euo pipefail
# Exact official distribution and SHA-512; no unpinned setup action.
task_dir="${RUNNER_TEMP:-/tmp}/simbly-maven"
mkdir -p "$task_dir"
curl --fail --silent --show-error --location https://repo.maven.apache.org/maven2/org/apache/maven/apache-maven/3.10.0/apache-maven-3.10.0-bin.tar.gz -o "$task_dir/maven.tar.gz"
python3 - "$task_dir/maven.tar.gz" <<'PY'
import hashlib,pathlib,sys
assert hashlib.sha512(pathlib.Path(sys.argv[1]).read_bytes()).hexdigest()==pathlib.Path('deploy/maven-3.10.0.sha512').read_text().strip(), 'Maven checksum mismatch'
PY
tar -xzf "$task_dir/maven.tar.gz" -C "$task_dir"
if [ -n "${GITHUB_PATH:-}" ]; then printf '%s\n' "$task_dir/apache-maven-3.10.0/bin" >> "$GITHUB_PATH"; fi
