# Kindle Paperwhite 3 (7th Gen) Compatibility & Field Notes

## 1. Verified Device Profile

- **Model**: Kindle Paperwhite 3 (7th Gen, PW3)
- **Firmware**: `5.16.2.1.1`
- **Kernel**: `Linux kindle 3.0.35-lab126 #8 PREEMPT armv7l GNU/Linux`
- **Userspace ABI**: ARMv7l / **ARMEL** (softfp, `ld-linux.so.3`)
- **RAM**: `512 MB` (`514,724 kB` total, `0` swap; ~`203 MB` available with buffers/cache during idle)
- **Display**: `1072 × 1448` e-ink (grayscale)
- **Audio / Bluetooth**: **None** (no built-in speaker, microphone, or Bluetooth)
- **Storage**:
  - `/var/local` (`/dev/mmcblk0p3`): **60.0 MB total** (critical constraint — never store collection/media here!)
  - `/mnt/us` (`fsp` over FAT32): **3.0 GB total** (~`2.4–2.5 GB` free)
- **Jailbreak Stack**: LanguageBreak + Hotfix + KUAL + MRPI + `renameotabin`

---

## 2. Real-World Constraints Observed on PW3

1. **`/var/local` 60 MB Exhaustion**:
   - Upstream AnkINK v0.5.1 stored `collection.anki2` and `collection.media/` in `/var/local/ankink`, immediately filling `/var/local` to `100% (0 KB free)`.
   - **Resolved** by splitting `--collection` to `/mnt/us/ankink/data/collection.anki2` while keeping credentials in `/var/local/ankink` (`/var/local` recovered to `37%`, `35.7 MB` free).
2. **FAT32 (`/mnt/us`) Semantics**:
   - **Must close AnkINK via `× (Close)` before plugging USB**: Pressing Home pauses Mesquite but leaves `ankinkd` running with open SQLite WAL handles on `/mnt/us/ankink/data/`. Mounting USB while `ankinkd` holds open handles risks filesystem/DB corruption.
   - **Invalid FAT32 filename characters**: Media filenames containing `: ? * < > | "` cannot be created on FAT32 and may cause `sync_media()` I/O errors.
3. **Stock Kindle `sqlite3 3.26.0` Collation Gap**:
   - Stock `sqlite3` on PW3 lacks Anki's custom `unicase` collation and fails `PRAGMA quick_check` with `no such collation sequence: unicase`. Database integrity checks must either run through Anki's `rslib` or on a desktop SQLite build with `unicase` registered.
4. **Old Mesquite WebKit Engine**:
   - Requires strict ES5 JavaScript (`assets/app-settings.js`).
   - Lacks modern CSS Grid / CSS custom properties natively (handled by AnkINK's ES5 CSS compatibility fallback).
5. **No Audio Hardware**:
   - Cards that require listening to audio (`[sound:...]`) cannot be reviewed meaningfully on PW3 and need a safe, non-destructive session skip in Phase 2.
6. **Night Mode**:
   - `ankinkd.log` on PW3 confirmed `epdcMode` is ineffective and falls back cleanly to framebuffer inversion (`Native Night Mode: framebuffer -> night / day`).

---

## 3. Physical PW3 Verification Matrix

| Area | Status | Notes |
| :--- | :---: | :--- |
| KUAL / AnkINK launch (`armel` runtime) | ✅ Verified | `ankinkd` listens on `127.0.0.1:9257` |
| Storage split (`/mnt/us/ankink/data` + `/var/local/ankink`) | ✅ Verified | `/var/local` at `37%`, credentials isolated (`0600`) |
| Safe migration (`migrate.sh`) | ✅ Verified | 100% per-file SHA-256 + PC `PRAGMA integrity_check=ok` |
| Offline deck list, due counts, review heatmap | ✅ Verified | Rendered cleanly on PW3 |
| Sync error UI (`⚠ Sync failed` + sticky banner) | ✅ Verified | No longer falsely shows `✓ Synced` |
| Online AnkiWeb sync | ❌ Failing (`Sync failed`) | Exact backend error to be logged & resolved in Phase 1 |
| Optional media sync | ⏳ Planned (Phase 1) | Not yet implemented |
| ALC progressive hints & audio-card skip | ⏳ Planned (Phase 2) | Not yet implemented |
