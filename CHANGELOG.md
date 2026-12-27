# Changelog

All notable changes to **ALC Ink** are documented in this file.

## [Unreleased] — Phase 1 (Sync Observability & ARMEL CI — pending PW3 verification)

### Added
- **Sanitized sync error logging (`src/http_server.cpp`, `include/ankink/http_server.hpp`)**: `/api/auth/login`, `/api/sync`, and `/api/sync/full-download` now log UTC timestamps, endpoint, elapsed duration, and sanitized error messages to `ankinkd.log` (`std::cerr`), redacting credential patterns and capping message length at 512 chars. *(Implemented & host-tested; pending PW3 verification)*
- **Sync stage error tags (`backend/rust/src/lib.rs`)**: Prefixed Rust backend errors with `[login]`, `[normal_sync]`, `[sync_endpoint]`, `[sync_media]`, `[full_download]`, and `[reopen_collection]`. *(Implemented; pending ARMEL build & PW3 verification)*
- **Log retention (`scripts/run-kindle.sh`, `tools/kindle-migration/AnkINK_Diag/diag.sh`)**: Preserves previous non-empty `ankinkd.log` as `ankinkd.prev.log` before truncating on relaunch, and includes `ankinkd.prev.log` (last 200 lines) in `AnkINK Diagnostics`. *(Implemented & host-tested; pending PW3 verification)*
- **GitHub Actions workflow (`.github/workflows/kindle-armel.yml`)**: Automated host tests (`ctest`, Node.js contract tests, POSIX shell/LF checks) and `KINDLE_ABI=armel` Docker cross-build with runtime validation and 14-day artifact upload (no automated releases). *(Verified green on GitHub Actions PR #1)*
- **Decoupled optional media sync (`backend/rust/src/lib.rs`, `src/app_state.cpp`, `src/http_server.cpp`, `assets/index.html`, `assets/app-settings.js`)**: Added persistent `syncMedia` setting (default `false` on PW3 so card/FSRS/revlog sync stays fast and avoids large media timeouts), dedicated `POST /api/sync/media` endpoint, and Settings dialog toggle + **Sync media now** action (strict ES5). *(Verified green on GitHub Actions PR #2; pending PW3 verification)*
- **Storage free-space preflight (`src/http_server.cpp`, `include/ankink/http_server.hpp`)**: Checks available space via `statvfs` before media sync or full download (defaults: ≥ 200 MB collection storage, ≥ 15 MB data dir) and aborts cleanly with an actionable `[storage_preflight]` error. *(Verified green on GitHub Actions PR #2; pending PW3 verification)*
- **Clean SQLite WAL checkpoint & shutdown (`backend/rust/src/lib.rs`, `src/rslib_collection.cpp`, `src/collection.cpp`, `src/http_server.cpp`, `scripts/run-kindle.sh`)**: Added explicit `Collection::close()` / `ankink_anki_close` running `PRAGMA wal_checkpoint(TRUNCATE)` and `Collection::close(None)` (plus Rust `Drop` fallback) after worker threads join on `/api/quit` and `SIGTERM`/`SIGINT`, and added a bounded `SIGTERM` wait in `run-kindle.sh` to protect FAT32 `/mnt/us/ankink/data` before USB mount. *(Implemented & host-tested; pending CI & PW3 verification)*

### Fixed
- **CA bundle wiring for Rust `reqwest` (`scripts/run-kindle.sh`, `src/daemon_main.cpp`)**: Exported `SSL_CERT_FILE` from `--ca-bundle` (`etc/ca-certificates.crt`) so `rustls-tls-native-roots` uses the bundled CA certificates rather than relying solely on PW3's older firmware root store. *(Verified green on GitHub Actions PR #1; pending PW3 verification)*
- **Sticky `#warning` banner overlap (`assets/app.css`, `assets/app-settings.js`, `assets/index.html`)**: Positioned `.warning` cleanly at `top: 90px` right below `.app-header` with `word-wrap: break-word` and added ES5 `syncWarningLayout()` so `#decks-view`, `#review-view` (`« Decks` / deck title toolbar), auth/full-sync panels, and `#scroll-up` dynamically shift below visible warning banners and snap back when dismissed. *(Implemented & host-tested; pending CI & PW3 verification)*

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
