# Kindle Migration & Read-Only Diagnostic Tooling

These KUAL extensions were developed and verified on Kindle Paperwhite 3 (7th Gen, Firmware `5.16.2.1.1`, ARMEL) to safely recover from `/var/local` partition exhaustion (`60 MB` limit) caused by upstream AnkINK v0.5.1 storing `collection.anki2` and `collection.media/` under `/var/local/ankink/`.

## Components

- `AnkINK_Diag/` — **Read-only** KUAL diagnostic tool. Collects `/var/local` and `/mnt/us` disk usage, `/var/local/ankink` metadata (never reads credential file contents), memory stats, `ankinkd.log`, and filtered `dmesg`/`/var/log/messages` into `/mnt/us/ankink/diag.txt`.
- `AnkINK_Migrate/` — **Hardened migration tool** moving only whitelisted `collection.anki2*`, `collection.mdb*`, and `collection.media/` from `/var/local/ankink/` to `/mnt/us/ankink/data/` while strictly preserving `host-key`, `state.conf`, and `install-id` in `/var/local/ankink/`.

## Safety Properties of `migrate.sh`

1. **Lockfile guard**: Prevents accidental concurrent execution from double-tapping in KUAL.
2. **Process & handle verification**: Stops `ankinkd` (`SIGTERM` -> wait 5s -> `SIGKILL` fallback) and inspects `/proc/[0-9]*/cmdline` and `/proc/[0-9]*/fd/*` to verify zero open handles before copying.
3. **Per-file SHA-256 verification**: Verifies every DB/WAL/SHM file and every file under `collection.media/` via `sha256sum` before any deletion.
4. **Integrity gate before deletion**: Requires SQLite integrity verification on the migrated DB before deleting any source file.
   - *Note*: Kindle's stock `sqlite3 3.26.0` lacks Anki's custom `unicase` collation and may report `no such collation sequence: unicase`. If this happens, `migrate.sh` safely aborts cleanup without deleting source files. You can verify `PRAGMA integrity_check` on a desktop with `unicase` registered, write the verified `collection.anki2` SHA-256 to `/mnt/us/ankink/verified_collection.sha256`, and re-run.
5. **No `rm -rf`**: Only removes individual whitelisted files recorded in the verified list (`$SRC_DIR/collection.*`), then `rmdir`s the empty `collection.media` directory.

## Rollback Warning

> **WARNING**: Never launch upstream `ankink.sh` (which points `--collection` at `/var/local/ankink/collection.anki2`) on a device with a collection or media library larger than ~30 MB, or it will fill `/var/local` to 100% again.
