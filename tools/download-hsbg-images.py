# -*- coding: utf-8 -*-
import json, io, os, re, urllib.request
from concurrent.futures import ThreadPoolExecutor

UA = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131.0"}
LIVE = "https://hsbg.cards/zh-cn/patch-notes/37.2"
BASE = "https://hsbg.cards"
IMG_DIR = r"S:\TavernCas\data\images"

req = urllib.request.Request(LIVE, headers=UA)
page = urllib.request.urlopen(req, timeout=60).read().decode("utf-8", "ignore")
print("页面长度", len(page))

m = {}
for tag in re.finditer(r"<img[^>]*>", page):
    t = tag.group(0)
    ma = re.search(r'alt="([^"]+)"', t)
    ms = re.search(r'src="([^"]+zh-cn-cards/[0-9]+\.webp)"', t)
    if ma and ms:
        m.setdefault(ma.group(1).strip(), ms.group(1))
print("页面 卡名->图", len(m))

pool_path = r"S:\TavernCas\data\meta\pool-index.json"
pool = json.load(io.open(pool_path, encoding="utf-8"))
rows = pool["timewarp"]

def fetch(name, rel):
    url = BASE + rel
    dbf = re.search(r"([0-9]+)\.webp$", rel).group(1)
    dst = os.path.join(IMG_DIR, dbf + "-n.webp")
    if os.path.exists(dst) and os.path.getsize(dst) > 2000:
        return (name, int(dbf), True, "cached")
    try:
        data = urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=40).read()
        io.open(dst, "wb").write(data)
        return (name, int(dbf), True, len(data))
    except Exception as e:
        return (name, None, False, str(e)[:40])

todo = []
for r in rows:
    nm = r["name"]
    if nm in m:
        todo.append((nm, m[nm]))
print("可下载", len(todo))

ok = 0
with ThreadPoolExecutor(max_workers=6) as ex:
    for name, dbf, good, info in ex.map(lambda a: fetch(*a), todo):
        if good:
            ok += 1
            for r in rows:
                if r["name"] == name:
                    r["dbfId"] = dbf
                    r["hasImage"] = True
print("下载成功", ok, "/", len(todo))

json.dump(pool, io.open(pool_path, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
print("最终有图", sum(1 for r in rows if r.get("hasImage")), "/", len(rows))
