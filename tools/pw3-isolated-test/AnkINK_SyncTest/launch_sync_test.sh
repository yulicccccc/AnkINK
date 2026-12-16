#!/bin/sh
# ALC Ink Phase 2.3 — Dedicated Synthetic Sync Test Launcher (3rd Isolated Env)
# Completely isolated from BOTH:
#   1. Production: /var/local/ankink & /mnt/us/ankink/data
#   2. Real-card rendering test: /var/local/ankink-test & /mnt/us/ankink-test/data
# Uses ONLY:
#   ANKINK_DATA_DIR=/var/local/ankink-sync-test
#   ANKINK_COLLECTION_DIR=/mnt/us/ankink-sync-test/data
#   ANKINK_LOG=/mnt/us/ankink-sync-test/ankinkd-sync-test.log

set -eu

export ANKINK_DATA_DIR="/var/local/ankink-sync-test"
export ANKINK_COLLECTION_DIR="/mnt/us/ankink-sync-test/data"
export ANKINK_LOG="/mnt/us/ankink-sync-test/ankinkd-sync-test.log"

mkdir -p "$ANKINK_DATA_DIR" "$ANKINK_COLLECTION_DIR"
chmod 700 "$ANKINK_DATA_DIR"

exec /bin/sh /mnt/us/ankink/ankink.sh
