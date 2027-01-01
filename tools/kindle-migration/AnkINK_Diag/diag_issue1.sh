#!/bin/sh
# ALC Ink Phase 2.3 — Stage-Specific Read-Only Issue #1 Lifecycle Diagnostic
# Usage:
#   sh diag_issue1.sh [stage]
#   Supported stages:
#     00-native-baseline
#     01-alc-launched
#     02-review-active
#     03-immediately-after-close
#     04-after-native-book-open
#     05-after-recovery
# Strictly read-only: never modifies data, never reads credentials, never restarts services.
# Sanitizes private book titles/paths and suppresses screen eips during active review.

STAGE="${1:-snapshot}"
STAMP=$(date +%Y%m%d-%H%M%S 2>/dev/null || echo "unknown")
OUT_DIR="/mnt/us/ankink/diag_issue1"
mkdir -p "$OUT_DIR"
OUT="${OUT_DIR}/${STAGE}_${STAMP}.txt"

sanitize_stream() {
  # Redact user document filenames (.azw3/.mobi/.kfx/.pdf/.epub) and potential secrets
  sed -E \
    -e 's#/mnt/us/documents/[^[:space:]"'"'"')]+#/mnt/us/documents/[REDACTED_BOOK]#g' \
    -e 's#([A-Za-z0-9._-]+\.(azw3|azw|mobi|kfx|pdf|epub|pobi))#[REDACTED_BOOK.\2]#gi' \
    -e 's#(hkey|host-key|host_key|password|token)=[^[:space:]&",}]+#\1=[REDACTED]#gi'
}

{
  echo "=== ALC Ink Issue #1 Lifecycle Diagnostic ==="
  echo "Stage: $STAGE"
  echo "Timestamp: $(date 2>/dev/null || echo unknown)"
  echo ""

  echo "=== 1. Verified Process Identities (ankinkd / mesquite / KPPMainApp / appmgrd / booklet) ==="
  for P in /proc/[0-9]*; do
    [ -r "$P/cmdline" ] || continue
    PID=${P##*/}
    COMM=$(cat "$P/comm" 2>/dev/null || echo "?")
    STAT=$(awk '{print $3}' "$P/stat" 2>/dev/null || echo "?")
    RSS_KB=$(awk '/^VmRSS:/ {print $2}' "$P/status" 2>/dev/null || echo "0")
    CMD=$(tr '\000' ' ' < "$P/cmdline" 2>/dev/null || true)
    case "$CMD" in
      *ankinkd*|*mesquite*|*KPPMainApp*|*appmgrd*|*cvm*|*reader*)
        echo "  PID=$PID COMM=$COMM STATE=$STAT RSS_KB=$RSS_KB CMD=$CMD"
        ;;
    esac
  done
  echo ""

  echo "=== 2. Open File Descriptors on /mnt/us/ankink* and /var/local/ankink* ==="
  for P in /proc/[0-9]*; do
    [ -d "$P/fd" ] || continue
    PID=${P##*/}
    COMM=$(cat "$P/comm" 2>/dev/null || echo "?")
    for FD in "$P"/fd/*; do
      [ -L "$FD" ] || continue
      TARGET=$(readlink "$FD" 2>/dev/null || true)
      case "$TARGET" in
        /mnt/us/ankink*|/var/local/ankink*|/var/local/mesquite/ankink*)
          echo "  PID=$PID ($COMM) FD=${FD##*/} -> $TARGET"
          ;;
      esac
    done
  done
  echo ""

  echo "=== 3. Application Manager, Orientation & Display State (LIPC) ==="
  echo "  activeApp: $(lipc-get-prop com.lab126.appmgrd activeApp 2>&1 || true)"
  echo "  orientationLock: $(lipc-get-prop com.lab126.winmgr orientationLock 2>&1 || true)"
  echo "  epdcMode: $(lipc-get-prop com.lab126.winmgr epdcMode 2>&1 || true)"
  echo ""

  echo "=== 4. Storage & Memory Measurements ==="
  df -h /var/local /mnt/us 2>&1 || true
  free -m 2>&1 || true
  grep -E '^(MemTotal|MemFree|Buffers|Cached|SwapTotal|SwapFree|Committed_AS):' /proc/meminfo 2>/dev/null || true
  echo ""

  echo "=== 5. Kernel OOM / ENOSPC / Reader Evidence (dmesg tail) ==="
  if command -v dmesg >/dev/null 2>&1; then
    dmesg 2>/dev/null | grep -iE 'oom|out of memory|enospc|no space|killed process|fb0|epdc' | tail -n 30 || true
  fi
  echo ""

  echo "=== 6. Recent Native Reader / AppMgr / WinMgr / CVM Logs (last 250 noise-filtered lines) ==="
  if [ -r /var/log/messages ]; then
    grep -v -E 'ModuleManager:(33|188) CRITICAL:|NativeThreadFreezeDetection:' /var/log/messages 2>/dev/null | \
      grep -iE 'KPPMainApp|booklet|reader|mesquite|ankink|appmgrd|winmgr|cvm|pillow|lipc|error|fail|exception|oom' 2>/dev/null | \
      tail -n 250 || true
  fi
  echo ""
  echo "=== End of Issue #1 Diagnostic ($STAGE) ==="
} 2>&1 | sanitize_stream > "$OUT"

sync
if [ "$STAGE" != "02-review-active" ] && [ "${NO_EIPS:-0}" != "1" ]; then
  eips 2 38 "Diag [$STAGE] saved" 2>/dev/null || true
fi
