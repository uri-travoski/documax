#!/bin/sh
# postgres-style "chown then drop": bind mounts are never chowned by Docker,
# so the container starts as root, fixes the document store's owner ONCE
# (skipped when already correct — no slow recursive chown every boot), then
# drops to the unprivileged user. Do NOT add USER to the Dockerfile
# (docs/gotchas.md).
set -e
DIR="${STORAGE_LOCAL_PATH:-/data/documents}"
if [ "$(id -u)" = "0" ]; then
  mkdir -p "$DIR"
  if [ "$(stat -c %u "$DIR")" != "1001" ]; then
    chown -R 1001:1001 "$DIR"
  fi
  exec su-exec 1001:1001 "$@"
fi
exec "$@"
