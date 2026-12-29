#!/usr/bin/env python3
"""公式の「Lightning Lane Passes」ページから、パークごとの時短パスの対象（Single Pass／Multi Pass の人気グループ・そのほか）を取り込み、
public/ll.json を書く。アプリはこれを読み、src/data/rides.ts の時短パスの区分を公式の最新に合わせる。外部ライブラリ不要。

- 取得元: https://disneyworld.disney.go.com/lightning-lane-passes/ （公式。パークごとに「Single Pass Attractions」「Multi Pass Experiences」の一覧がある）
- アプリの乗り物との対応は英語名（rides.ts の nameEn）で取る。対応が取れない公式の名前は unmatched に残す（アプリに無い乗り物・名前の変更）
- 毎朝のニュース巡回（2nd-brain の /wdw-news）が使う

使い方: python3 tools/ll_fetch.py [--check]
  --check: 書き込まずに、アプリのデータ・前回との違いだけ出す
出力（最終行）: {"ok": true, "diffs": [...], "changed": bool, "path": "public/ll.json"} または {"ok": false, "error": "..."}
"""
import datetime
import html
import json
import pathlib
import re
import sys
import unicodedata
import urllib.request

URL = "https://disneyworld.disney.go.com/lightning-lane-passes/"
UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/17.0 Safari/605.1.15"
ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = ROOT / "public" / "ll.json"
# 旅行のパーク初日。公式の「〜まで」「〜から」の注記は、この日の時点で判断する
TRIP_START = datetime.date(2027, 5, 1)
notes: list[dict] = []
closed: list[str] = []
PARK_HEADERS = [("MK", "Magic Kingdom"), ("EP", "EPCOT"), ("HS", "Disney's Hollywood Studios"), ("AK", "Disney's Animal Kingdom")]


def norm(s: str) -> str:
    # 引用符・アポストロフィ（’ ' ʻ “ ” ™）は消す（Remy’s と Remy's、Naʻvi と Na'vi をそろえる）
    s = re.sub(r"[\u2018\u2019\u02bb\u201c\u201d'\"\u2122\u00ae]", "", html.unescape(s))
    s = unicodedata.normalize("NFKD", s).encode("ascii", "ignore").decode()
    s = s.lower().replace("&", " and ")
    s = re.sub(r"[^a-z0-9 ]+", " ", s)
    s = re.sub(r"\b(the|disney s|disneys|a|an)\b", " ", s)
    return re.sub(r"\s+", " ", s).strip()


def page_lines() -> list[str]:
    raw = urllib.request.urlopen(urllib.request.Request(URL, headers={"User-Agent": UA}), timeout=60).read().decode("utf-8", "ignore")
    text = html.unescape(re.sub(r"<[^>]+>", "\n", html.unescape(raw)))
    return [ln.strip() for ln in text.splitlines() if ln.strip()]


def parse(lines: list[str]) -> dict[str, dict[str, list[str]]]:
    """パーク → {single: [...], tier1: [...], multi: [...]}（tier1 = 「1つだけ選べる」人気グループ。グループ分けのないパークは multi だけ）"""
    out: dict[str, dict[str, list[str]]] = {}
    notes.clear()
    closed.clear()
    # 「View Lightning Lane Experiences」の直前の行がパーク名（ページの別の場所にも同じ名前が出るため）
    starts = [(i, ln) for i, ln in enumerate(lines) if i + 1 < len(lines) and lines[i + 1].startswith("View Lightning Lane Experiences")]
    for k, (i, name) in enumerate(starts):
        park = next((p for p, h in PARK_HEADERS if name.startswith(h)), None)
        if not park:
            continue
        end = starts[k + 1][0] if k + 1 < len(starts) else len(lines)
        sec = lines[i:end]
        cur = None
        got: dict[str, list[str]] = {"single": [], "tier1": [], "multi": []}
        for ln in sec:
            low = ln.lower()
            if low.startswith("single pass attractions"):
                cur = "single"
                continue
            if low.startswith("multi pass experiences"):
                cur = None
                continue
            if low.startswith("choose up to one experience from this group"):
                cur = "tier1"
                continue
            if low.startswith("choose your other") or "prompted to choose up to 3 of the following" in low:
                cur = "multi"
                continue
            if low.startswith(("after redeeming", "once you redeem", "if you have valid admission", "*important", "important information")):
                cur = None
                continue
            if cur is None:
                continue
            # 「- choose from this group through January 10, 2027」のような注記は、直前の乗り物の期限・休止
            if ln.startswith("- ") and got[cur]:
                note = ln[2:].strip()
                prev = got[cur][-1]
                when = re.search(r"([A-Z][a-z]+ \d{1,2}, \d{4})", note)
                day = datetime.datetime.strptime(when.group(1), "%B %d, %Y").date() if when else None
                notes.append({"park": park, "name": prev, "note": note, **({"date": day.isoformat()} if day else {})})
                # 旅行（パーク初日）の時点で効いているかで判断する: 「through 日付」が旅行より前 → 外す、「closed ... beginning 日付」が旅行より前 → 外す
                if day and day < TRIP_START and ("through" in note or "until" in note):
                    got[cur].pop()
                elif day and day <= TRIP_START and "closed" in note:
                    got[cur].pop()
                    closed.append(prev)
                elif day and day > TRIP_START and ("beginning" in note or "starting" in note) and "closed" not in note:
                    got[cur].pop()
                continue
            # 説明文の行は飛ばす（一覧の行は短く、文末の「.」「:」がない）
            if ln.endswith((".", ":")) or len(ln) > 90 or low.startswith(("a lightning lane", "when purchasing")):
                continue
            got[cur].append(ln)
        # 同じ乗り物が両方のグループにある（時期で移る）ときは、残った方だけ
        out[park] = {k: list(dict.fromkeys(v)) for k, v in got.items()}
    return out


def app_rides() -> list[dict]:
    src = (ROOT / "src" / "data" / "rides.ts").read_text(encoding="utf-8")
    rides = []
    for m in re.finditer(r'\{\s*id: "([^"]+)",([\s\S]*?)\n  \}', src):
        body = m.group(2)
        en = re.search(r'nameEn: "((?:[^"\\]|\\.)*)"', body)
        park = re.search(r'park: "(\w+)"', body)
        ll = re.search(r'lightningLane: "(\w+)"', body)
        tier = re.search(r"multiPassTier: (\d)", body)
        if en and park and ll:
            rides.append({"id": m.group(1), "en": en.group(1), "park": park.group(1), "ll": ll.group(1), "tier": int(tier.group(1)) if tier else None})
    return rides


def match(name: str, rides: list[dict], park: str) -> dict | None:
    n = norm(name)
    cands = [r for r in rides if r["park"] == park]
    for r in cands:
        if norm(r["en"]) == n:
            return r
    # 片方がもう片方で始まる（「Expedition Everest – Legend of the Forbidden Mountain」と「Expedition Everest」など）
    best = None
    for r in cands:
        e = norm(r["en"])
        if e and (n.startswith(e) or e.startswith(n)):
            if best is None or len(e) > len(norm(best["en"])):
                best = r
    return best


def main() -> None:
    check = "--check" in sys.argv
    try:
        parks = parse(page_lines())
    except Exception as e:  # noqa: BLE001
        print(json.dumps({"ok": False, "error": f"取得できませんでした: {e}"}, ensure_ascii=False))
        return
    if len(parks) < 4 or any(not (v["single"] or v["multi"] or v["tier1"]) for v in parks.values()):
        print(json.dumps({"ok": False, "error": "公式ページの形が変わった可能性（4パークの一覧を読み取れない）", "parks": parks}, ensure_ascii=False))
        return
    rides = app_rides()
    official: dict[str, dict] = {}
    unmatched: list[str] = []
    for park, groups in parks.items():
        for kind, names in groups.items():
            for name in names:
                r = match(name, rides, park)
                if not r:
                    unmatched.append(f"{park}: {name}")
                    continue
                official[r["id"]] = {"ll": "single" if kind == "single" else "multi", **({"tier": 1} if kind == "tier1" else {}), "name": name}
    diffs = []
    for r in rides:
        o = official.get(r["id"])
        want_ll = o["ll"] if o else "none"
        # 人気グループ: グループ分けのあるパークだけ（アニマルキングダムはグループなし）
        has_groups = bool(parks.get(r["park"], {}).get("tier1"))
        want_tier = (o.get("tier") if o else None) if has_groups else r["tier"]
        if o and o["ll"] == "multi" and has_groups and want_tier is None:
            want_tier = 2
        app_tier = r["tier"] if r["ll"] == "multi" else None
        if want_ll != r["ll"] or (want_ll == "multi" and has_groups and want_tier != (app_tier or 2)):
            diffs.append({"id": r["id"], "app": {"ll": r["ll"], "tier": app_tier}, "official": {"ll": want_ll, "tier": want_tier if want_ll == "multi" else None}})
    data = {
        "source": {"name": "Walt Disney World 公式（Lightning Lane Passes）", "url": URL},
        "fetchedAt": datetime.date.today().isoformat(),
        "official": {k: {"ll": v["ll"], **({"tier": v["tier"]} if "tier" in v else {})} for k, v in sorted(official.items())},
        "parks": parks,
        "unmatched": unmatched,
        "notes": notes,
        "closed": closed,
    }
    prev = json.loads(OUT.read_text(encoding="utf-8")) if OUT.exists() else None
    changed = prev is None or any(prev.get(k) != data[k] for k in ("official", "unmatched", "notes"))
    if not check:
        OUT.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    for d in diffs:
        print(f"アプリのデータと違う: {d['id']} アプリ={d['app']} 公式={d['official']}")
    for n in notes:
        print(f"公式の注記: {n['park']} {n['name']} — {n['note']}")
    for u in unmatched:
        print(f"アプリにない（名前が合わない）: {u}")
    print(json.dumps({"ok": True, "diffs": diffs, "unmatched": unmatched, "changed": changed, "path": "public/ll.json"}, ensure_ascii=False))


if __name__ == "__main__":
    main()
