# Official Self-Hosted Anki Sync Server for ALC Ink

ALC Ink supports Anki's **official bundled self-hosted sync server** (`anki --syncserver`) via the custom Sync Server URL field in the Sign-In dialog (`SyncAuth.endpoint`).

## Security & Isolation Rules

1. **Isolated storage directory**: `SYNC_BASE` defaults to `%USERPROFILE%\alc-ink-sync-server-data` — **NEVER** point `SYNC_BASE` at `%APPDATA%\Anki2`.
2. **Trusted LAN / loopback only**: Default `SYNC_HOST=127.0.0.1` for local loopback testing. For Kindle PW3 testing on a trusted home Wi-Fi network, set `SYNC_HOST=0.0.0.0` (never expose unencrypted HTTP directly to the public internet or an employer network).
3. **Bound credentials**: ALC Ink binds each saved `host-key` to its exact `host-key-endpoint` in `/var/local/ankink` (`0600`). Switching sync servers requires signing out and signing in explicitly; AnkiWeb credentials are never sent to a custom server.

## Quick Start (Isolated Test Profile)

```bat
set SYNC_USER1=testuser:choose-a-local-password
set SYNC_HOST=127.0.0.1
set SYNC_PORT=8080
tools\sync-server\start_local_sync_server.bat
```

Then configure an isolated Desktop Anki test profile (**File → Switch Profile → Add**) with `Preferences → Syncing → Self-hosted sync server = http://127.0.0.1:8080/`, sync synthetic test cards, and point Kindle Isolated Test Mode at `http://<LAN_IP>:8080/`.
