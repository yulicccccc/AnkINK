# PROJECT_STATE — ALC Ink

- **Last Updated**: 2026-12-31
- **Current Phase**: Phase 2.3 — Daily-Use Readiness (`Issue #1` PW3 Orientation Guard `163b3b5` + Production-Safety Fixes `a78f808` Built & Verified 8/8 QEMU ARMEL; Awaiting ChatGPT Quota Reset at Jan 1 12:13 AM or User Approval for Isolated PW3 Validation)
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

## Phase 2.3 Daily-Use Readiness Progress (2026-12-16)

- **Workstream A (P0 Authentication Safety Preflight) — IMPLEMENTED**:
  - Replaced split `host-key` + `host-key-endpoint` persistence with a single atomic versioned `auth-v1.conf` record (`version=1`, `server_type=ankiweb|custom`, `endpoint`, `host_key`) written with `O_CREAT | O_EXCL` mode `0600`, `fsync(fd)`, atomic `rename()`, and `fsync(dir_fd)`.
  - Fail-closed startup recovery: missing, malformed, incomplete, or legacy `host-key`-only state stays unauthenticated offline and never falls back to AnkiWeb; persistence failures immediately clear in-memory `sync_auth`.
  - Endpoint & redirect hardening in Rust: rejects embedded credentials, query strings, and fragments; blocks cross-origin HTTP 3xx redirects and HTTPS-to-HTTP downgrades in `reqwest::Client` as well as `output.new_endpoint`.
  - Separated authentication from synchronization (`Sign in` authenticates only; `Sync` is an explicit action; full-download always requires explicit user confirmation and warns when `pendingReviews > 0`).
- **Workstream B (Official Sync Server Protocol Integration) — LOOPBACK VERIFIED**:
  - `tools/sync-server/start_local_sync_server.bat` enforces `SYNC_BASE` isolation (rejects `%APPDATA%\Anki2` and `%LOCALAPPDATA%\Anki2` with exit code 2).
  - `tools/sync-server/test_protocol_roundtrip.py` verified 10/10 real protocol scenarios against official `anki.exe --syncserver` on loopback (`127.0.0.1`): wrong-password rejection, 10-card synthetic full upload, full download, `Again`/`Hard`/`Good`/`Easy` reviews + offline persistence, bidirectional normal sync with 100% matching `revlog` + scheduling + GUIDs, desktop note add/edit propagation, repeat-sync idempotency (0 duplicate revlogs), parallel non-conflicting offline merge, isolated 1x1 PNG media sync, SQLite `PRAGMA integrity_check = ok`, and server-offline error handling.
- **Workstream C (Issue #1 Root-Cause Discovery & Targeted PW3 Fix) — BUILT & CI VERIFIED (`163b3b5` + `a78f808`)**:
  - Recovered 430 KB Kindle `tinyrot` archive (`/var/local/log/messages_*.gz`) capturing the exact native `.azw3` reader crash stack trace: `HTMLBookView.setBounds():367` -> `ScreenRotationServiceImpl.n():106` -> `ScreenRotationServiceImpl.c():337` -> `java.lang.String.indexOf()` -> `NullPointerException` (`LifecycleError 0x50000001`).
  - Commit `163b3b5`: Introduced explicit `kindle_orientation_control_supported()` capability guard (defaults `false` on PW3 & unknown models), eliminating all 6 C++/JS orientation mutation paths (`HttpServer` ctor/dtor, `POST /api/settings`, frontend init/click/rollback). Verified 12/12 Phase 1 behavioral tests (0 `setOrientation` calls) + 10/10 Phase 2 tests.
  - Commit `a78f808`: Hardened `logout_json()` (`unlink` + dir `fsync` checks), enforced unconditional `confirm=1` on `/api/sync/full-download`, upgraded `scripts/smoke-kindle-backend.sh` to core `perl` running **ALL 8/8 QEMU ARMEL safety checks with ZERO skips** (including controlled second local listener receiving 0 cross-origin redirect hits).
  - **ARMEL CI Run `53076002106`**: `completed / success` (Artifact `18375557975`, `11,318,477` bytes, Outer ZIP `sha256:72e3671e109871125b902f93d90ad99a9f70316465857ac77a5f2a347a626c66`, Inner TAR.GZ `sha256:31c63cbf3fbd4d536a3340800d6ca4f570e52ee118fc18e49a23ec7dac5dc26d`, staged at `C:\Users\qchen\dev\ALC-Ink_stage_2_3_issue1_fix`).

## Phase 2.1 & 2.2 Physical PW3 Validation Results (2026-12-15 / 12-16)

- **Phase 2.1 (`phase2/ux-prototype @ 3347140`, CI Run `49709094022`, Artifact `16957979737`)**:
  - ✅ **LOCKED BASELINE**: User explicitly confirmed font size & `Aa` typography experience on physical PW3 (`"字号满意"`).
- **Phase 2.2 (`phase2/ux-prototype @ 3800b3d`, CI Run `49715792630`, Artifact `16962460939`)**:
  - ✅ **Directive cleanup**: `[[type:...]]`, `[anki:tts ...]`, and `[sound:...]` cleaned cleanly on PW3.
  - ✅ **Progressive `<details>` collapse**: Confirmed collapsed by default and collapsible on legacy PW3 WebKit without arbitrary card JS.
  - ✅ **`Aa` text alignment (`Original` / `Left` / `Center`)**: Confirmed usable on PW3.
  - ℹ️ **Template finding**: `Antimoon-03deb` templates showed blank back side because those legacy templates hardcode `display: none` and rely on card `<script>` (blocked for security) to reveal the back; native JS-free ALC v0.6 / Grammar First / Workplace Mastery templates do not have this issue.
  - ✅ **Production isolation**: Production `D:\ankink\data\collection.anki2` 100% unchanged; backups preserved at `pw3_pre_2_1_20261215` and `pw3_pre_2_2_20261215`.

## Phase 1.2B Physical PW3 Validation Results (2026-12-15)

- **Device**: Kindle Paperwhite 3 (7th Gen, Firmware `5.16.2.1.1`, Kernel `3.0.35-lab126`, ARMEL, 512 MB RAM)
- **Offline Isolated Launch (`AnkINK_Test`)**: ✅ PASS — 18 synthetic cards (16 Basic + 2 real Cloze) opened, flipped, and graded offline without login/sync.
- **SQLite Durability & WAL Shutdown**: ✅ PASS (initial) — `D:\ankink-test\data\collection.anki2` `PRAGMA integrity_check = ok`, `notes=18, cards=18, revlog_count=2` (2 `Good` ratings verified; `Again`, `Hard`, `Easy` remain untested), zero leftover `-wal`/`-shm` files, `org.ankink.app` exited with `exitcode=0, abnormal_exit=0` (independent daemon PID termination check still needed before USB mount).
- **Storage & Memory Safety**: ✅ PASS — `/var/local` remained at `21.1M / 60.0M` (`37%`, `35.7M` free); `502 MB` total RAM, `217 MB` available with buffers/cache; zero OOM/ENOSPC in `dmesg`.
- **Production Isolation**: ✅ PASS — production `collection.anki2` SHA-256 100% unchanged; `/var/local/ankink` credentials untouched; KUAL/jailbreak intact.
- **Native Kindle Reading After Close**: ⚠️ **PARTIAL FAIL** — opening a large (31–54 MB) image-heavy `.azw3` immediately after exiting Mesquite threw a transient reader error; book opened normally after restarting Kindle. Root cause under investigation in Phase 1.2C (possible upstream Issue #1 symptom; do NOT assume memory exhaustion without evidence).
- **Remaining Unverified / Deferred**: `Again`/`Hard`/`Easy` ratings, 5x repeated launch/close soak, 20-minute continuous review soak, independent `ankinkd` termination check, native C++ fault-injection tests, and isolated sync server protocol tests.

## Explicitly Untested / Remaining Gates Before Release

- **PARTIAL FAIL — Native Kindle reading after Close**: Must open normal Kindle books immediately after Close without restarting Kindle.
- **UNTESTED — Complete physical stability matrix**: All 4 ratings (`Again`/`Hard`/`Easy` + `Good`), 5x launch/close cycles, 20-minute continuous review soak, and real ALC card compatibility (Phase 1.2C).
- **UNTESTED — Native C++/Rust fault-injection tests**: Runtime `ENOSPC` recovery, SQLite shutdown stress, and C++ log redaction unit tests.
- **BLOCKED — Sync protocol integration**: Production AnkiWeb remains out of scope; awaiting isolated authorized test sync server.
