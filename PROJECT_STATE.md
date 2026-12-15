# PROJECT_STATE — ALC Ink

- **Last Updated**: 2026-12-15
- **Current Phase**: Phase 1.2B — Isolated PW3 Physical Device Validation (**CORE PASS**; at Phase 1.2C review gate awaiting Architect review)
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

- **Latest Verified Build (Phase 1.2B Preflight + Isolated Test Kit)**:
  - **CI Run URL**: `https://github.com/yulicccccc/AnkINK/actions/runs/49620538218`
  - **Commit Built**: `3ac98d06819f9431b18bf5a122b861c5ff3b0825` (`phase1/stability`)
  - **Artifact**: `alc-ink-kindle-armel-3ac98d06819f9431b18bf5a122b861c5ff3b0825` (ID `16917828503`, `11,306,464` bytes, ZIP `sha256:e80d03afe273da87ff38239df17cfe616611e5fa3a28506ab8e028916a722c6e`, TAR.GZ `sha256:917f6498157662c97fc15d619e52b5a0c53d294bc285de14f3b96eda74ffd93f`)
- **Previous Builds**:
  - Run `49616349729` (`8d1c3a3`, Artifact `16917691680`) — ✅ `success`
  - Run `49611817532` (`4e4d462`, Artifact `16915072059`) — ✅ `success`

## Phase 1.2B Physical PW3 Validation Results (2026-12-15)

- **Device**: Kindle Paperwhite 3 (7th Gen, Firmware `5.16.2.1.1`, Kernel `3.0.35-lab126`, ARMEL, 512 MB RAM)
- **Offline Isolated Launch (`AnkINK_Test`)**: ✅ PASS — 18 synthetic cards (16 Basic + 2 real Cloze) opened, flipped, and graded offline without login/sync.
- **SQLite Durability & WAL Shutdown**: ✅ PASS — `D:\ankink-test\data\collection.anki2` `PRAGMA integrity_check = ok`, `notes=18, cards=18, revlog_count=2` persisted cleanly, zero leftover `-wal`/`-shm` files, `org.ankink.app` exited with `exitcode=0, abnormal_exit=0`.
- **Storage & Memory Safety**: ✅ PASS — `/var/local` remained at `21.1M / 60.0M` (`37%`, `35.7M` free); `502 MB` total RAM, `217 MB` available with buffers/cache; zero OOM/ENOSPC in `dmesg`.
- **Production Isolation**: ✅ PASS — production `collection.anki2` SHA-256 100% unchanged; `/var/local/ankink` credentials untouched; KUAL/jailbreak intact.
- **Native Kindle Reading**: ✅ PASS (with caveat) — opening a large (31–54 MB) image-heavy `.azw3` immediately after exiting Mesquite threw a transient reader error when raw free RAM was `8 MB` (`217 MB` reclaimable cache); after a normal Kindle restart the book opened normally.
- **Remaining Unverified / Deferred**: 5x repeated launch/close soak, 20-minute continuous review soak, native C++ fault-injection tests, and isolated sync server protocol tests.

## Explicitly Untested / Remaining Gates Before Release

- **UNTESTED — Native C++/Rust unit tests for SQLite shutdown durability & runtime ENOSPC**: Planned for follow-up hardening or Phase 1.2 verification.
- **UNTESTED — Physical Kindle PW3 verification & real `Sync failed` log capture**: Stopped at pre-deployment review gate; awaiting separate Architect + user approval before installing on PW3.
