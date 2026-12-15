#!/bin/sh
# ALC Ink / AnkINK Safe Storage Migration & /var/local Recovery Script
# - Lockfile prevents accidental double-tap concurrency
# - Confirms ankinkd is fully stopped and holds NO open file handles to /var/local/ankink
# - Copies ONLY whitelisted collection DB, WAL/SHM/journal auxiliary files, and collection.media
#   (NEVER reads, copies, or deletes host-key, state.conf, install-id, or any system files)
# - Verifies EVERY copied file via per-file SHA-256 before any deletion
# - Runs SQLite integrity check on migrated DB BEFORE any deletion (supports optional
#   PC-verified checksum via VERIFIED_PC_SHA or /mnt/us/ankink/verified_collection.sha256
#   when Kindle's stock sqlite3 lacks Anki's custom 'unicase' collation)
# - Deletes ONLY the exact verified files (never uses rm -rf)
# - Does NOT start AnkINK or trigger any AnkiWeb sync

set -u

SRC_DIR="/var/local/ankink"
DST_DIR="/mnt/us/ankink/data"
REPORT="/mnt/us/ankink/migrate_report.txt"
PID_FILE="/var/tmp/ankinkd.pid"
LOCK_DIR="/var/tmp/ankink_migrate.lock"
VERIFIED_LIST="/var/tmp/ankink_verified_files.list"
PC_SHA_FILE="/mnt/us/ankink/verified_collection.sha256"

show_msg() {
  eips 0 38 "                                                  " 2>/dev/null || true
  eips 2 38 "$1" 2>/dev/null || true
}

# Prevent accidental double-tap concurrent execution
if ! mkdir "$LOCK_DIR" 2>/dev/null; then
  show_msg "Migration already running, please wait..."
  exit 0
fi
trap 'rmdir "$LOCK_DIR" 2>/dev/null || true' EXIT

calc_sha256() {
  if command -v sha256sum >/dev/null 2>&1; then
    sha256sum "$1" 2>/dev/null | awk '{print $1}'
  elif command -v openssl >/dev/null 2>&1; then
    openssl dgst -sha256 "$1" 2>/dev/null | awk '{print $NF}'
  else
    echo "NO_SHA256_TOOL"
  fi
}

{
  echo "=== AnkINK Safe Migration & /var/local Recovery Report ==="
  echo "Timestamp: $(date 2>/dev/null || echo unknown)"
  echo ""

  echo "=== BEFORE: /var/local & /mnt/us Disk Usage ==="
  df -h /var/local /mnt/us 2>&1 || true
  echo ""

  show_msg "Step 1/5: Stopping ankinkd..."
  echo "=== Step 1: Stop ankinkd & Verify Zero Open Handles ==="
  if [ -f "$PID_FILE" ]; then
    read -r DPID < "$PID_FILE" || DPID=""
    if [ -n "$DPID" ] && kill -0 "$DPID" 2>/dev/null; then
      echo "Sending SIGTERM to PID $DPID from pidfile..."
      kill "$DPID" 2>/dev/null || true
    fi
  fi
  for P in /proc/[0-9]*; do
    [ -r "$P/cmdline" ] || continue
    PID=${P##*/}
    CMD=$(tr '\000' ' ' < "$P/cmdline" 2>/dev/null || true)
    case "$CMD" in
      *"/ankinkd "*)
        echo "Sending SIGTERM to ankinkd PID $PID..."
        kill "$PID" 2>/dev/null || true
        ;;
    esac
  done

  WAIT_N=0
  FOUND_ALIVE=0
  while [ "$WAIT_N" -lt 5 ]; do
    FOUND_ALIVE=0
    for P in /proc/[0-9]*; do
      [ -r "$P/cmdline" ] || continue
      CMD=$(tr '\000' ' ' < "$P/cmdline" 2>/dev/null || true)
      case "$CMD" in
        *"/ankinkd "*) FOUND_ALIVE=1 ;;
      esac
    done
    if [ "$FOUND_ALIVE" = 0 ]; then
      break
    fi
    sleep 1
    WAIT_N=$((WAIT_N + 1))
  done

  if [ "$FOUND_ALIVE" = 1 ]; then
    for P in /proc/[0-9]*; do
      [ -r "$P/cmdline" ] || continue
      PID=${P##*/}
      CMD=$(tr '\000' ' ' < "$P/cmdline" 2>/dev/null || true)
      case "$CMD" in
        *"/ankinkd "*)
          echo "PID $PID still alive after 5s, sending SIGKILL..."
          kill -9 "$PID" 2>/dev/null || true
          ;;
      esac
    done
    sleep 2
  fi
  rm -f "$PID_FILE"

  STOP_OK=1
  for P in /proc/[0-9]*; do
    [ -r "$P/cmdline" ] || continue
    PID=${P##*/}
    CMD=$(tr '\000' ' ' < "$P/cmdline" 2>/dev/null || true)
    case "$CMD" in
      *"/ankinkd "*)
        echo "ERROR: ankinkd PID $PID is STILL running!"
        STOP_OK=0
        ;;
    esac
    for FD in "$P"/fd/*; do
      [ -L "$FD" ] || continue
      TARGET=$(readlink "$FD" 2>/dev/null || true)
      case "$TARGET" in
        "$SRC_DIR/collection"*)
          echo "ERROR: PID $PID still holds open handle to $TARGET!"
          STOP_OK=0
          ;;
      esac
    done
  done
  echo "Process & handle check: STOP_OK=$STOP_OK"
  echo ""

  if [ "$STOP_OK" != 1 ]; then
    echo "ABORTED: Database is still in use. No files were copied or deleted."
    show_msg "ABORTED: ankinkd still holds DB!"
    exit 1
  fi

  show_msg "Step 2/5: Copying DB & media..."
  echo "=== Step 2: Check SHA-256 Tool Availability ==="
  if ! command -v sha256sum >/dev/null 2>&1; then
    echo "ABORTED: sha256sum not available for per-file SHA-256 verification."
    show_msg "ABORTED: sha256sum missing!"
    exit 1
  fi
  echo "sha256sum available."
  echo ""

  echo "=== Step 3: Whitelist Copy & Per-File SHA-256 Verification ==="
  mkdir -p "$DST_DIR"
  : > "$VERIFIED_LIST"
  COPY_OK=1
  VERIFY_OK=1
  VERIFIED_COUNT=0

  # 3a. Copy & per-file SHA-256 verify all collection.anki2* and collection.mdb*
  for SRC_FILE in "$SRC_DIR"/collection.anki2* "$SRC_DIR"/collection.mdb*; do
    [ -f "$SRC_FILE" ] || continue
    BASE_NAME=$(basename "$SRC_FILE")
    DST_FILE="$DST_DIR/$BASE_NAME"
    echo "Copying DB/aux file: $BASE_NAME"
    if ! cp "$SRC_FILE" "$DST_FILE"; then
      echo "ERROR: Failed to copy $SRC_FILE"
      COPY_OK=0
      continue
    fi
    SRC_SHA=$(calc_sha256 "$SRC_FILE")
    DST_SHA=$(calc_sha256 "$DST_FILE")
    SRC_SZ=$(wc -c < "$SRC_FILE" | tr -d ' ')
    DST_SZ=$(wc -c < "$DST_FILE" | tr -d ' ')
    if [ -z "$SRC_SHA" ] || [ "$SRC_SHA" != "$DST_SHA" ] || [ "$SRC_SZ" != "$DST_SZ" ]; then
      echo "ERROR: SHA-256 or size mismatch for $BASE_NAME (src=$SRC_SHA/$SRC_SZ dst=$DST_SHA/$DST_SZ)"
      VERIFY_OK=0
    else
      echo "  [OK] $BASE_NAME | size=$DST_SZ | sha256=$DST_SHA"
      echo "$SRC_FILE" >> "$VERIFIED_LIST"
      VERIFIED_COUNT=$((VERIFIED_COUNT + 1))
    fi
  done

  # 3b. Copy & batch per-file SHA-256 verify all collection.media files
  show_msg "Step 3/5: Verifying media SHA256..."
  MEDIA_TOTAL=0
  if [ -d "$SRC_DIR/collection.media" ]; then
    mkdir -p "$DST_DIR/collection.media"
    if ! cp -R "$SRC_DIR/collection.media/." "$DST_DIR/collection.media/"; then
      echo "ERROR: Failed to copy collection.media/"
      COPY_OK=0
    fi
    sync
    MEDIA_SHA_FILE="/var/tmp/ankink_media_src.sha256"
    (cd "$SRC_DIR/collection.media" && find . -type f -exec sha256sum {} +) > "$MEDIA_SHA_FILE" 2>/dev/null
    MEDIA_TOTAL=$(wc -l < "$MEDIA_SHA_FILE" | tr -d ' ')
    DST_TOTAL=$(find "$DST_DIR/collection.media" -type f 2>/dev/null | wc -l | tr -d ' ')
    echo "collection.media file count: src=$MEDIA_TOTAL dst=$DST_TOTAL"
    if [ "$MEDIA_TOTAL" != "$DST_TOTAL" ]; then
      echo "ERROR: Media file count mismatch!"
      VERIFY_OK=0
    fi
    if (cd "$DST_DIR/collection.media" && sha256sum -c "$MEDIA_SHA_FILE" >/var/tmp/ankink_media_check.out 2>&1); then
      echo "Media per-file SHA-256 check: ALL $MEDIA_TOTAL / $MEDIA_TOTAL OK!"
      while IFS= read -r LINE; do
        RF=$(echo "$LINE" | sed 's/^[0-9a-fA-F]*  \.\///')
        echo "$SRC_DIR/collection.media/$RF" >> "$VERIFIED_LIST"
        VERIFIED_COUNT=$((VERIFIED_COUNT + 1))
      done < "$MEDIA_SHA_FILE"
    else
      echo "ERROR: Media per-file SHA-256 verification FAILED!"
      grep -v ': OK$' /var/tmp/ankink_media_check.out | head -n 20 || true
      VERIFY_OK=0
    fi
    rm -f "$MEDIA_SHA_FILE" /var/tmp/ankink_media_check.out
  fi
  sync
  echo "Total files passed per-file SHA-256: $VERIFIED_COUNT (COPY_OK=$COPY_OK VERIFY_OK=$VERIFY_OK)"
  echo ""

  show_msg "Step 4/5: Checking SQLite DB..."
  echo "=== Step 4: Migrated Database Integrity Check (BEFORE any deletion) ==="
  DB_OK=1
  EXPECTED_PC_SHA="${VERIFIED_PC_SHA:-}"
  if [ -z "$EXPECTED_PC_SHA" ] && [ -f "$PC_SHA_FILE" ]; then
    EXPECTED_PC_SHA=$(awk '{print $1}' "$PC_SHA_FILE" | head -n 1 | tr -d '\r\n ')
  fi
  if [ -f "$DST_DIR/collection.anki2" ]; then
    DST_DB_SHA=$(calc_sha256 "$DST_DIR/collection.anki2")
    echo "collection.anki2 SHA-256: $DST_DB_SHA"
    if [ -n "$EXPECTED_PC_SHA" ]; then
      if [ "$DST_DB_SHA" = "$EXPECTED_PC_SHA" ]; then
        echo "collection.anki2 matches PC-verified integrity checksum."
      else
        echo "ERROR: Migrated collection.anki2 SHA-256 does not match expected checksum!"
        DB_OK=0
      fi
    elif command -v sqlite3 >/dev/null 2>&1; then
      QC_DB=$(sqlite3 "$DST_DIR/collection.anki2" "PRAGMA quick_check;" 2>&1 || true)
      echo "collection.anki2 PRAGMA quick_check: $QC_DB"
      if [ "$QC_DB" != "ok" ]; then
        echo "NOTE: Stock Kindle sqlite3 may lack Anki's 'unicase' collation."
        echo "If integrity_check passes on PC, write the collection.anki2 SHA-256 to $PC_SHA_FILE and re-run."
        DB_OK=0
      fi
    else
      echo "ERROR: sqlite3 not found and no $PC_SHA_FILE provided."
      DB_OK=0
    fi
    if command -v sqlite3 >/dev/null 2>&1; then
      if [ -f "$DST_DIR/collection.mdb" ]; then
        QC_MDB=$(sqlite3 "$DST_DIR/collection.mdb" "PRAGMA quick_check;" 2>&1 || true)
        echo "collection.mdb PRAGMA quick_check: $QC_MDB"
        if [ "$QC_MDB" != "ok" ]; then
          echo "ERROR: Migrated collection.mdb failed integrity check!"
          DB_OK=0
        fi
      fi
    fi
  else
    echo "ERROR: Migrated collection.anki2 missing at $DST_DIR/collection.anki2"
    DB_OK=0
  fi
  echo "Database integrity status: DB_OK=$DB_OK"
  echo ""

  show_msg "Step 5/5: Freeing /var/local..."
  echo "=== Step 5: Delete ONLY Verified Files in /var/local/ankink ==="
  if [ "$COPY_OK" = 1 ] && [ "$VERIFY_OK" = 1 ] && [ "$DB_OK" = 1 ] && [ "$VERIFIED_COUNT" -gt 0 ]; then
    DELETED_COUNT=0
    while IFS= read -r DEL_FILE; do
      case "$DEL_FILE" in
        "$SRC_DIR/collection."*)
          if [ -f "$DEL_FILE" ]; then
            rm -f "$DEL_FILE"
            DELETED_COUNT=$((DELETED_COUNT + 1))
          fi
          ;;
        *)
          echo "SKIPPED non-whitelisted path: $DEL_FILE"
          ;;
      esac
    done < "$VERIFIED_LIST"
    if [ -d "$SRC_DIR/collection.media" ]; then
      rmdir "$SRC_DIR/collection.media" 2>/dev/null || echo "NOTE: collection.media not empty, kept intact."
    fi
    sync
    echo "CLEANUP COMPLETED: Deleted $DELETED_COUNT verified files; credentials preserved."
    show_msg "DONE! /var/local freed. Safe to plug USB."
  else
    echo "ABORTED CLEANUP: Safety gate failed (COPY_OK=$COPY_OK VERIFY_OK=$VERIFY_OK DB_OK=$DB_OK). Original files in $SRC_DIR were NOT deleted."
    show_msg "ABORTED! Check migrate_report.txt"
  fi
  rm -f "$VERIFIED_LIST"
  echo ""

  echo "=== AFTER: /var/local & /mnt/us Disk Usage ==="
  df -h /var/local /mnt/us 2>&1 || true
  echo "--- /var/local (KB) ---"
  df -k /var/local 2>&1 || true
  echo ""

  echo "=== AFTER: /var/local/ankink Remaining Entries (Metadata Only) ==="
  ls -la "$SRC_DIR" 2>&1 || true
  echo ""
  echo "=== End of Migration Report ==="
} > "$REPORT" 2>&1

sync
