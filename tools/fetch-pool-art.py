import json, os, io
import urllib.request, urllib.error
from concurrent.futures import ThreadPoolExecutor
from PIL import Image

OUT = r"S:\TavernCas\data\images"
data = json.load(open(r"S:\TavernCas\data\meta\pool-index.json", encoding="utf-8"))
rows = data.get("timewarp", []) + data.get("buddy", [])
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
    dst = os.path.join(OUT, str(dbf) + "-n.webp")
    if os.path.exists(dst):
        return "cached"
    for suffix in ("_Battlegrounds.png", ".png", "_Battlegrounds_zhCN.png"):
        for base in (ZH, EN):
            try:
                data_bytes = get(base + hs + suffix)
            except urllib.error.HTTPError as e:
                if e.code == 404:
                    continue
                break
            except Exception:
                break
            try:
                im = Image.open(io.BytesIO(data_bytes)).convert("RGBA")
                im.thumbnail((700, 1000), Image.LANCZOS)
                im.save(dst, "WEBP", quality=82, method=2)
                return "ok"
            except Exception:
                break
    return "miss"

if __name__ == "__main__":
    with ThreadPoolExecutor(max_workers=5) as ex:
        res = list(ex.map(job, rows))
    ok = sum(1 for r in res if r in ("ok", "cached"))
    miss = [rows[i]["name"] for i, r in enumerate(res) if r == "miss"]
    print("池内卡图", ok, "/", len(rows), "| 缺", len(miss), miss[:8])
