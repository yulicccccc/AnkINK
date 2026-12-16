#!/bin/sh
# ALC Ink Phase 2.3 — Read-Only Issue #1 Lifecycle Diagnostic Snapshot
# Captures ankinkd/mesquite/appmgrd processes, open FDs, lipc orientation,
# memory pressure, and recent native reader / KPPMainApp logs into /mnt/us/ankink/diag_issue1.txt.
# Strictly read-only: never modifies data, never reads credentials, never restarts services.

OUT="/mnt/us/ankink/diag_issue1.txt"

{
  echo "=== ALC Ink Issue #1 Lifecycle Diagnostic ==="
  echo "Timestamp: $(date 2>/dev/null || echo unknown)"
  echo ""

  echo "=== 1. ankinkd & mesquite Processes ==="
  for P in /proc/[0-9]*; do
    [ -r "$P/cmdline" ] || continue
    PID=${P##*/}
    CMD=$(tr '\000' ' ' < "$P/cmdline" 2>/dev/null || true)
    case "$CMD" in
      *ankinkd*|*mesquite*|*KPPMainApp*|*appmgrd*)
        echo "  PID=$PID CMD=$CMD"
        ;;
    esac
  done
  echo ""

  echo "=== 2. Open Handles on /mnt/us/ankink* ==="
  for P in /proc/[0-9]*; do
    [ -d "$P/fd" ] || continue
    PID=${P##*/}
    for FD in "$P"/fd/*; do
      [ -L "$FD" ] || continue
      TARGET=$(readlink "$FD" 2>/dev/null || true)
      case "$TARGET" in
        /mnt/us/ankink*)
          echo "  PID=$PID FD=$FD -> $TARGET"
          ;;
      esac
    done
  done
  echo ""

  echo "=== 3. LIPC Orientation & Display State ==="
  lipc-get-prop com.lab126.winmgr orientationLock 2>&1 || true
  lipc-get-prop com.lab126.appmgrd activeApp 2>&1 || true
  echo ""

  echo "=== 4. Disk & Memory ==="
  df -h /var/local /mnt/us 2>&1 || true
  free -m 2>&1 || true
  echo ""

  echo "=== 5. Recent Native Reader / KPPMainApp / Mesquite Logs (last 80 lines) ==="
  if [ -r /var/log/messages ]; then
    grep -iE 'KPPMainApp|booklet|reader|mesquite|ankink|appmgrd|error|fail|oom' /var/log/messages 2>/dev/null | tail -n 80 || true
  fi
  echo ""
  echo "=== End of Issue #1 Diagnostic ==="
} > "$OUT" 2>&1

sync
eips 2 38 "Issue #1 Diag -> /mnt/us/ankink/diag_issue1.txt" 2>/dev/null || true
