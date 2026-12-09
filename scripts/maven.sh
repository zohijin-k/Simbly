#!/usr/bin/env bash
set -euo pipefail
source "$(dirname "${BASH_SOURCE[0]}")/java-env.sh"
if command -v mvn >/dev/null 2>&1; then exec mvn "$@"; fi
for candidate in "$HOME"/.m2/wrapper/dists/apache-maven-3.10.0/*/bin/mvn; do
  if [ -x "$candidate" ]; then exec "$candidate" "$@"; fi
done
printf '%s\n' 'Maven 3.10.0 is required. Install Maven and add mvn to PATH.' >&2
exit 1
