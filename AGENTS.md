# AGENTS.md — AI Coding Agent Guidelines for ALC Ink

This repository (`ALC-Ink`) is an independently maintained fork of [nimamox/AnkINK](https://github.com/nimamox/AnkINK) targeting **Kindle Paperwhite 3 (7th Gen, Firmware `5.16.2.1.1`, ARMEL, 512 MB RAM, 1072×1448)** and the [Anki Learning Compiler (ALC)](https://github.com/yulicccccc/anki-learning-compiler) workflow.

## 1. Mandatory Startup Sequence

Before modifying any code:
1. Read `PRD.md`, `PROJECT_STATE.md`, and `ROADMAP.md`.
2. Respect every item under **Finalized & Locked Features** in `PRD.md` — never remove, refactor, or regress verified fixes without explicit user approval.
3. Check `git status` and `git log -n 5 --oneline`.

## 2. Hard Safety Redlines (Non-Negotiable)

- **NEVER** execute production AnkiWeb syncs or `full upload` against personal accounts.
- **NEVER** read, copy, commit, or log personal Anki collections (`collection.anki2`), media files, `host-key`, tokens, or credentials.
- **NEVER** modify personal Anki cards, templates, GUIDs, FSRS parameters, or review history.
- **NEVER** deploy binaries or scripts to a connected Kindle without explicit user authorization.
- **NEVER** publish binary releases automatically.
- **NEVER** modify the external `anki-learning-compiler` specification repository.
- **NEVER** run scripts on or store source code inside corporate OneDrive or Kindle USB storage.
- **NEVER** bypass admin/OS permissions or install admin-required system software without asking.
- **NEVER** mark unverified features as completed — clearly distinguish *implemented*, *simulator-tested*, and *PW3-verified*.

## 3. Coding & Platform Constraints

- **Frontend (`assets/app-settings.js`) MUST remain strict ES5**: Kindle PW3 Mesquite runs an old WebKit engine. No `const`/`let`, no arrow functions, no template literals, no `fetch()`, no `Promise`, no CSS Grid/unprefixed Flex assumptions. Always verify with `node --check assets/app-settings.js` and all Node.js contract tests.
- **Shell scripts (`scripts/*.sh`, `tools/**/*.sh`) MUST use Unix LF (`\n`) line endings** and POSIX `/bin/sh` (BusyBox ash) syntax. Never use Bash-only features (`[[ ]]`, arrays, `local` assumptions without care). `.gitattributes` enforces LF.
- **Never execute arbitrary untrusted card JavaScript**: Any ALC interactive features (such as progressive hints) must be implemented via trusted client-side DOM/data-attribute contracts, not by enabling arbitrary `<script>` execution in cards.
- **Synthetic test data only**: All simulator fixtures and automated tests must use synthetic cards/decks/revlogs.

## 4. Required Verification Before Committing

1. `node --check assets/app-settings.js`
2. `node tests/card_css_test.js assets/app-settings.js`
3. `node tests/native_night_frontend_test.js assets/app-settings.js ankink`
4. `node tests/reviewer_contract_test.js ...`
5. `node tests/sync_error_handling_test.js assets/app-settings.js`
6. When touching C++/Rust backend code: build/test via CI or Docker Linux builder (`Dockerfile.kindle`) and run `scripts/validate-kindle-runtime.sh`.

## 5. License & Attribution

- Preserve `AGPL-3.0-or-later`, `LICENSE`, `SOURCE.md`, `THIRD_PARTY_NOTICES.md`, and upstream AnkINK attribution.
- Before reusing any code from external projects (e.g., `ranki`), verify license compatibility with `AGPL-3.0-or-later` and document attribution.
