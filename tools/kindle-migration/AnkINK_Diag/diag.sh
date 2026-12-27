#!/bin/sh
# ALC Ink / AnkINK Read-Only Diagnostic Script
# Strictly read-only: never reads credentials/host-key, never triggers sync, never modifies data.

OUT="/mnt/us/ankink/diag.txt"
DATA_DIR="/var/local/ankink"
COLLECTION_DIR="/mnt/us/ankink/data"

{
  echo "=== AnkINK Read-Only Diagnostic Report ==="
  echo "Timestamp: $(date 2>/dev/null || echo unknown)"
  echo "Uname: $(uname -a 2>/dev/null || echo unknown)"
  echo ""

  echo "=== 1. /var/local Disk Usage ==="
  df -h /var/local 2>&1 || true
  echo "--- (KB) ---"
  df -k /var/local 2>&1 || true
  echo ""

  echo "=== 2. /mnt/us Disk Usage ==="
  df -h /mnt/us 2>&1 || true
  echo "--- (KB) ---"
  df -k /mnt/us 2>&1 || true
  echo ""

  echo "=== 3. /var/local/ankink Usage & Metadata (No file contents read) ==="
  if [ -d "$DATA_DIR" ]; then
    du -sh "$DATA_DIR" 2>&1 || true
    ls -la "$DATA_DIR" 2>&1 || true
  else
    echo "$DATA_DIR does not exist."
  fi
  echo ""

  echo "=== 4. /mnt/us/ankink/data Usage & Metadata ==="
  if [ -d "$COLLECTION_DIR" ]; then
    du -sh "$COLLECTION_DIR" 2>&1 || true
    ls -la "$COLLECTION_DIR" 2>&1 || true
  else
    echo "$COLLECTION_DIR does not exist."
  fi
  echo ""

  echo "=== 5. Memory Status ==="
  free -m 2>&1 || true
  echo "--- /proc/meminfo (key lines) ---"
  grep -E '^(MemTotal|MemFree|MemAvailable|Buffers|Cached|SwapTotal|SwapFree):' /proc/meminfo 2>&1 || true
  echo ""

  echo "=== 6. ENOSPC / OOM / Sync Error Log Evidence ==="
  echo "--- ankinkd.log ---"
  if [ -f /mnt/us/ankink/ankinkd.log ]; then
    cat /mnt/us/ankink/ankinkd.log 2>&1 || true
  else
    echo "ankinkd.log not found"
  fi
  echo "--- ankinkd.prev.log ---"
  if [ -f /mnt/us/ankink/ankinkd.prev.log ]; then
    tail -n 200 /mnt/us/ankink/ankinkd.prev.log 2>&1 || true
  else
    echo "ankinkd.prev.log not found"
  fi
  echo "--- dmesg (filtered: oom/enospc/no space/ankink) ---"
  dmesg 2>/dev/null | grep -iE 'oom|out of memory|killed process|enospc|no space|ankink' | tail -n 50 || echo "(no matching dmesg lines)"
  echo "--- /var/log/messages (filtered: oom/enospc/no space/ankink) ---"
  if [ -r /var/log/messages ]; then
    grep -iE 'oom|out of memory|killed process|enospc|no space|ankink' /var/log/messages 2>/dev/null | tail -n 50 || echo "(no matching lines)"
  else
    echo "/var/log/messages not readable"
  fi
  echo ""
  echo "=== End of Report ==="
} > "$OUT" 2>&1

sync
eips 2 38 "AnkINK Diag Done -> /mnt/us/ankink/diag.txt" 2>/dev/null || true
