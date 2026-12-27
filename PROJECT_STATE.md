# PROJECT_STATE — ALC Ink

- **Last Updated**: 2026-12-27
- **Current Phase**: Phase 1 — Sync Observability & ARMEL CI (**Implemented & host-tested; pending CI run & PW3 verification**)
- **Local Repository**: `~/dev/ALC-Ink` (independent personal dev directory outside cloud sync and USB)
- **Upstream Baseline**: `nimamox/AnkINK` tag `v0.5.1` (`2d1f0f2f5d1df72bd30ab31316a9e238d32b466b`)
- **Pinned Anki Backend**: `ankitects/anki` `26.08` (`666c2c64d4a1772c03948f5b667438da63ddaa76`)
- **Remotes**:
  - `upstream`: `https://github.com/nimamox/AnkINK.git`
  - `origin`: `https://github.com/yulicccccc/AnkINK.git` *(fork active)*

## Completed in Phase 0

1. Cloned full upstream Git history into independent personal dev directory `~/dev/ALC-Ink` (outside cloud sync and Kindle USB).
2. Ported all verified PW3 fixes from 2026-12-14 into clean, atomic commits:
   - `acfe6e4` — Storage separation (`scripts/run-kindle.sh` + `.gitattributes` LF enforcement; exact SHA-256 match with PW3-verified `ankink.sh`).
   - `d653bd8` — Sync error UI & offline deck loading (`assets/app-settings.js` exact SHA-256 match + `tests/sync_error_handling_test.js` + `tests/reviewer_contract_test.js` update).
   - `464c03e` — Hardened KUAL migration & read-only diagnostic tooling (`tools/kindle-migration/`) + sanitized PW3 field report (`docs/reports/2026-12-14-pw3-migration-and-diag-sanitized.md`).
   - `756677e` — Project documentation (`README.md`, `AGENTS.md`, `PRD.md`, `ROADMAP.md`, `CHANGELOG.md`, `docs/ARCHITECTURE.md`, `docs/PW3-COMPATIBILITY.md`, `docs/TEST-PLAN.md`, `docs/RECOVERY.md`).
3. Built Windows-compatible PW3 (`1072 × 1448`) frontend simulator (`tools/dev-simulator/server.js`) serving the official `simulator/` and `assets/` with synthetic fixtures only.
4. Verified all 4 Node.js contract tests + `node --check` pass (`0` failures) and captured host-verified PW3 simulator screenshots (`0` console errors).
5. Completed Phase 1 technical investigation (`docs/TECHNICAL-INVESTIGATION.md`).

## Completed in Phase 1 (Host-Tested; Pending PW3 Verification)

1. **Sanitized Sync Error Logging** — `src/http_server.cpp` logs UTC timestamp, endpoint, elapsed ms, and redacted/truncated error messages for `/api/auth/login`, `/api/sync`, `/api/sync/media`, and `/api/sync/full-download`. *(Merged via PR #1)*
2. **Rust Stage Tags** — `backend/rust/src/lib.rs` prefixes errors with `[login]`, `[normal_sync]`, `[sync_endpoint]`, `[sync_media]`, `[full_download]`, and `[reopen_collection]`. *(Merged via PR #1)*
3. **Log Retention & `SSL_CERT_FILE` Injection** — `scripts/run-kindle.sh` preserves non-empty `ankinkd.log` to `ankinkd.prev.log`, exports `SSL_CERT_FILE="$ANKINK_CA_BUNDLE"`, and `src/daemon_main.cpp` sets `SSL_CERT_FILE` from `--ca-bundle` (`overwrite = 0`). `diag.sh` captures the last 200 lines of `ankinkd.prev.log`. *(Merged via PR #1)*
4. **GitHub Actions ARMEL Build Pipeline** — `.github/workflows/kindle-armel.yml` passed both `Host Tests & Contract Checks` and `Kindle Docker Cross-Build (armel)` on PR #1 (`bb65746`), uploading a validated 14-day ARMEL runtime artifact.
5. **Decoupled Optional Media Sync + Storage Free-Space Preflight** — `syncMedia` setting (default `false`), `POST /api/sync/media`, Settings UI toggle & **Sync media now** button (strict ES5), and `statvfs`-based preflight (≥ 200 MB collection storage, ≥ 15 MB data dir) before media sync or full download. *(Implemented & host-tested; pending CI & PW3 verification)*

## Files That Must NOT Be Regressed

- `scripts/run-kindle.sh` (storage/credential split, log rotation, `SSL_CERT_FILE`)
- `assets/app-settings.js` (ES5-only; `syncError`, sticky `warning`, `loadDecks(preserveWarning)`, `syncMedia` / `syncMediaNow`)
- `LICENSE`, `SOURCE.md`, `THIRD_PARTY_NOTICES.md`, `LICENSES/`

## Known Open Issues & Risks

1. **Online `Sync failed` on PW3**: Logging, `SSL_CERT_FILE`, and decoupled media sync implemented; pending PW3 on-device verification with the ARMEL build artifact.
2. **Sticky `#warning` banner overlap**: Simulator screenshot confirmed `#warning` overlaps the `« Decks` / deck title row when not dismissed (upstream `app.css` positioning).

## Next Phase (Phase 1) Top Engineering Tasks

1. **PW3 Sync On-Device Verification** — deploy the validated ARMEL artifact (or `ankink.sh`) on PW3 and verify fast card-only sync (`syncMedia=false`) + stage-tagged logging.
2. **Clean SQLite Shutdown** — ensure clean WAL checkpoint on `ankinkd` exit / `SIGTERM` before USB mount.
3. **Fix Sticky `#warning` CSS Overlap** — prevent `#warning` from covering the `« Decks` / deck title bar in `assets/app.css`.
