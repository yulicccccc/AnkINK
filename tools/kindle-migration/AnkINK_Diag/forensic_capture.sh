#!/bin/sh
# ALC Ink Phase 2.3 — Read-Only Forensic Extractor (tinyrot-aware)
# Searches both /var/local/log/messages* (Kindle tinyrot archive dir) and /var/log/messages*
# to recover the exact 261216:155240..155645 window without losing rotated logs.
# Strictly read-only; sanitizes document paths/book filenames and credentials.

set -eu

STAMP=$(date +%Y%m%d-%H%M%S 2>/dev/null || echo "unknown")
OUT_DIR="/mnt/us/ankink/diag_issue1"
mkdir -p "$OUT_DIR"

RAW_OUT="${OUT_DIR}/forensic_A_tinyrot_${STAMP}.txt"
FILT_OUT="${OUT_DIR}/forensic_B_tinyrot_filtered_${STAMP}.txt"
INV_OUT="${OUT_DIR}/forensic_D_log_inventory_${STAMP}.txt"

sanitize_stream() {
  sed -E \
    -e 's#/mnt/us/documents/[^[:space:]"'"'"')]+#/mnt/us/documents/[REDACTED_BOOK]#g' \
    -e 's#([A-Za-z0-9._-]+\.(azw3|azw|mobi|kfx|pdf|epub|pobi))([^A-Za-z0-9_]|$)#[REDACTED_BOOK.\2]\3#gi' \
    -e 's#(hkey|host-key|host_key|password|token)=[^[:space:]&",}]+#\1=[REDACTED]#gi' \
    -e 's#(serial|dsn|device_id|deviceId)=[^[:space:]&",}]+#\1=[REDACTED]#gi'
}

{
  echo "=== Log Directory Inventory ==="
  ls -la /var/log /var/local/log 2>&1 || true
  echo ""
  echo "=== /etc/tinyrot.conf ==="
  cat /etc/tinyrot.conf 2>&1 || true
} > "$INV_OUT"

dump_all_messages() {
  for DIR in /var/local/log /var/log; do
    [ -d "$DIR" ] || continue
    for F in "$DIR"/messages_* "$DIR"/messages.* "$DIR"/messages; do
      [ -r "$F" ] || continue
      case "$F" in
        *.gz) zcat "$F" 2>/dev/null || true ;;
        *) cat "$F" 2>/dev/null || true ;;
      esac
    done
  done
}

# Extract complete 261216:155240..155645 window (preserving multi-line Java stack traces)
dump_all_messages | awk '
  /^[0-9]{6}:[0-9]{6} / {
    ts = substr($0, 1, 13)
    if (ts >= "261216:155240" && ts <= "261216:155645") {
      keep = 1
    } else {
      keep = 0
    }
  }
  keep == 1 { print }
' | sanitize_stream > "$RAW_OUT"

grep -v -E 'ModuleManager:(33|188) CRITICAL:|NativeThreadFreezeDetection:' "$RAW_OUT" > "$FILT_OUT" || true

sync
LINES=$(wc -l < "$FILT_OUT" 2>/dev/null || echo 0)
eips 2 38 "Tinyrot forensic saved ($LINES lines)" 2>/dev/null || true
