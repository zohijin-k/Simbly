#!/usr/bin/env bash
# Source this file; prefer the supported Java 21 toolchain over host defaults.
if [ -n "${SIMBLY_JAVA_HOME:-}" ]; then
  export JAVA_HOME="$SIMBLY_JAVA_HOME"
elif [ -x /usr/libexec/java_home ]; then
  export JAVA_HOME="$(/usr/libexec/java_home -v 21)"
fi
if [ -n "${JAVA_HOME:-}" ]; then export PATH="$JAVA_HOME/bin:$PATH"; fi
if ! java -version 2>&1 | head -1 | grep -q '"21[.\"]'; then
  printf '%s\n' 'Java 21 LTS is required. Set JAVA_HOME or SIMBLY_JAVA_HOME.' >&2
  return 1
fi
