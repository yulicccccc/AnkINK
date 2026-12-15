# PROJECT_STATE — ALC Ink

- **Last Updated**: 2026-12-15
- **Current Phase**: Phase 1 — Stability (`phase1/stability` branch; local code & behavioral tests complete; CI ARMEL build & physical PW3 test pending GitHub Fork push & Architect approval)
- **Target Milestone**: `ALC Ink v0.1.0-alpha.1 — Stability Preview`
- **Local Repository**: `~/dev/ALC-Ink` (independent personal dev directory outside cloud sync and USB)
- **Upstream Baseline**: `nimamox/AnkINK` tag `v0.5.1` (`2d1f0f2f5d1df72bd30ab31316a9e238d32b466b`)
- **Phase 0 Checkpoint Tag**: `phase0-baseline` (`main @ d45bae6`)
- **Pinned Anki Backend**: `ankitects/anki` `26.08` (`666c2c64d4a1772c03948f5b667438da63ddaa76`)
- **Remotes**:
  - `upstream`: `https://github.com/nimamox/AnkINK.git`
  - `origin`: `https://github.com/yulicccccc/ALC-Ink.git` *(BLOCKED: awaiting user Fork creation on GitHub UI)*

## Completed on `phase1/stability` (Verified Locally)

1. `716523a` — Added least-privilege GitHub Actions workflow `.github/workflows/ci-armel.yml` (Node.js ES5/contract/behavioral tests + `KINDLE_ABI=armel` Docker build + SHA-256 manifest + provenance; no auto-release). *(CI execution status: BLOCKED until GitHub Fork exists)*
2. `34970b5` — Decoupled collection sync (`normal_sync`, `full_download`) from media sync (`ankink_anki_sync_media`) in `backend/rust/src/lib.rs`, `include/ankink/anki_backend.h`, `include/ankink/collection.hpp`, `src/rslib_collection.cpp`, `src/collection.cpp`; added deterministic `Drop` on `AnkinkAnkiBackend` so SQLite WAL closes cleanly before Tokio runtime teardown.
3. `a9a9d92` — Added redacted structured stage logging (`[sync] ts=... op=... stage=... outcome=... duration_ms=... category=...`), `statvfs()` storage capacity preflight (`>=10 MB` system data dir, `>=50 MB` collection sync, `>=150 MB` media/full-download), independent `POST /api/sync/media` endpoint, persistent `syncMedia` setting (default OFF), and disabled stock AnkINK auto-update checks (`options.update_checks_enabled = false`).
4. `ec0db3d` — Implemented **offline-first startup & close** (loads valid local collection immediately without blocking on network sync or auth), independent Media Sync UI controls in Settings, accurate partial-success status (`✓ Cards synced · ⚠ Media failed`), and fixed `.warning` CSS (`position: relative`) so sticky banners no longer overlap navigation or deck titles.
5. `c40478c` — Added 8-scenario real VM behavioral regression test suite (`tests/phase1_behavior_test.js`) and updated `tools/dev-simulator/server.js` for decoupled `/api/sync/media`.

## Explicitly Untested / Blocked Acceptance Gates

- **BLOCKED — Actual GitHub Actions ARMEL CI run & downloadable artifact**: Requires user to fork `nimamox/AnkINK` -> `yulicccccc/ALC-Ink` on GitHub so `main` + `phase1/stability` can be pushed and CI triggered.
- **UNTESTED — C++/Rust compilation & `validate-kindle-runtime.sh`**: Windows dev host has no local Docker/WSL/Rust/C++ toolchain; will be verified by the first GitHub Actions `ci-armel.yml` run.
- **UNTESTED — Physical Kindle PW3 verification**: Awaiting CI ARMEL artifact + Architect release-gate approval before touching the physical Kindle.
- **UNRESOLVED — Real PW3 `Sync failed` root cause**: Will be captured from evidence via the new redacted `[sync]` log lines once the ARMEL preview build is approved for PW3 diagnostic testing.
