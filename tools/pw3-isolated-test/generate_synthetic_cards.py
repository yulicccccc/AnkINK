#!/usr/bin/env python3
"""
ALC Ink Phase 1.2B — Real Synthetic 18-Card Anki Collection Generator

Uses the official Anki Python/Rust backend (`anki.collection.Collection`) to
create a completely isolated, functional `collection.anki2` + `collection.media/`
covering all 9 PW3 e-ink validation categories with real Basic and Cloze note types.

Safety guarantees:
  - Strictly writes ONLY to `tools/pw3-isolated-test/generated_synthetic/`
  - NEVER opens, reads, or touches `%APPDATA%/Anki2` or any production profile
  - Zero personal data, zero production credentials, zero network calls
"""

import json
import os
import pathlib
import shutil
import struct
import sys
import zlib

OUT_DIR = pathlib.Path(__file__).resolve().parent / "generated_synthetic"


def ensure_anki_importable() -> None:
    try:
        import anki.collection  # noqa: F401
        return
    except ImportError:
        pass
    local_app = os.environ.get("LOCALAPPDATA", "")
    candidates = [
        pathlib.Path(local_app) / "Programs" / "Anki" / "app_packages",
        pathlib.Path(local_app) / "Programs" / "Anki" / "app",
    ]
    for c in candidates:
        if c.is_dir() and str(c) not in sys.path:
            sys.path.insert(0, str(c))


def make_tiny_png(width: int = 120, height: int = 48) -> bytes:
    """Create a valid high-contrast monochrome PNG without external libraries."""
    raw = bytearray()
    for y in range(height):
        raw.append(0)
        for x in range(width):
            border = x < 3 or x >= width - 3 or y < 3 or y >= height - 3
            stripe = ((x // 8) + (y // 8)) % 2 == 0 and 12 <= y < height - 12 and 12 <= x < width - 12
            val = 0 if (border or stripe) else 255
            raw.extend((val, val, val))

    def chunk(tag: bytes, data: bytes) -> bytes:
        return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)

    ihdr = struct.pack(">IIBBBBB", width, height, 8, 2, 0, 0, 0)
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", ihdr) + chunk(b"IDAT", zlib.compress(bytes(raw))) + chunk(b"IEND", b"")


BASIC_CARDS = [
    # 1. English basic recall (3)
    ("EN-1", "What is spaced repetition?", "Reviewing material at expanding intervals right before forgetting."),
    ("EN-2", "Why does e-ink preserve battery life?", "E-ink pixels hold state without power; energy is used mainly on screen refreshes."),
    ("EN-3", "What does FSRS stand for in Anki?", "Free Spaced Repetition Scheduler."),
    # 2. Simplified Chinese basic recall (3)
    ("ZH-1", "什么是间隔重复记忆法？", "在即将遗忘的时间点主动提取记忆，以最小复习量获得长期保持。"),
    ("ZH-2", "为什么 Kindle Paperwhite 3 不能把牌组存放在 /var/local？", "/var/local 系统分区只有 60 MB，媒体和数据库必须存放在 /mnt/us 用户存储区。"),
    ("ZH-3", "电子墨水屏刷新产生残影时如何处理？", "执行一次全刷（Full Refresh）清除残余像素电平。"),
    # 3. Mixed CN/EN (2)
    ("MIX-1", "ALC Ink 如何隔离 SQLite WAL 与 USB 挂载冲突？", "在连接 USB 前点击 Close 触发 POST /api/quit，确保 ankinkd 优雅释放 collection.anki2 句柄。"),
    ("MIX-2", "为什么 Mesquite 前端必须坚持 strict ES5？", "Kindle PW3 内置旧版 WebKit 不支持 ES6 const/let、箭头函数或 fetch API。"),
    # 4. Long multi-paragraph answers (2)
    ("LONG-1", "Explain the three-layer architecture of ALC Ink.",
     "<p><strong>Layer 1 — Mesquite Frontend:</strong> Strict ES5 HTML/CSS/JS running inside Kindle's native WebView, talking exclusively to <code>127.0.0.1:9257</code>.</p>"
     "<p><strong>Layer 2 — C++17 Daemon (ankinkd):</strong> Serves loopback HTTP endpoints, manages <code>state.conf</code>, runs <code>statvfs</code> storage preflight checks, and controls e-ink refresh/night mode.</p>"
     "<p><strong>Layer 3 — Official Anki Rust Backend (rslib):</strong> Owns SQLite storage, FSRS/SM-2 scheduling, revlog history, KaTeX rendering, and decoupled collection/media sync.</p>"
     "<p>Separating these layers ensures reviewing stays fast, deterministic, and faithful to Anki's scheduling semantics.</p>"),
    ("LONG-2", "为什么 Phase 1 要把卡片同步与媒体同步彻底解耦？",
     "<p>在 512 MB 内存和 FAT32 用户存储的 Kindle PW3 上，数百 MB 至数 GB 的音频/图片媒体极易因 Wi-Fi 波动、超时或非法文件名字符中断。</p>"
     "<p>原版将媒体同步强耦合在主同步流程中，导致媒体失败时掩盖了已经成功的卡片和复习历史同步，甚至阻止本地状态正常落盘。</p>"
     "<p>解耦后，卡片与 FSRS 复习记录始终独立完成同步，媒体同步默认关闭并可按需手动触发，绝不阻塞日常复习。</p>"),
    # 5. HTML/CSS formatting (2)
    ("CSS-1", "<div style='border:2px solid #000;padding:8px'><strong>HTML/CSS Table Check</strong></div>",
     "<table style='width:100%;border-collapse:collapse'><tr><th style='border:1px solid #000;padding:4px'>Partition</th><th style='border:1px solid #000;padding:4px'>Size</th></tr><tr><td style='border:1px solid #000;padding:4px'>/var/local</td><td style='border:1px solid #000;padding:4px'>60 MB</td></tr><tr><td style='border:1px solid #000;padding:4px'>/mnt/us</td><td style='border:1px solid #000;padding:4px'>3.0 GB</td></tr></table>"),
    ("CSS-2", "<span style='border:1px solid #000;padding:2px 6px'>BADGE</span> Verify monochrome contrast",
     "<blockquote style='border-left:4px solid #000;padding-left:10px'>High-contrast borders and typography remain legible without color.</blockquote>"),
    # 7. Small local PNG image + missing-media placeholder (2)
    ("IMG-1", "Local PNG rendering check:<br><img src='alc_test_pattern.png' alt='Synthetic pattern'>",
     "The 120x48 monochrome PNG test pattern should render crisply above."),
    ("IMG-2", "Missing-media graceful degradation check:<br><img src='does_not_exist_synthetic.png' alt='Missing image placeholder'>",
     "Missing media must NOT crash rendering or block reviewing text content."),
    # 8. KaTeX math (1)
    ("MATH-1", r"Evaluate the inline identity \(e^{i\pi} + 1 = 0\) and display sum: \[\sum_{k=1}^{n} k = \frac{n(n+1)}{2}\]",
     r"Native Rust <code>katex-rs</code> pre-renders both inline and display formulas without browser-side TeX JS."),
    # 9. Representative ALC card structure without arbitrary JS (1)
    ("ALC-1",
     "<div class='alc-card'><div class='alc-badge'>ALC · SYNTHETIC</div><h3>Active Recall Prompt</h3><p>How should progressive hints work on Kindle without enabling arbitrary card JavaScript?</p><details><summary>Hint 1 (Declarative HTML)</summary><p>Use declarative markup (<code>&lt;details&gt;</code> or <code>data-alc-hint</code>) handled by trusted client ES5 code.</p></details></div>",
     "<div class='alc-card'><div class='alc-badge'>ALC · ANSWER</div><p>Trusted client-side disclosure handlers prevent XSS against <code>127.0.0.1:9257</code> while keeping cards portable across Desktop and Kindle.</p></div>"),
]

# 6. Real Anki Cloze deletion notes (2)
CLOZE_CARDS = [
    ("CLOZE-1",
     "ALC Ink stores credentials in {{c1::/var/local/ankink}} and collection data in /mnt/us/ankink/data.",
     "Storage separation protects the 60 MB /var/local partition on PW3."),
    ("CLOZE-2",
     "Kindle Paperwhite 3 runs the {{c1::ARMEL (softfp)}} Linux userspace ABI.",
     "Firmware 5.16.2.1.1 uses ld-linux.so.3."),
]


def main() -> None:
    if OUT_DIR.exists():
        shutil.rmtree(OUT_DIR)
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    db_path = OUT_DIR / "collection.anki2"

    ensure_anki_importable()
    from anki.collection import Collection

    col = Collection(str(db_path))
    try:
        deck_id = col.decks.id("ALC Ink::Isolated PW3 Test")
        basic_model = col.models.by_name("Basic")
        cloze_model = col.models.by_name("Cloze")
        assert basic_model is not None and cloze_model is not None

        for code, front, back in BASIC_CARDS:
            note = col.new_note(basic_model)
            note["Front"] = front
            note["Back"] = back
            note.tags = ["alc-synthetic", code.lower()]
            col.add_note(note, deck_id)

        for code, text, extra in CLOZE_CARDS:
            note = col.new_note(cloze_model)
            note["Text"] = text
            note["Back Extra"] = extra
            note.tags = ["alc-synthetic", code.lower()]
            col.add_note(note, deck_id)

        media_dir = OUT_DIR / "collection.media"
        media_dir.mkdir(exist_ok=True)
        (media_dir / "alc_test_pattern.png").write_bytes(make_tiny_png())

        counts = {
            "notes": col.note_count(),
            "cards": col.card_count(),
            "revlog": col.db.scalar("SELECT COUNT(*) FROM revlog"),
            "decks": [d.name for d in col.decks.all_names_and_ids()],
        }
        check = col.db.scalar("PRAGMA integrity_check")
        assert check == "ok", f"PRAGMA integrity_check failed: {check}"
    finally:
        col.close()

    (OUT_DIR / "manifest.json").write_text(
        json.dumps(counts, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    print("Generated real isolated Anki collection:", db_path)
    print("Verified counts:", json.dumps(counts, ensure_ascii=False))
    print("PRAGMA integrity_check: ok")


if __name__ == "__main__":
    main()
