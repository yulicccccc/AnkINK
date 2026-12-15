# Changelog

All notable changes to **ALC Ink** are documented in this file.

## [v0.1.0-alpha.1 (In Progress)] — Phase 1 (Stability)

### Added
- `.github/workflows/ci-armel.yml`: Least-privilege CI workflow for frontend contract/behavioral tests and `KINDLE_ABI=armel` Docker builds with SHA-256 manifest and provenance (no auto-release). *(Pending remote Fork push to execute)*
- `POST /api/sync/media` & `ankink_anki_sync_media`: Dedicated, independent media sync path decoupled from `normal_sync` and `full_download`.
- Persistent `syncMedia` setting (default `OFF` for PW3 safety) and manual "Sync media now" trigger in Settings.
- Structured, credential-redacted `[sync]` diagnostic logging (`ts`, `op`, `stage`, `outcome`, `duration_ms`, `category`, redacted `detail`) in `src/http_server.cpp`.
- POSIX `statvfs()` storage capacity preflight checks before collection sync, media sync, and full download.
- `tests/phase1_behavior_test.js`: 8-scenario Node.js VM behavioral regression suite exercising `assets/app-settings.js` directly.

### Changed
- **Offline-first startup & close (`assets/app-settings.js`)**: Valid local collections load immediately without blocking on network sync or authentication; Close calls `/api/quit` directly without blocking on network sync.
- **Deterministic SQLite teardown (`backend/rust/src/lib.rs`)**: Added `Drop` implementation to release `Collection` before Tokio runtime teardown.
- **Isolated from stock AnkINK updates (`src/daemon_main.cpp`)**: Disabled upstream auto-update checks by default (`options.update_checks_enabled = false`).

### Fixed
- **Warning banner overlap (`assets/app.css`)**: Changed `.warning` from `position: fixed` to in-flow `position: relative` so sticky error banners no longer cover `« Decks`, deck titles, or the activity heatmap.

---

## [Unreleased] — Phase 0 (Project Foundation)

### Added
- `tools/kindle-migration/`: Hardened KUAL storage migration tool (`AnkINK_Migrate/migrate.sh`) with lockfile, zero-open-handle verification, per-file SHA-256 verification, SQLite integrity gate, and strict whitelist cleanup; plus strictly read-only diagnostic extension (`AnkINK_Diag/diag.sh`).
- `tests/sync_error_handling_test.js`: Automated Node.js contract test for sync error UI state, sticky warnings, and offline deck loading.
- `tools/dev-simulator/`: Lightweight Windows-compatible PW3 (1072×1448) frontend development simulator backed by synthetic fixtures (no real Anki DB, no AnkiWeb calls).
- Project documentation: `AGENTS.md`, `PRD.md`, `ROADMAP.md`, `CHANGELOG.md`, `PROJECT_STATE.md`, `docs/ARCHITECTURE.md`, `docs/PW3-COMPATIBILITY.md`, `docs/TEST-PLAN.md`, `docs/RECOVERY.md`, and sanitized PW3 field report `docs/reports/2026-12-14-pw3-migration-and-diag-sanitized.md`.
- `.gitattributes`: Enforces Unix LF line endings for Kindle shell scripts and frontend assets on Windows hosts.

### Fixed
- **Storage separation (`scripts/run-kindle.sh`)**: Moved `--collection` path from `/var/local/ankink/collection.anki2` (60 MB system partition) to `/mnt/us/ankink/data/collection.anki2` (user storage) while keeping credentials (`host-key`, `state.conf`, `install-id`) isolated in `/var/local/ankink` (`0600`). *(Verified on PW3)*
- **Sync error UI (`assets/app-settings.js`)**:
  - Fixed false `✓ Synced` status after a sync error; now shows `⚠ Sync failed`.
  - Added sticky warning support (`warning(message, true)`) with tap-to-dismiss so sync errors do not vanish after 2 seconds.
  - Preserved sticky sync error banner when falling back to local deck list (`loadDecks(preserveWarning)`). *(Verified on PW3)*

---

## [v0.5.1] — Upstream AnkINK Baseline

- Upstream commit: `nimamox/AnkINK@2d1f0f2f5d1df72bd30ab31316a9e238d32b466b` ("Fix rich card styles and legacy Kindle rendering").
- Pinned Anki backend: `ankitects/anki@666c2c64d4a1772c03948f5b667438da63ddaa76` (Anki `26.08`).
