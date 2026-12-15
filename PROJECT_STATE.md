# PROJECT_STATE — ALC Ink

- **Last Updated**: 2026-12-15
- **Current Phase**: Phase 1.2A — Minimum Safety Hardening (**CI PASSED**; awaiting Architect + user authorization to execute Phase 1.2B Isolated PW3 Device Validation)
- **Target Milestone**: `ALC Ink v0.1.0-alpha.1 — Stability Preview`
- **Local Repository**: `~/dev/ALC-Ink` (independent personal dev directory outside cloud sync and USB)
- **Upstream Baseline**: `nimamox/AnkINK` tag `v0.5.1` (`2d1f0f2f5d1df72bd30ab31316a9e238d32b466b`)
- **Phase 0 Checkpoint Tag**: `phase0-baseline` (`main @ d45bae6`)
- **Pinned Anki Backend**: `ankitects/anki` `26.08` (`666c2c64d4a1772c03948f5b667438da63ddaa76`)
- **Remotes**:
  - `upstream`: `https://github.com/nimamox/AnkINK.git`
  - `origin`: `https://github.com/yulicccccc/AnkINK.git` *(Fork live; `main`, `phase0-baseline`, `phase1/stability` pushed)*

## Completed on `phase1/stability` (Verified Locally)

1. `716523a` — Added least-privilege GitHub Actions workflow `.github/workflows/ci-armel.yml` (Node.js ES5/contract/behavioral tests + `KINDLE_ABI=armel` Docker build + SHA-256 manifest + provenance; no auto-release). *(CI execution status: BLOCKED until GitHub Fork exists)*
2. `34970b5` — Decoupled collection sync (`normal_sync`, `full_download`) from media sync (`ankink_anki_sync_media`) in `backend/rust/src/lib.rs`, `include/ankink/anki_backend.h`, `include/ankink/collection.hpp`, `src/rslib_collection.cpp`, `src/collection.cpp`; added deterministic `Drop` on `AnkinkAnkiBackend` so SQLite WAL closes cleanly before Tokio runtime teardown.
3. `a9a9d92` — Added redacted structured stage logging (`[sync] ts=... op=... stage=... outcome=... duration_ms=... category=...`), `statvfs()` storage capacity preflight (`>=10 MB` system data dir, `>=50 MB` collection sync, `>=150 MB` media/full-download), independent `POST /api/sync/media` endpoint, persistent `syncMedia` setting (default OFF), and disabled stock AnkINK auto-update checks (`options.update_checks_enabled = false`).
4. `ec0db3d` — Implemented **offline-first startup & close** (loads valid local collection immediately without blocking on network sync or auth), independent Media Sync UI controls in Settings, accurate partial-success status (`✓ Cards synced · ⚠ Media failed`), and fixed `.warning` CSS (`position: relative`) so sticky banners no longer overlap navigation or deck titles.
5. `c40478c` — Added 8-scenario real VM behavioral regression test suite (`tests/phase1_behavior_test.js`) and updated `tools/dev-simulator/server.js` for decoupled `/api/sync/media`.

## Verified ARMEL CI Builds

- **Latest Hardened Build (Phase 1.2A + 1.2B Prep)**:
  - **CI Run URL**: `https://github.com/yulicccccc/AnkINK/actions/runs/49616349729`
  - **Commit Built**: `8d1c3a33a784d699890038b42faef7b63c0e597c` (`phase1/stability`, includes `e7a5d4f` safety hardening + `8d1c3a3` isolated test kit)
  - **Job 1 (`Frontend ES5, Contract & Behavioral Tests`)**: ✅ `success` (9/9 behavioral scenarios + 4 upstream/Phase 0 suites + LF check)
  - **Job 2 (`Build & Validate ARMEL Kindle Package`)**: ✅ `success` (`KINDLE_ABI=armel`, `validate-kindle-runtime.sh`, `check-rust-float-abi.sh`, QEMU check)
  - **Downloadable Artifact**: `alc-ink-kindle-armel-8d1c3a33a784d699890038b42faef7b63c0e597c` (ID `16917691680`, `11,301,483` bytes)
- **Previous Build (Phase 1.1)**:
  - Run `49611817532` (`4e4d462`, Artifact `16915072059`) — ✅ `success`

## Explicitly Untested / Remaining Gates Before Release

- **UNTESTED — Native C++/Rust unit tests for SQLite shutdown durability & runtime ENOSPC**: Planned for follow-up hardening or Phase 1.2 verification.
- **UNTESTED — Physical Kindle PW3 verification & real `Sync failed` log capture**: Stopped at pre-deployment review gate; awaiting separate Architect + user approval before installing on PW3.
