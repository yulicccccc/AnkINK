# ALC Ink Roadmap

Core principle: **Build a tool that improves learning, not a project that consumes learning time.**

---

## Phase 0 — Project Foundation (Current)

- [x] Establish independent local Git repository with full upstream `nimamox/AnkINK` history (`v0.5.1` baseline: `2d1f0f2f5d1df72bd30ab31316a9e238d32b466b`).
- [x] Port verified PW3 fixes into tracked source commits:
  - Storage separation (`scripts/run-kindle.sh`)
  - Sync error handling & offline deck loading (`assets/app-settings.js` + contract tests)
  - Hardened migration & read-only diagnostic KUAL tooling (`tools/kindle-migration/`)
- [x] Establish core project documentation (`README.md`, `AGENTS.md`, `PRD.md`, `ROADMAP.md`, `CHANGELOG.md`, `PROJECT_STATE.md`, `docs/*`).
- [x] Establish Windows-native PW3 frontend simulator with synthetic fixtures (`tools/dev-simulator/`).
- [x] Complete Phase 1 technical investigation (sync error root cause, optional media sync, storage preflight, safe shutdown, ALC progressive hints, audio-dependent card handling, AnkiWeb sync policy & alternatives).
- [ ] Push to GitHub Fork (`https://github.com/yulicccccc/ALC-Ink`) once fork is created on GitHub.

---

## Phase 1 — Sync Reliability, Observability & Reproducible ARMEL Builds (Next)

1. **P1-1: Sync Error Observability & Root-Cause Fix (`ankinkd.log` + `/api/sync`)**
   - Log sanitized backend sync errors (`normal_sync` vs `sync_media`, HTTP status/timeout/IO error) to `ankinkd.log` without ever logging credentials.
   - Diagnose and resolve the real PW3 `Sync failed` error on physical hardware.
2. **P1-2: Optional / Decoupled Media Sync + Storage Preflight**
   - Decouple `sync_media()` from `normal_sync()` in `backend/rust/src/lib.rs` so cards & review history sync reliably even when media sync is disabled or interrupted.
   - Add a `syncMedia` setting (default off or explicitly opt-in on PW3) and a separate media sync action with `/mnt/us` free-space preflight check and progress/resume reporting.
3. **P1-3: Reproducible ARMEL Build Pipeline & Safe Shutdown**
   - Set up GitHub Actions workflow (Linux runner + Docker `Dockerfile.kindle` with `KINDLE_ABI=armel`) for repeatable, non-admin-required ARMEL builds and `validate-kindle-runtime.sh` checks.
   - Harden clean SQLite WAL checkpoint & `ankinkd` shutdown on `/api/quit` and `SIGTERM` to protect FAT32 `/mnt/us/ankink/data` before USB mount.

---

## Phase 2 — ALC Card Experience on E-Ink

1. **Trusted Progressive Hints (Zero Arbitrary Card JS)**
   - Implement a native ES5 client-side disclosure/hint controller for ALC card markup (e.g., `data-alc-hint` / `<details>` / structured hint containers) without enabling arbitrary card `<script>` tags.
2. **Audio-Dependent Card Detection & Safe Session Skip**
   - Detect cards that require audio playback (PW3 has no speaker/Bluetooth) via sound markers/ALC metadata.
   - Offer a **session-local "Skip for now (Audio required)"** action that never alters FSRS state, card flags, or global deck suspension.
3. **PW3 E-Ink Typography & Contrast Tuning**
   - Tune ALC card CSS compatibility fallback for PW3 Mesquite (1072×1448, grayscale e-ink, high-contrast borders/badges, minimal ghosting).

---

## Phase 3 — Sync Compliance & Optional Self-Hosted Sync Server

1. **Custom Sync Server Endpoint Configuration**
   - Expose Anki's built-in self-hosted sync server endpoint setting (compatible with official `anki-sync-server` / Anki Desktop bridge) so users do not depend solely on AnkiWeb for third-party client sync.
2. **Offline-First Workflow Polish**
   - Graceful Wi-Fi offline detection, pending-review reminders, and safe USB-eject preflight indicator.
