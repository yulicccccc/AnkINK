#!/usr/bin/env python3
"""
ALC Ink Phase 2.3 — Isolated Official Anki Sync Server Protocol Round-Trip Test (Workstream B2).

Uses ONLY:
  - Official installed `anki.exe --syncserver` on loopback (127.0.0.1)
  - Isolated temporary SYNC_BASE, Desktop client dir, and Kindle client dir
  - Synthetic test cards and ephemeral runtime-generated credentials
NEVER touches production %APPDATA%\\Anki2, AnkiWeb, or any personal collection.
"""
import base64
import os
import secrets
import shutil
import socket
import sqlite3
import subprocess
import sys
import tempfile
import time

from anki.collection import Collection
from anki.buildinfo import version as anki_version
from anki.errors import NetworkError, SyncError
from anki.scheduler_pb2 import CardAnswer


def find_free_port() -> int:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


def wait_port(host: str, port: int, timeout: float = 10.0) -> bool:
    deadline = time.time() + timeout
    while time.time() < deadline:
        try:
            with socket.create_connection((host, port), timeout=0.5):
                return True
        except OSError:
            time.sleep(0.2)
    return False


def wait_media_sync(col: Collection, timeout: float = 10.0) -> None:
    deadline = time.time() + timeout
    while time.time() < deadline:
        st = col.media_sync_status()
        if not st.active:
            return
        time.sleep(0.1)
    raise TimeoutError("Media sync did not finish within timeout")


def check_integrity(db_path: str) -> str:
    con = sqlite3.connect(db_path)
    con.create_collation(
        "unicase",
        lambda a, b: (a.lower() > b.lower()) - (a.lower() < b.lower()),
    )
    try:
        return con.execute("PRAGMA integrity_check").fetchone()[0]
    finally:
        con.close()


def snapshot_db(db_path: str):
    con = sqlite3.connect(db_path)
    try:
        notes = sorted(con.execute("SELECT id, guid, flds FROM notes").fetchall())
        cards = sorted(
            con.execute("SELECT id, nid, type, queue, due, ivl, reps, lapses FROM cards").fetchall()
        )
        revlog = sorted(
            con.execute("SELECT id, cid, ease, ivl, lastIvl, type FROM revlog").fetchall()
        )
        return {"notes": notes, "cards": cards, "revlog": revlog}
    finally:
        con.close()


def main():
    anki_exe = os.path.join(
        os.environ.get("LOCALAPPDATA", ""), "Programs", "Anki", "anki.exe"
    )
    if not os.path.exists(anki_exe):
        print(f"ERROR: anki.exe not found at {anki_exe}", file=sys.stderr)
        sys.exit(1)

    port = find_free_port()
    endpoint = f"http://127.0.0.1:{port}/"
    test_user = "synth_" + secrets.token_hex(4)
    test_pass = secrets.token_hex(12)

    root = tempfile.mkdtemp(prefix="alc_ink_sync_roundtrip_")
    server_base = os.path.join(root, "server_base")
    desktop_dir = os.path.join(root, "desktop_client")
    kindle_dir = os.path.join(root, "kindle_client")
    os.makedirs(server_base)
    os.makedirs(desktop_dir)
    os.makedirs(kindle_dir)

    desktop_db = os.path.join(desktop_dir, "collection.anki2")
    kindle_db = os.path.join(kindle_dir, "collection.anki2")

    server_log_path = os.path.join(root, "sync_server.log")
    server_log = open(server_log_path, "w", encoding="utf-8")

    os.environ["NO_PROXY"] = "127.0.0.1,localhost"
    os.environ["no_proxy"] = "127.0.0.1,localhost"

    env = os.environ.copy()
    env["SYNC_BASE"] = server_base
    env["SYNC_HOST"] = "127.0.0.1"
    env["SYNC_PORT"] = str(port)
    env["SYNC_USER1"] = f"{test_user}:{test_pass}"

    print(f"[INFO] Anki Python backend version: {anki_version}")
    print(f"[INFO] Starting isolated official sync server on {endpoint}")
    proc = subprocess.Popen(
        [anki_exe, "--syncserver"],
        env=env,
        stdout=server_log,
        stderr=subprocess.STDOUT,
        text=True,
    )

    try:
        assert wait_port("127.0.0.1", port, timeout=12.0), "Sync server did not start listening"
        print("[PASS] 1. Official sync server started on loopback")

        # 2. Seed Desktop client with 10 synthetic cards (8 Basic + 2 Cloze)
        col_a = Collection(desktop_db)
        basic = col_a.models.by_name("Basic")
        cloze = col_a.models.by_name("Cloze")
        assert basic and cloze, "Default Basic/Cloze notetypes missing"
        did = col_a.decks.id("ALC_Sync_Test")
        for i in range(1, 9):
            n = col_a.new_note(basic)
            n["Front"] = f"Synthetic Basic Q{i}"
            n["Back"] = f"Synthetic Basic A{i}"
            col_a.add_note(n, did)
        for i in range(1, 3):
            n = col_a.new_note(cloze)
            n["Text"] = f"Synthetic {{{{c1::Cloze{i}}}}} test"
            col_a.add_note(n, did)
        assert col_a.card_count() == 10, f"Expected 10 cards, got {col_a.card_count()}"

        # Wrong credentials test (must raise SyncError, never catch AssertionError!)
        wrong_login_rejected = False
        try:
            col_a.sync_login(test_user, "wrong_password", endpoint)
        except SyncError as exc:
            wrong_login_rejected = True
            print(f"[PASS] 2. Wrong credentials rejected cleanly (SyncError: {exc})")
        assert wrong_login_rejected, "Wrong password should have raised SyncError!"

        # Valid login + test-only full upload
        auth_a = col_a.sync_login(test_user, test_pass, endpoint)
        if not auth_a.endpoint:
            auth_a.endpoint = endpoint
        print(f"[INFO] auth_a.endpoint after sync_login = {auth_a.endpoint!r}")
        sync_out_a = col_a.sync_collection(auth_a, sync_media=False)
        assert sync_out_a.required in (sync_out_a.FULL_SYNC, sync_out_a.FULL_UPLOAD), f"Unexpected required: {sync_out_a.required}"
        col_a.full_upload_or_download(auth=auth_a, server_usn=None, upload=True)
        col_a.close()
        print("[PASS] 3. Desktop seeded 10 synthetic cards via test-only full upload (media disabled)")

        # 4. Kindle client login + full download
        col_b = Collection(kindle_db)
        auth_b = col_b.sync_login(test_user, test_pass, endpoint)
        if not auth_b.endpoint:
            auth_b.endpoint = endpoint
        sync_out_b = col_b.sync_collection(auth_b, sync_media=False)
        assert sync_out_b.required in (sync_out_b.FULL_SYNC, sync_out_b.FULL_DOWNLOAD), f"Expected FULL_SYNC/FULL_DOWNLOAD on fresh Kindle, got {sync_out_b.required}"
        col_b.full_upload_or_download(auth=auth_b, server_usn=None, upload=False)
        assert col_b.card_count() == 10, f"Expected 10 downloaded cards, got {col_b.card_count()}"

        # Perform Again, Hard, Good, Easy
        col_b.decks.select(did)
        for ease in (CardAnswer.AGAIN, CardAnswer.HARD, CardAnswer.GOOD, CardAnswer.EASY):
            q = col_b.sched.get_queued_cards(fetch_limit=1)
            assert len(q.cards) >= 1, "No queued card available"
            qc = q.cards[0]
            py_card = col_b.get_card(qc.card.id)
            py_card.start_timer()
            ans = col_b.sched.build_answer(card=py_card, states=qc.states, rating=ease)
            col_b.sched.answer_card(ans)
        col_b.close()

        # Reopen offline & verify persistence
        snap_b_offline = snapshot_db(kindle_db)
        assert len(snap_b_offline["revlog"]) == 4, f"Expected 4 revlog rows, got {len(snap_b_offline['revlog'])}"
        assert sorted(r[2] for r in snap_b_offline["revlog"]) == [1, 2, 3, 4]
        print("[PASS] 4. Kindle full-downloaded 10 cards, answered Again/Hard/Good/Easy, persisted offline")

        # 5. Kindle normal sync -> Desktop normal sync -> compare revlog & scheduling
        col_b = Collection(kindle_db)
        res_b = col_b.sync_collection(auth_b, sync_media=False)
        assert res_b.required == res_b.NO_CHANGES, f"Expected normal sync complete, got {res_b.required}"
        col_b.close()

        col_a = Collection(desktop_db)
        res_a = col_a.sync_collection(auth_a, sync_media=False)
        assert res_a.required == res_a.NO_CHANGES, f"Expected desktop normal sync complete, got {res_a.required}"
        col_a.close()

        snap_a = snapshot_db(desktop_db)
        snap_b = snapshot_db(kindle_db)
        assert snap_a["revlog"] == snap_b["revlog"], "Revlog mismatch between Desktop and Kindle!"
        assert snap_a["cards"] == snap_b["cards"], "Card scheduling state mismatch!"
        assert snap_a["notes"] == snap_b["notes"], "Note GUID/field mismatch!"
        print("[PASS] 5. Bidirectional normal sync verified: 4 revlog rows + scheduling + GUIDs match 100%")
        print(f"       Revlog rows (Desktop == Kindle): {snap_a['revlog']}")
        reviewed_cards = [c for c in snap_a["cards"] if c[6] > 0]
        print(f"       Reviewed cards scheduling (id,nid,type,queue,due,ivl,reps,lapses): {reviewed_cards}")

        # 6. Desktop adds 1 note & edits 1 note -> Kindle syncs -> verify arrival
        col_a = Collection(desktop_db)
        n_new = col_a.new_note(col_a.models.by_name("Basic"))
        n_new["Front"] = "Desktop Added Q11"
        n_new["Back"] = "Desktop Added A11"
        col_a.add_note(n_new, did)
        first_nid = snap_a["notes"][0][0]
        edited = col_a.get_note(first_nid)
        edited["Front"] = "Synthetic Basic Q1 (Edited on Desktop)"
        col_a.update_note(edited)
        col_a.sync_collection(auth_a, sync_media=False)
        col_a.close()

        col_b = Collection(kindle_db)
        col_b.sync_collection(auth_b, sync_media=False)
        # Repeat sync idempotency check
        col_b.sync_collection(auth_b, sync_media=False)
        col_b.close()

        snap_b2 = snapshot_db(kindle_db)
        assert len(snap_b2["notes"]) == 11, f"Expected 11 notes after desktop add, got {len(snap_b2['notes'])}"
        assert any("Edited on Desktop" in n[2] for n in snap_b2["notes"]), "Desktop edit did not arrive"
        assert len(snap_b2["revlog"]) == 4, "Repeat sync created duplicate revlog rows!"
        print("[PASS] 6. Desktop add/edit propagated to Kindle + repeat sync idempotency (0 duplicates)")

        # 7. Independent non-conflicting offline changes on both clients
        col_a = Collection(desktop_db)
        n_par = col_a.new_note(col_a.models.by_name("Basic"))
        n_par["Front"] = "Offline Desktop Q12"
        n_par["Back"] = "Offline Desktop A12"
        col_a.add_note(n_par, did)
        col_a.close()

        col_b = Collection(kindle_db)
        col_b.decks.select(did)
        q2 = col_b.sched.get_queued_cards(fetch_limit=1)
        py_card2 = col_b.get_card(q2.cards[0].card.id)
        py_card2.start_timer()
        ans2 = col_b.sched.build_answer(card=py_card2, states=q2.cards[0].states, rating=CardAnswer.GOOD)
        col_b.sched.answer_card(ans2)
        col_b.sync_collection(auth_b, sync_media=False)
        col_b.close()

        col_a = Collection(desktop_db)
        col_a.sync_collection(auth_a, sync_media=False)
        col_a.close()
        col_b = Collection(kindle_db)
        col_b.sync_collection(auth_b, sync_media=False)
        col_b.close()

        snap_a3 = snapshot_db(desktop_db)
        snap_b3 = snapshot_db(kindle_db)
        assert len(snap_a3["notes"]) == 12 and len(snap_b3["notes"]) == 12
        assert len(snap_a3["revlog"]) == 5 and snap_a3["revlog"] == snap_b3["revlog"]
        print("[PASS] 7. Non-conflicting parallel offline edits + reviews merged cleanly (12 notes, 5 revlogs)")

        # 8. Small isolated media fixture test (after collection sync passes)
        tiny_png = base64.b64decode(
            "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII="
        )
        col_a = Collection(desktop_db)
        fname = col_a.media.write_data("alc_sync_test_1x1.png", tiny_png)
        col_a.sync_media(auth_a)
        wait_media_sync(col_a)
        col_a.close()

        col_b = Collection(kindle_db)
        col_b.sync_media(auth_b)
        wait_media_sync(col_b)
        media_path_b = os.path.join(col_b.media.dir(), fname)
        assert os.path.exists(media_path_b) and os.path.getsize(media_path_b) == len(tiny_png)
        col_b.close()
        print("[PASS] 8. Isolated 1x1 PNG media fixture synced Desktop -> Server -> Kindle")

        # 9. SQLite integrity check on both DBs
        assert check_integrity(desktop_db) == "ok"
        assert check_integrity(kindle_db) == "ok"
        print("[PASS] 9. SQLite PRAGMA integrity_check = ok on both Desktop and Kindle collections")

        # 10. Server offline error check (must raise NetworkError/SyncError, never catch AssertionError!)
        proc.terminate()
        proc.wait(timeout=5)
        col_b = Collection(kindle_db)
        offline_rejected = False
        try:
            col_b.sync_collection(auth_b, sync_media=False)
        except (NetworkError, SyncError) as exc:
            offline_rejected = True
            print(f"[PASS] 10. Unavailable server handled cleanly ({type(exc).__name__})")
        finally:
            col_b.close()
        assert offline_rejected, "Offline server sync should have raised NetworkError!"

        print("ALL 10 OFFICIAL SYNC SERVER PROTOCOL ROUND-TRIP CHECKS PASSED")
    finally:
        if proc.poll() is None:
            proc.kill()
            proc.wait(timeout=5)
        server_log.close()
        if os.path.exists(server_log_path):
            with open(server_log_path, "r", encoding="utf-8", errors="replace") as f:
                lines = f.read().strip().splitlines()
                print(f"[INFO] Sync server handled {len(lines)} log lines (first/last): {lines[:2]} ... {lines[-2:]}")
        shutil.rmtree(root, ignore_errors=True)


if __name__ == "__main__":
    main()
