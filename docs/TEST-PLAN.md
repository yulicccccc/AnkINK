# ALC Ink Test Plan & Acceptance Criteria

## 1. Core Testing Rules

- **Synthetic fixtures ONLY**: Automated tests and the local simulator MUST NEVER read, copy, or mutate any personal `collection.anki2`, personal media files, or real AnkiWeb credentials.
- **No production AnkiWeb traffic**: Local tests and the dev simulator must never make real network requests to `ankiweb.net`.
- **Evidence tiers**: Clearly label results as *syntax-checked*, *unit/contract-tested*, *simulator-verified*, or *PW3-verified*.

---

## 2. Automated Host Tests (Windows / Linux / macOS — Node.js)

Run before every commit touching frontend assets, launcher scripts, or simulator code:

```powershell
node --check assets/app-settings.js
node tests/card_css_test.js assets/app-settings.js
node tests/native_night_frontend_test.js assets/app-settings.js ankink
node tests/reviewer_contract_test.js assets/app-settings.js backend/rust/src/lib.rs assets/index.html assets/vendor/katex/katex.min.js assets/vendor/katex/katex.min.css assets/vendor/katex/fonts assets/app.css scripts/run-kindle.sh simulator/index.html simulator/simulator.js simulator/simulator.css src/http_server.cpp src/collection.cpp src/mesquite_whisper_touch.c
node tests/sync_error_handling_test.js assets/app-settings.js
```

Expected: All 5 commands exit `0`.

---

## 3. Windows Frontend Simulator Acceptance Criteria (`tools/dev-simulator/`)

Start with `node tools/dev-simulator/server.js` (serves `http://127.0.0.1:9257/simulator/` with synthetic decks, synthetic review history, synthetic ALC-style cards, and toggleable sync-error simulation):

1. **PW3 Viewport**: Kindle Paperwhite 3 profile renders at `1072 × 1448` aspect ratio inside the official `simulator/` shell.
2. **Deck List & Heatmap**: Synthetic decks, due counts (`New / Learn / Due`), and review activity heatmap render without console errors.
3. **Sync Error Handling**: When simulated sync returns an error, status bar shows `⚠ Sync failed`, sticky warning banner stays visible with `(Tap to dismiss)`, and local decks remain accessible.
4. **Card Review Flow**: Opening a synthetic deck, showing answer, rating (`Again/Hard/Good/Easy`), and Undo update counts without errors.

---

## 4. ARMEL Backend & Runtime Validation (CI / Docker Linux)

Before any candidate binary is ever considered for physical PW3 testing:

1. `KINDLE_ABI=armel` build completes cleanly via `Dockerfile.kindle`.
2. `scripts/validate-kindle-runtime.sh` passes ELF ABI, `ld-linux.so.3` interpreter, shared-library closure, and QEMU user-mode `ankinkd --help` / `/api/status` checks.
3. `scripts/check-rust-float-abi.sh` passes under Cortex-A8/Cortex-A9 QEMU.
4. All C++/Rust host tests pass under `ctest --output-on-failure`.

---

## 5. Physical Kindle PW3 Acceptance Criteria

1. `/var/local` remains `< 50%` before and after launching and syncing.
2. `/var/local/ankink/` contains ONLY `host-key`, `state.conf`, `install-id` (`0600`).
3. `/mnt/us/ankink/data/` contains `collection.anki2`, `collection.mdb*`, and `collection.media/`.
4. Tapping `× (Close)` terminates `ankinkd` cleanly (`0` open handles to `/mnt/us/ankink/data/`) before USB mount.
5. Online sync completes without `Sync failed` (Phase 1 target) and accurately reports failure if Wi-Fi is off.
6. No regression to KUAL, KOReader, WeRead, or OTA block (`renameotabin`).
