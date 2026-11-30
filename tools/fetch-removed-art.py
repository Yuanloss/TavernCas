import json, os, io
import urllib.request, urllib.error
from concurrent.futures import ThreadPoolExecutor
from PIL import Image

OUT = r"S:\TavernCas\data\images"
rows = json.load(open(r"S:\TavernCas\data\meta\removed-index.json", encoding="utf-8"))
UA = {"User-Agent": "TavernCas/0.1 (local card library)"}
ZH = "https://hearthstone.wiki.gg/zh/images/"
EN = "https://hearthstone.wiki.gg/images/"

def get(url):
    req = urllib.request.Request(url, headers=UA)
    with urllib.request.urlopen(req, timeout=30) as r:
        return r.read()

def job(row):
    hs, dbf = row.get("hsId"), row.get("dbfId")
    if not hs or not dbf:
        return "no-id"
    saved = 0
    for suffix, tag in [("_Battlegrounds.png", "-n"), ("_G_Battlegrounds.png", "-g")]:
        dst = os.path.join(OUT, str(dbf) + tag + ".webp")
        data = None
        for base in (ZH, EN):
            try:
                data = get(base + hs + suffix)
                break
            except urllib.error.HTTPError as e:
                if e.code != 404:
                    break
            except Exception:
                break
        if not data:
            continue
        try:
            im = Image.open(io.BytesIO(data)).convert("RGBA")
            im.thumbnail((700, 1000), Image.LANCZOS)
            im.save(dst, "WEBP", quality=82, method=2)
            saved += 1
        except Exception:
            pass
    return "ok" if saved else "miss"

if __name__ == "__main__":
    with ThreadPoolExecutor(max_workers=5) as ex:
        res = list(ex.map(job, rows))
    print("卡牌", sum(1 for r in res if r == "ok"), "/", len(rows), "| 失败", [rows[i]["name"] for i, r in enumerate(res) if r != "ok"][:8])
