#!/bin/sh
# ALC Ink Phase 1.2B Isolated PW3 Test Launcher
# - Reuses /mnt/us/ankink/armel runtime (no 21MB binary duplication)
# - Completely isolates data & state from production:
#     ANKINK_DATA_DIR=/var/local/ankink-test       (NO production host-key)
#     ANKINK_COLLECTION_DIR=/mnt/us/ankink-test/data (synthetic collection ONLY)
#     ANKINK_LOG=/mnt/us/ankink-test/ankinkd-test.log
# - Never touches /var/local/ankink or /mnt/us/ankink/data

set -eu

export ANKINK_DATA_DIR="/var/local/ankink-test"
export ANKINK_COLLECTION_DIR="/mnt/us/ankink-test/data"
export ANKINK_LOG="/mnt/us/ankink-test/ankinkd-test.log"

mkdir -p "$ANKINK_DATA_DIR" "$ANKINK_COLLECTION_DIR"
chmod 700 "$ANKINK_DATA_DIR"

exec /bin/sh /mnt/us/ankink/ankink.sh
