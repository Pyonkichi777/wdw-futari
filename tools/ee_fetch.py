#!/usr/bin/env python3
"""公式の「Early Theme Park Entry」のページから、開園前入園（直営ホテルの宿泊者が開園30分前から入れる）の時間に動く
アトラクションをパークごとに取り込み、public/ee.json を書く。アプリはこれを読み、乗り物の「開園前入園の対象か」を公式の最新に合わせる。
外部ライブラリ不要。名前の照合は tools/ll_fetch.py と同じ（英語名。合わなければ、同じパークで1語目が同じものが1つだけならそれ）。

- 取得元: https://disneyworld.disney.go.com/guest-services/early-entry/ （「What's Available at the Theme Parks」の一覧）
- 毎朝のニュース巡回（2nd-brain の /wdw-news）が使う

使い方: python3 tools/ee_fetch.py [--check]
  --check: 書き込まずに、アプリのデータ・前回との違いだけ出す
出力（最終行）: {"ok": true, "diffs": [...], "changed": bool, "path": "public/ee.json"} または {"ok": false, "error": "..."}
"""
import datetime
import html
import json
import pathlib
import re
import sys
import urllib.request

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from ll_fetch import UA, app_rides, match, norm  # noqa: E402

URL = "https://disneyworld.disney.go.com/guest-services/early-entry/"
ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = ROOT / "public" / "ee.json"
PARK_HEADERS = [("MK", "Magic Kingdom Park"), ("EP", "EPCOT"), ("HS", "Disney's Hollywood Studios"), ("AK", "Disney's Animal Kingdom Theme Park")]


def page_lines() -> list[str]:
    raw = urllib.request.urlopen(urllib.request.Request(URL, headers={"User-Agent": UA}), timeout=60).read().decode("utf-8", "ignore")
    text = html.unescape(re.sub(r"<[^>]+>", "\n", html.unescape(raw)))
    return [ln.strip() for ln in text.splitlines() if ln.strip()]


def parse(lines: list[str]) -> dict[str, list[str]]:
    """パーク → 開園前入園の時間に動くアトラクションの名前（ページの「What's Available at the Theme Parks」）"""
    try:
        start = next(i for i, ln in enumerate(lines) if ln.startswith("What") and "Available at the Theme Parks" in ln)
    except StopIteration:
        return {}
    out: dict[str, list[str]] = {}
    cur = None
    for ln in lines[start + 1 :]:
        if ln.startswith("*") or ln.startswith("Know Before You Go"):
            break
        park = next((p for p, h in PARK_HEADERS if ln == h), None)
        if park:
            cur = park
            out[cur] = []
            continue
        if cur is None or ln.endswith((".", ":")) or len(ln) > 90:
            continue
        out[cur].append(ln)
    return out


def match_loose(name: str, rides: list[dict], park: str) -> dict | None:
    r = match(name, rides, park)
    if r:
        return r
    # 名前が変わったもの（Soarin' Around the World → Soarin' Across America など）: 1語目が同じものがそのパークに1つだけならそれ
    first = norm(name).split(" ")[0] if norm(name) else ""
    cands = [x for x in rides if x["park"] == park and norm(x["en"]).split(" ")[0] == first]
    return cands[0] if len(cands) == 1 else None


def app_early() -> dict[str, bool]:
    src = (ROOT / "src" / "data" / "rides.ts").read_text(encoding="utf-8")
    out: dict[str, bool] = {}
    for m in re.finditer(r'\{\s*id: "([^"]+)",([\s\S]*?)\n  \}', src):
        e = re.search(r"earlyEntry: (true|false)", m.group(2))
        if e:
            out[m.group(1)] = e.group(1) == "true"
    return out


def main() -> None:
    check = "--check" in sys.argv
    try:
        parks = parse(page_lines())
    except Exception as e:  # noqa: BLE001
        print(json.dumps({"ok": False, "error": f"取得できませんでした: {e}"}, ensure_ascii=False))
        return
    if len(parks) < 4 or any(len(v) == 0 for v in parks.values()):
        print(json.dumps({"ok": False, "error": "公式ページの形が変わった可能性（4パークの一覧を読み取れない）", "parks": parks}, ensure_ascii=False))
        return
    rides = app_rides()
    early = app_early()
    official: dict[str, bool] = {}
    unmatched: list[str] = []
    for park, names in parks.items():
        for name in names:
            r = match_loose(name, rides, park)
            if r:
                official[r["id"]] = True
            else:
                unmatched.append(f"{park}: {name}")
    diffs = []
    for r in rides:
        if r["park"] not in parks:
            continue
        want = official.get(r["id"], False)
        have = early.get(r["id"], False)
        if want != have:
            diffs.append({"id": r["id"], "app": have, "official": want})
    data = {
        "source": {"name": "Walt Disney World 公式（Early Theme Park Entry）", "url": URL},
        "fetchedAt": datetime.date.today().isoformat(),
        "official": dict(sorted(official.items())),
        "parks": parks,
        "unmatched": unmatched,
    }
    prev = json.loads(OUT.read_text(encoding="utf-8")) if OUT.exists() else None
    changed = prev is None or any(prev.get(k) != data[k] for k in ("official", "unmatched"))
    if not check:
        OUT.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    for d in diffs:
        print(f"アプリのデータと違う: {d['id']} アプリ={'対象' if d['app'] else '対象外'} 公式={'対象' if d['official'] else '対象外'}")
    for u in unmatched:
        print(f"アプリにない（名前が合わない）: {u}")
    print(json.dumps({"ok": True, "diffs": diffs, "unmatched": unmatched, "changed": changed, "path": "public/ee.json"}, ensure_ascii=False))


if __name__ == "__main__":
    main()
