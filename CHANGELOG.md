# Changelog

All notable changes to **ALC Ink** are documented in this file.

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
