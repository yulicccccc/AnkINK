# ALC Ink Architecture

## 1. High-Level System Overview

ALC Ink preserves upstream AnkINK's three-layer local client architecture:

```text
Kindle Mesquite WebView (HTML / CSS / ES5 JS: assets/)
        │  XMLHttpRequest -> http://127.0.0.1:9257/api/*
        ▼
ankinkd (C++17 HTTP server, app state, display/orientation: src/)
        │  C FFI (include/ankink/anki_backend.h)
        ▼
Anki rslib (Rust, pinned Anki 26.08 + katex-rs: backend/rust/)
        │
        ├── Collection & Media: /mnt/us/ankink/data/   (--collection)
        └── Credentials & State: /var/local/ankink/    (--data-dir, 0700)
```

### Layer Responsibilities

1. **Frontend (`assets/index.html`, `assets/app.css`, `assets/app-settings.js`)**:
   - Strict **ES5** JavaScript and legacy WebKit CSS compatibility layer for Amazon Mesquite.
   - Communicates exclusively over loopback `http://127.0.0.1:9257/api/*` via `XMLHttpRequest`.
   - Zero arbitrary card `<script>` execution; card `<style>` blocks are sanitized and scoped to front/back faces.
   - KaTeX math is pre-rendered to HTML by Rust `katex-rs`; Mesquite only loads bundled KaTeX CSS + WOFF fonts.
2. **Daemon (`src/daemon_main.cpp`, `src/http_server.cpp`, `src/rslib_collection.cpp`, `src/app_state.cpp`, `src/kindle_display.cpp`)**:
   - Single-host loopback HTTP server (`127.0.0.1:9257`).
   - Serializes collection FFI calls (`collection_call(...)`).
   - Manages local UI settings & `pendingReviews` (`state.conf`), orientation lock, e-ink refresh (`eips`), and hardware Night Mode inversion.
3. **Anki Rust Backend (`backend/rust/src/lib.rs`, `backend/rust/src/math.rs`)**:
   - Wraps official Anki `rslib` (`ankitects/anki@666c2c64d4a1772c03948f5b667438da63ddaa76`).
   - Owns SQLite `collection.anki2`, FSRS/SM-2 scheduling, deck tree, review history (`revlog`), template rendering, AnkiWeb `normal_sync`, `full_download`, and `sync_media`.

---

## 2. Storage & Credential Separation Architecture

Audited across `src/`, `include/`, and `backend/rust/src/`:

| Artifact | CLI Flag | Source Reference | PW3 Path | Visibility |
| :--- | :--- | :--- | :--- | :--- |
| `host-key` (`0600` auth key) | `--data-dir` | `src/rslib_collection.cpp:25-30` | `/var/local/ankink/host-key` | System partition only (NOT exposed over USB) |
| `state.conf` (UI prefs, pending count) | `--data-dir` | `src/app_state.cpp:81-83` | `/var/local/ankink/state.conf` | System partition only |
| `install-id` | `--data-dir` | `src/update_checker.cpp:108,279` | `/var/local/ankink/install-id` | System partition only |
| `collection.anki2` (+ `-wal`/`-shm`) | `--collection` | `src/http_server.cpp:198`, `backend/rust/src/lib.rs:95` | `/mnt/us/ankink/data/collection.anki2` | User storage (~2.5 GB free) |
| `collection.media/` & `collection.mdb*` | Derived from `--collection` | `backend/rust/src/lib.rs:96,457` (`.with_desktop_media_paths()`) | `/mnt/us/ankink/data/collection.media/` | User storage (~2.5 GB free) |
| Runtime log | Launcher stdout/stderr | `scripts/run-kindle.sh` | `/mnt/us/ankink/ankinkd.log` | User storage |

---

## 3. Sync Architecture & Current Bottleneck

In upstream `v0.5.1` (`backend/rust/src/lib.rs:378-440`):

1. `POST /api/sync` invokes `AnkinkAnkiBackend::sync()`.
2. `collection.normal_sync(auth, web_client)` syncs cards, notes, scheduling, and revlog.
3. If `required == "none"`, `sync()` **unconditionally** calls `self.sync_media()?` inside the same blocking HTTP request.
4. `sync_media()` calls `media.sync_media(progress, auth, client, None)` with no media-skip toggle, no free-space preflight, no streaming progress to the UI, and no error logging to `ankinkd.log`.
5. Any error during `normal_sync` OR `sync_media` returns `{"type":"error","message":"..."}`.

**Phase 1 Architectural Goal**:
- Log sanitized sync stage + error messages to `ankinkd.log`.
- Decouple `sync_media()` from `normal_sync()` behind an opt-in setting and separate `/api/sync/media` endpoint with `/mnt/us` free-space preflight.
- Ensure `/api/quit` and `SIGTERM` cleanly close the Rust `Collection` (checkpointing SQLite WAL) before exiting `ankinkd`.
