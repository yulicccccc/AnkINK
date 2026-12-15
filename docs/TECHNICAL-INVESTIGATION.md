# Phase 1 Technical Investigation

This document summarizes the technical investigation for Phase 1–3 engineering decisions, grounded in upstream AnkINK `v0.5.1` source code, PW3 field diagnostics, and Anki's sync architecture.

---

## 1. Root-Cause Diagnosis of `Sync failed`

### What We Know From Source Audit (`backend/rust/src/lib.rs`, `src/http_server.cpp`)
- In `backend/rust/src/lib.rs:378-422`, `AnkinkAnkiBackend::sync()` performs:
  1. `collection.normal_sync(auth, web_client)` (cards, scheduling, revlog — small & fast).
  2. If `required == "none"`, it **unconditionally** calls `self.sync_media()?` (`lib.rs:410`) inside the same blocking `POST /api/sync` HTTP request.
- In `src/http_server.cpp:436-445`, `/api/sync` returns `{"type":"error","message":"..."}` to the frontend **without writing the error string to `ankinkd.log`**.
- On PW3, `ankinkd.log` only showed startup & Night Mode lines — no sync error details were persisted.

### Leading Hypotheses for PW3 `Sync failed`
1. **`sync_media()` failure masking a successful `normal_sync()`**:
   - Large media library (~1.67 GB) on 512 MB RAM / Kindle Wi-Fi hitting `io_timeout_secs: Some(120)` (`lib.rs:368`), Wi-Fi sleep/drop, or FAT32-disallowed characters (`: ? * < > | "`) in a media filename on `/mnt/us/ankink/data/collection.media/`.
2. **TLS / CA bundle / clock skew or endpoint redirect**:
   - Kindle system clock drift or `ca-certificates.crt` validation issue.
3. **Partial/interrupted `collection.mdb` media sync state** left over from the earlier `/var/local` `ENOSPC` crash.

### Immediate Phase 1 Diagnostic Action
- Add sanitized error logging (stage: `normal_sync` vs `sync_media`, HTTP status / I/O error message, never logging `host-key` or passwords) to `ankinkd.log` in `src/http_server.cpp` / `backend/rust/src/lib.rs`.
- Read the exact sticky banner message on PW3 when tapping Sync with Wi-Fi enabled.

---

## 2. Optional / Decoupled Media Sync (Without Breaking Card/Revlog Sync)

- **Feasibility**: Trivial and clean in `backend/rust/src/lib.rs`.
- `collection.normal_sync()` and `media.sync_media()` are already completely separate `rslib` calls (`lib.rs:390` vs `lib.rs:410`).
- **Design**:
  1. Add an opt-in boolean setting `syncMedia` in `state.conf` (default `false` on PW3 / configurable in Settings).
  2. `POST /api/sync` runs ONLY `normal_sync()` when `syncMedia=false` (returning `"mediaSynced": false`), preserving 100% of card, FSRS, and revlog sync integrity.
  3. Expose a dedicated `POST /api/sync/media` endpoint (or `POST /api/sync?media=1`) so the user can trigger media sync explicitly when desired.

---

## 3. Storage Capacity Preflight, Interrupt Recovery & Media Progress

- **Preflight**: Before `sync_media()` or `full_download()`, call `statvfs()` on the collection directory (`/mnt/us/ankink/data`) in C++ (`src/http_server.cpp`) and abort cleanly with an actionable error if free space is below a safety threshold (e.g., `< 200 MB` free on `/mnt/us` or `< 15 MB` free on `/var/local`).
- **Interrupt Recovery**: Anki's `media.sync_media()` tracks synced media USN in `collection.mdb`; re-running after an interrupted download resumes cleanly from the last committed media chunk, provided `collection.mdb` is closed cleanly and not corrupted by USB mount.
- **Progress Reporting**: Replace blocking `POST /api/sync/media` with an async background job + lightweight polling endpoint `GET /api/sync/media/status` reading `MediaSyncProgress` (files added/removed/checked), compatible with Mesquite ES5 `XMLHttpRequest`.

---

## 4. Safe SQLite & `ankinkd` Shutdown

- `src/daemon_main.cpp` installs `SIGINT`/`SIGTERM` handlers calling `ankink::HttpServer::request_stop()`.
- `POST /api/quit` responds `{"type":"quitting"}` and calls `stop()`.
- **Gap**: When the user presses the Kindle Home button, `appmgrd` pauses/unloads Mesquite (`org.ankink.app`) without calling `/api/quit`, leaving `ankinkd` alive with exclusive SQLite WAL locks on `/mnt/us/ankink/data/collection.anki2`.
- **Phase 1 Hardening**:
  - Ensure `RslibCollection` destructor explicitly closes the `rslib` `Collection` (triggering SQLite WAL checkpoint) before `ankinkd` exits.
  - Add an idle-timeout or Mesquite unload hook (`scripts/run-kindle.sh` / `lipc` watcher) or prominent "Safe to plug USB" confirmation on Close so FAT32 `/mnt/us` never gets mounted while SQLite handles are open.

---

## 5. ALC Progressive Hints Without Arbitrary Card JavaScript

- **Security Constraint**: Never enable arbitrary `<script>` execution in card HTML (prevents XSS against loopback `127.0.0.1:9257/api/*` and avoids Mesquite WebKit crashes).
- **Recommended Architecture (Trusted Client-Side Interaction)**:
  - Define a declarative HTML contract for ALC cards: standard `<details><summary>...</summary>...</details>` and/or `data-alc-hint="1"`, `data-alc-hint="2"` attributes.
  - Implement a small, trusted ES5 handler in `assets/app-settings.js` that binds tap events to `[data-alc-hint]` / `<summary>` elements inside `#card-content`, toggling a `.alc-revealed` CSS class step-by-step (Hint 1 -> Hint 2 -> Answer) with minimal partial e-ink repaint.
  - Zero card JS required; degrades gracefully on desktop Anki and mobile Anki.

---

## 6. Audio-Dependent Card Detection & Safe Session Skip

- **PW3 Hardware Constraint**: No speaker, microphone, or Bluetooth.
- **Detection (Read-Only)**:
  - Inspect rendered question HTML / note fields for `[sound:...]` markers or ALC audio-required metadata/classes (e.g., `data-alc-requires-audio="true"` or audio-only front face with minimal text).
- **Behavior**:
  - Show a non-intrusive badge (`Audio card — no speaker on PW3`) and a **"Skip for this session"** button.
  - **Zero DB / FSRS mutation**: Maintain an in-memory `sessionSkippedCardIds` set in `ankinkd` (cleared on daemon restart or deck exit), never modifying FSRS stability/difficulty, card flags, suspend state, or global deck state. (If `rslib` queue returns a session-skipped card, bury-only-in-memory or request next queued card via a read-only offset without writing to `revlog` or `cards.queue`.)

---

## 7. AnkiWeb Third-Party Sync Policy & Compliant Alternatives

- **AnkiWeb Terms of Service**: AnkiWeb restricts direct syncing to official approved clients (Anki Desktop, AnkiMobile, AnkiDroid). Even when embedding official `rslib`, third-party clients syncing directly to AnkiWeb are not officially permitted by AnkiWeb ToS.
- **Compliant Alternatives (Recommended for Phase 3)**:
  1. **Official Self-Hosted Anki Sync Server (`anki --syncserver`)**: Built directly into Anki Desktop / official `anki` Python/Rust packages. Running a local sync server on the user's home PC over LAN Wi-Fi is 100% ToS-compliant, keeps media/collection private, and avoids AnkiWeb rate limits/timeouts.
  2. **Implementation Path in ALC Ink**: `backend/rust/src/lib.rs:367` already constructs `SyncAuth { hkey, endpoint: None, io_timeout_secs: Some(120) }`. Adding an optional `syncEndpoint` setting in `state.conf` and passing `Some(endpoint)` to `sync_login` and `SyncAuth` enables official self-hosted sync servers with minimal code changes.
  3. **Desktop Bridge Workflow**: Kindle syncs over LAN to local `anki --syncserver`; official Anki Desktop optionally syncs with AnkiWeb.

---

## 8. Technical Reference Audit: `crazy-electron/ranki`

- **License**: `GPL-3.0` (verified via GitHub repository metadata).
- **Stack**: Vala + WebKitGTK (different UI stack from AnkINK's C++17 + Mesquite ES5).
- **Reuse Policy**: Treat `ranki` strictly as an architectural/UX reference. If any GPL-3.0 code were ever adapted into ALC Ink (`AGPL-3.0-or-later`), verify GPLv3 §13 compatibility and preserve full upstream copyright & license notices.
