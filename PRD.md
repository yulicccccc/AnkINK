# PRD — ALC Ink

## 1. Product Vision

ALC Ink is a focused, reliable e-ink Anki reviewing client forked from AnkINK (`v0.5.1`), optimized first for **Kindle Paperwhite 3 (7th Gen, ARMEL)** and **Anki Learning Compiler (ALC)** cards.

- **Non-goals**: Reimplementing Anki's scheduler, building a full note editor on Kindle, enabling untrusted card JavaScript, or exposing `full upload`.

## 2. Target Hardware

- Kindle Paperwhite 3 (7th Gen), Firmware `5.16.2.1.1`, ARMv7l / ARMEL
- 512 MB RAM (0 swap), 1072×1448 e-ink display
- `/var/local` = 60 MB (system partition), `/mnt/us` = ~3.0 GB (FAT32 via `fsp`)
- No speaker, no microphone, no Bluetooth
- Jailbreak + KUAL + MRPI ready

## 3. Finalized & Locked Features

> **LOCKED**: Do not modify, remove, or regress any feature below without explicit user approval.

1. **Storage / Credential Split (`scripts/run-kindle.sh`)**
   - `ANKINK_DATA_DIR=/var/local/ankink` (`0700`) retains `host-key`, `state.conf`, `install-id`.
   - `ANKINK_COLLECTION_DIR="$ANKINK_ROOT/data"` (`/mnt/us/ankink/data`) stores `collection.anki2`, `collection.mdb*`, and `collection.media/`.
2. **Accurate Sync Failure Reporting & Offline Deck Loading (`assets/app-settings.js`)**
   - `syncError` tracks sync/download failure state; `updateSyncStatus()` displays `⚠ Sync failed` instead of false `✓ Synced`.
   - `warning(message, sticky)` keeps sync errors visible until tapped (`(Tap to dismiss)`).
   - Startup sync failure falls back to `loadDecks(true)` so local decks remain usable while preserving the sticky error banner.
3. **Hardened Safe Migration & Read-Only Diagnostic Tooling (`tools/kindle-migration/`)**
   - Zero-open-handle check, per-file SHA-256 verification, SQLite integrity gate before deletion, no `rm -rf`, and strict credential isolation.
4. **Upstream AnkINK Core Safety & Compatibility**
   - ES5-only Mesquite frontend (`assets/app-settings.js`), native KaTeX rendering in Rust backend, no `full upload` exposed, AGPL-3.0 + third-party notices preserved.
5. **Phase 2.1 Reading Typography & `Aa` Panel Baseline (User-Verified on PW3, 2026-12-15)**
   - Unified front/back base reading font size in Normalized mode with deterministic, drift-free `A+`/`A−` scaling and `Original` layout fallback.
   - Persistent reading preferences (`cardFont`, `fontScale`, `cardLineHeight`, `cardMargin`, `cardLayoutMode`, `cardTextAlign`) in `state.conf`.
   - Do not change the approved typography baseline or reset existing user reading preferences without explicit user approval.

## 4. Planned & In-Progress Features

- Phase 1 (Completed on `phase1/stability`): Sanitized sync error logging in `ankinkd.log`, decoupled optional media sync, `/mnt/us` storage preflight, clean SQLite WAL shutdown, GitHub Actions ARMEL build.
- Phase 2.1 & 2.2 (Accepted on PW3, `phase2.2-accepted`): Unified front/back reading typography, Kindle-style `Aa` panel, safe DOM directive cleanup (`[anki:tts]`, `[[type:...]]`, `[sound:...]`), legacy WebKit `<details>` progressive hints, and audio-only card notice.
- Phase 2.3 (In Progress on `phase2/daily-use-readiness`): Official self-hosted Anki sync server integration with atomic `auth-v1.conf` server-bound credentials, explicit login/sync separation, and `Issue #1` post-exit native Kindle reader lifecycle investigation & fix.
