# PROJECT_STATE — ALC Ink

- **Last Updated**: 2026-12-15
- **Current Phase**: Phase 0 — Project Foundation (**Completed locally; pending GitHub fork push**)
- **Local Repository**: `~/dev/ALC-Ink` (independent personal dev directory outside cloud sync and USB)
- **Upstream Baseline**: `nimamox/AnkINK` tag `v0.5.1` (`2d1f0f2f5d1df72bd30ab31316a9e238d32b466b`)
- **Pinned Anki Backend**: `ankitects/anki` `26.08` (`666c2c64d4a1772c03948f5b667438da63ddaa76`)
- **Remotes**:
  - `upstream`: `https://github.com/nimamox/AnkINK.git`
  - `origin`: `https://github.com/yulicccccc/ALC-Ink.git` *(GitHub Fork not yet created via CLI because `gh` is not installed and tokens are never read/extracted)*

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

## Files That Must NOT Be Regressed

- `scripts/run-kindle.sh` (storage/credential split)
- `assets/app-settings.js` (ES5-only; `syncError`, sticky `warning`, `loadDecks(preserveWarning)`)
- `LICENSE`, `SOURCE.md`, `THIRD_PARTY_NOTICES.md`, `LICENSES/`

## Known Open Issues & Risks

1. **Online `Sync failed` on PW3**: Real backend error string not yet logged to `ankinkd.log`; top priority for Phase 1.
2. **Sticky `#warning` banner overlap**: Simulator screenshot confirmed `#warning` overlaps the `« Decks` / deck title row when not dismissed (upstream `app.css` positioning).
3. **ARMEL build environment**: Current Windows host has no Docker/WSL/Rust/C++ toolchain; Phase 1 will add GitHub Actions Linux Docker build (`KINDLE_ABI=armel`) without requiring Windows admin privileges.
4. **GitHub Fork push**: `gh` CLI is not installed; user needs to click Fork on `https://github.com/nimamox/AnkINK` (name `ALC-Ink`) and push `origin main`.

## Next Phase (Phase 1) Top 3 Engineering Tasks

1. **Sync Error Observability & Root-Cause Fix** — log sanitized sync stage & error details in `ankinkd.log` and diagnose/fix PW3 `Sync failed`.
2. **Optional / Decoupled Media Sync + Storage Preflight** — decouple `sync_media()` from `normal_sync()` in `backend/rust/src/lib.rs`, add `syncMedia` setting and `/mnt/us` free-space preflight.
3. **GitHub Actions ARMEL Build Pipeline + Clean SQLite Shutdown** — automated `KINDLE_ABI=armel` Docker build with `validate-kindle-runtime.sh`, plus clean WAL checkpoint on `ankinkd` exit.
