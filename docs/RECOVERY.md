# Installation, Uninstallation & Safe Recovery Guide (PW3)

## 1. Pre-Flight Safety Rules

- **Always tap `× (Close)` inside AnkINK/ALC Ink before plugging in USB.** Pressing the Kindle Home button only pauses Mesquite; `ankinkd` keeps running with SQLite WAL handles open on `/mnt/us/ankink/data/`.
- **Always safely eject** the Kindle USB drive from your computer before unplugging.
- **Never delete `/var/local/ankink/host-key`** unless you intentionally want to sign out.

---

## 2. Installing / Updating on Kindle PW3 (USB)

1. Close ALC Ink/AnkINK via `× (Close)` and connect Kindle via USB.
2. Back up the current `/mnt/us/ankink/ankink.sh` and `/mnt/us/ankink/share/ankink/app-settings.js` to your computer before replacing any files.
3. Extract the release package contents to the root of the Kindle USB drive:
   - `ankink/` -> `/mnt/us/ankink/`
   - `extensions/AnkINK/` -> `/mnt/us/extensions/AnkINK/`
   - `documents/AnkINK.sh` -> `/mnt/us/documents/AnkINK.sh`
4. Verify `/mnt/us/ankink/ankink.sh` uses Unix LF line endings and sets:
   - `ANKINK_DATA_DIR=/var/local/ankink`
   - `ANKINK_COLLECTION_DIR="$ANKINK_ROOT/data"`
   - `--collection "$ANKINK_COLLECTION_DIR/collection.anki2"`
5. Safely eject USB and launch via KUAL.

---

## 3. Safe Rollback Procedure

> **CRITICAL WARNING**: If you roll back `ankink.sh` to upstream AnkINK `v0.5.1` (which passes `--collection /var/local/ankink/collection.anki2`), **DO NOT launch AnkINK** if your collection + media exceeds ~30 MB! Doing so will re-download data into the 60 MB `/var/local` partition and fill it to 100% again.

To safely roll back only the frontend (`app-settings.js`) while keeping storage separation intact:
1. Close ALC Ink via `× (Close)` and connect USB.
2. Replace ONLY `/mnt/us/ankink/share/ankink/app-settings.js` with your saved backup.
3. Keep the patched `/mnt/us/ankink/ankink.sh` pointing `--collection` at `/mnt/us/ankink/data/collection.anki2`.
4. Safely eject and relaunch.

---

## 4. Full Uninstallation

1. Close ALC Ink via `× (Close)` (or reboot Kindle if stuck) so `ankinkd` is stopped.
2. Connect USB and remove:
   - `/mnt/us/ankink/` *(note: this also removes `/mnt/us/ankink/data/` local copy — ensure your desktop Anki backup is intact first)*
   - `/mnt/us/extensions/AnkINK/`
   - `/mnt/us/documents/AnkINK.sh`
   - Optional temporary tools if installed: `/mnt/us/extensions/AnkINK_Diag/`, `/mnt/us/extensions/AnkINK_Migrate/`
3. Uninstallation does **not** touch KUAL, MRPI, KOReader, WeRead, or OTA block (`renameotabin`).

---

## 5. Emergency Recovery If `/var/local` Reaches 100%

1. Do **not** factory-reset or re-flash the Kindle.
2. Install `tools/kindle-migration/AnkINK_Diag/` and run it via KUAL to confirm `/var/local` usage in `/mnt/us/ankink/diag.txt`.
3. Install `tools/kindle-migration/AnkINK_Migrate/` and run **Migrate Data & Free /var/local** via KUAL (see `tools/kindle-migration/README.md`).
4. Verify `/mnt/us/ankink/migrate_report.txt` confirms `STOP_OK=1`, `VERIFY_OK=1`, `DB_OK=1`, and `/var/local` free space restored before relaunching.
