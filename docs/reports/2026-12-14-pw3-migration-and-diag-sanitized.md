# PW3 Diagnostic & Storage Migration Field Report (Sanitized)

- **Date**: 2026-12-14
- **Device**: Kindle Paperwhite 3 (7th Gen, ARMv7l / ARMEL)
- **Firmware**: `5.16.2.1.1` (Kernel `3.0.35-lab126`)
- **Upstream Baseline**: AnkINK `v0.5.1` (`2d1f0f2f5d1df72bd30ab31316a9e238d32b466b`)
- **Sanitization Note**: All personal paths, usernames, device identifiers, raw collection SHA-256 hashes, and personal deck/card/revlog counts have been omitted or redacted.

## 1. Root Cause Identified by Read-Only Diagnostics

Upstream AnkINK `v0.5.1` stored both credentials (`host-key`, `state.conf`, `install-id`) and collection data (`collection.anki2`, `collection.mdb*`, `collection.media/`) in `/var/local/ankink`.

On Kindle Paperwhite 3:
- `/var/local` (`/dev/mmcblk0p3`) is only **60.0 MB** total.
- `/mnt/us` (`fsp`, user storage) has **3.0 GB** total (~2.4–2.5 GB available).
- During initial AnkiWeb sync, `collection.anki2` + partial `collection.media/` filled `/var/local` to **100% (0 KB available)**.
- Upstream frontend `assets/app-settings.js` also cleared the transient sync error warning after 2 seconds and called `updateSyncStatus()` with `pendingReviews === 0`, falsely displaying `✓ Synced` even when sync had failed.

## 2. Migration Outcome

Using `tools/kindle-migration/AnkINK_Migrate/migrate.sh` and the updated `scripts/run-kindle.sh` (`--collection "$ANKINK_ROOT/data/collection.anki2"`, `--data-dir /var/local/ankink`):

| Metric | Before Migration | After Migration |
| :--- | :--- | :--- |
| `/var/local` usage | `60.0M / 60.0M` (**100%**, `0 KB` free) | `21.0M / 60.0M` (**37%**, `35.7M` free) |
| `/mnt/us` usage | `~21%` (`~2.4G` free) | `~21%` (`~2.4G` free) |
| `/var/local/ankink` contents | Collection DB + partial media + credentials | **Only** `host-key`, `install-id`, `state.conf` (`0600`) |
| Per-file SHA-256 verification | N/A | 100% matched across all DB/WAL/SHM and media files |
| SQLite integrity check | Locked / 0 KB free | `PRAGMA integrity_check = ok` (PC-verified with `unicase` collation); `collection.mdb` `PRAGMA quick_check = ok` |

## 3. On-Device Verification After Fix

- Offline launch on PW3 succeeded:
  - Deck list, due counts, and review activity heatmap rendered cleanly.
  - Sync error banner remained visible (`Tap to dismiss`) instead of disappearing after 2 seconds.
  - Status bar accurately showed `⚠ Sync failed` instead of falsely displaying `✓ Synced`.
- **Remaining open issue**: Online AnkiWeb sync still returns `Sync failed` (under investigation in Phase 1).
