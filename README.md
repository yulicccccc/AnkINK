# ALC Ink

**ALC Ink** is an independently maintained, open-source e-ink Anki learning client forked from [AnkINK](https://github.com/nimamox/AnkINK) (`v0.5.1`), prioritizing **Kindle Paperwhite 3 (7th Gen, ARMEL)** stability, daily learning ergonomics, and native compatibility with the [Anki Learning Compiler (ALC)](https://github.com/yulicccccc/anki-learning-compiler) card specification.

> **Core Principle**: *Build a tool that improves learning, not a project that consumes learning time.*

ALC Ink does **not** reimplement Anki's scheduler. It reuses upstream AnkINK's official Anki Rust backend (`rslib`, pinned to Anki `26.08` commit `666c2c64d4a1772c03948f5b667438da63ddaa76`) so FSRS/SM-2 scheduling, review history, and sync protocols remain faithful to Anki.

---

## Upstream & References

- **Upstream Base**: [nimamox/AnkINK](https://github.com/nimamox/AnkINK) — baseline tag `v0.5.1` (`2d1f0f2f5d1df72bd30ab31316a9e238d32b466b`)
- **Card Specification**: [yulicccccc/anki-learning-compiler](https://github.com/yulicccccc/anki-learning-compiler)
- **Technical Reference**: [crazy-electron/ranki](https://github.com/crazy-electron/ranki) *(reference only; license & dependency compatibility verified before any reuse)*

---

## Current Project Status (Phase 0 — Project Foundation)

### Verified on Physical Kindle Paperwhite 3 (7th Gen, FW `5.16.2.1.1`, ARMEL)

- [x] **Storage separation (`scripts/run-kindle.sh`)**: Collection DB (`collection.anki2`, `collection.mdb*`) and `collection.media/` stored under `/mnt/us/ankink/data` (user storage, ~2.5 GB free) while credentials (`host-key`, `state.conf`, `install-id`) remain isolated in `/var/local/ankink` (`0600`, not exposed over USB).
- [x] **Safe `/var/local` recovery & migration (`tools/kindle-migration/`)**: Hardened KUAL migration script with lockfile, zero-open-handle verification, per-file SHA-256 verification, SQLite integrity gate, and strict whitelist cleanup. Recovered `/var/local` from `100%` (0 KB free) to `37%` (`35.7 MB` free).
- [x] **Accurate sync error UI (`assets/app-settings.js`)**: Fixed upstream defect where failed syncs falsely displayed `✓ Synced`; status bar now shows `⚠ Sync failed`, error banners stay sticky (`Tap to dismiss`), and local decks load cleanly even when startup sync fails.
- [x] **Offline PW3 rendering**: Deck list, due counts, and review activity heatmap verified on physical PW3.

### Known Open Issues / Not Yet Verified

- [ ] **Online `Sync failed` root cause**: Still unresolved on PW3; Phase 1 top priority (capture exact backend error message and decouple media sync).
- [ ] **Optional media sync**: Not yet implemented (currently `backend/rust/src/lib.rs` unconditionally runs `sync_media()` inside `sync()`).
- [ ] **ARMEL binary build pipeline**: Not yet built from this fork (Windows dev host has no local Docker/WSL; GitHub Actions or Linux Docker host planned in Phase 1).
- [ ] **ALC progressive hints & audio-only card skip**: Planned for Phase 2+.

---

## Quick Start (Windows Frontend Dev & Simulator)

See [DEVELOPMENT.md](DEVELOPMENT.md) for upstream C++/Rust/Docker build details and [docs/TEST-PLAN.md](docs/TEST-PLAN.md) for the Windows frontend simulator & automated contract tests:

```powershell
# Syntax check & frontend contract tests (Node.js)
node --check assets/app-settings.js
node tests/card_css_test.js assets/app-settings.js
node tests/native_night_frontend_test.js assets/app-settings.js ankink
node tests/sync_error_handling_test.js assets/app-settings.js

# Local Windows PW3 UI simulator (synthetic fixtures only, zero AnkiWeb network calls)
node tools/dev-simulator/server.js
```

---

## Documentation Index

- [AGENTS.md](AGENTS.md) — Development rules and safety redlines for AI coding agents
- [PRD.md](PRD.md) — Product requirements and locked features
- [ROADMAP.md](ROADMAP.md) — Phased development roadmap and priorities
- [CHANGELOG.md](CHANGELOG.md) — Version and fix history
- [PROJECT_STATE.md](PROJECT_STATE.md) — Current engineering state and handoff memory
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — Backend, frontend, storage, and sync architecture
- [docs/PW3-COMPATIBILITY.md](docs/PW3-COMPATIBILITY.md) — Real PW3 hardware constraints & test results
- [docs/TEST-PLAN.md](docs/TEST-PLAN.md) — Simulator and physical-device acceptance criteria
- [docs/RECOVERY.md](docs/RECOVERY.md) — Safe installation, uninstallation, and rollback guide

---

## License & Attribution

ALC Ink preserves upstream AnkINK's **GNU Affero General Public License v3.0 or later (`AGPL-3.0-or-later`)** license, original author attribution (**Nima Mohammadi**), and all third-party notices.

See [LICENSE](LICENSE), [SOURCE.md](SOURCE.md), and [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
