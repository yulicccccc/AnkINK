#!/bin/sh
# ALC Ink Phase 2.3 — Automated Issue #1 Lifecycle Trace Launcher (Offline Only)
# Captures 00-native-baseline, 01-alc-launched, 02-review-active,
# 03-immediately-after-close, and 04-after-native-book-open automatically
# with NO_EIPS=1 so the user does NOT need to reopen KUAL after Close.

set -eu

DIAG="/mnt/us/extensions/AnkINK_Diag/diag_issue1.sh"
export ANKINK_DATA_DIR="/var/local/ankink-test"
export ANKINK_COLLECTION_DIR="/mnt/us/ankink-test/data"
export ANKINK_LOG="/mnt/us/ankink-test/ankinkd-test.log"

mkdir -p "$ANKINK_DATA_DIR" "$ANKINK_COLLECTION_DIR"
chmod 700 "$ANKINK_DATA_DIR"

if [ -f "$DIAG" ]; then
  NO_EIPS=1 /bin/sh "$DIAG" 00-native-baseline || true
fi

/bin/sh /mnt/us/ankink/ankink.sh

if [ -f "$DIAG" ]; then
  setsid /bin/sh -c '
    DIAG="/mnt/us/extensions/AnkINK_Diag/diag_issue1.sh"
    sleep 4
    NO_EIPS=1 /bin/sh "$DIAG" 01-alc-launched || true
    sleep 16
    if [ -f /var/tmp/ankinkd.pid ] && kill -0 "$(cat /var/tmp/ankinkd.pid 2>/dev/null)" 2>/dev/null; then
      NO_EIPS=1 /bin/sh "$DIAG" 02-review-active || true
    fi
    # Wait up to 30 minutes for user to tap Close (ankinkd exit)
    ELAPSED=0
    while [ "$ELAPSED" -lt 1800 ]; do
      ALIVE=0
      if [ -f /var/tmp/ankinkd.pid ]; then
        PID=$(cat /var/tmp/ankinkd.pid 2>/dev/null || true)
        if [ -n "$PID" ] && kill -0 "$PID" 2>/dev/null; then
          ALIVE=1
        fi
      fi
      if [ "$ALIVE" = 0 ]; then
        sleep 2
        NO_EIPS=1 /bin/sh "$DIAG" 03-immediately-after-close || true
        sleep 25
        NO_EIPS=1 /bin/sh "$DIAG" 04-after-native-book-open || true
        exit 0
      fi
      sleep 1
      ELAPSED=$((ELAPSED + 1))
    done
  ' </dev/null >/dev/null 2>&1 &
fi
