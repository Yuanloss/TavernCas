# -*- coding: utf-8 -*-
import json, io, re, os, html

HSBG_DIR = r"S:\TavernCas\网页数据\hsbg"
HTML = os.path.join(HSBG_DIR, "37.2 第15赛季：扭曲帝国 — 第15赛季 — 炉石传说酒馆战棋.html")
TXT = r"C:\Users\l2625\Desktop\时空扭曲酒馆.txt"

src = io.open(HTML, encoding="utf-8").read()

# --- 图：alt=卡名, 文件名=dbfId.webp ---
img_map = {}
for m in re.finditer(r'<img[^>]*>', src):
    tag = m.group(0)
    ma = re.search(r'alt="([^"]+)"', tag)
    ms = re.search(r'src="([^"]+)"', tag)
    if not ma or not ms:
        continue
    name = ma.group(1).strip()
    base = ms.group(1).split('/')[-1].split('?')[0]
    base = base.rsplit('.', 1)[0]
    if not name or not base:
        continue
    if base.isdigit():
        img_map.setdefault(name, int(base))
    else:
        img_map.setdefault(name, base)

# --- 正文 li：<li><strong>名</strong> — 等级 X — A/B<p>文本</p></li> ---
cards = {}
for m in re.finditer(r"<li>(.*?)</li>", src, re.S):
    block = m.group(1)
    nm = re.search(r"<strong>(.*?)</strong>", block)
    if not nm:
        continue
    name = re.sub(r"<[^>]+>", "", nm.group(1)).strip()
    plain = re.sub(r"<!-- -->", "", block)
    plain = re.sub(r"<[^>]+>", "", plain)
    plain = html.unescape(plain)
    plain = re.sub(r"\s+", " ", plain).strip()
    tier = None
    mt = re.search(r"等级 (\d+)", plain)
    if mt:
        tier = int(mt.group(1))
    atk = hp = None
    mst = re.search(r"(\d+)\s*/\s*(\d+)", plain)
    if mst:
        atk, hp = int(mst.group(1)), int(mst.group(2))
    tp = re.search(r"<p>(.*?)</p>", block, re.S)
    text = ""
    if tp:
        text = re.sub(r"<[^>]+>", "", tp.group(1))
        text = html.unescape(re.sub(r"<!-- -->", "", text))
        text = re.sub(r"\s+", " ", text).strip()
    if name and (tier or atk or text):
        cur = cards.get(name) or {}
        cards[name] = {
            "tier": tier if tier is not None else cur.get("tier"),
            "attack": atk if atk is not None else cur.get("attack"),
            "health": hp if hp is not None else cur.get("health"),
            "text": text or cur.get("text") or "",
        }

# --- 官方 txt ---
lines = [l.rstrip("\n") for l in io.open(TXT, encoding="utf-8")]
sections = {
    "从小型时空扭曲中移除": "small-removed", "小型时空扭曲新增": "small-new",
    "回归小型时空扭曲": "small-returning", "经过调整后的回归小型时空扭曲": "small-returning-changed",
    "从大型时空扭曲中移除": "big-removed", "大型时空扭曲新增": "big-new",
    "回归大型时空扭曲": "big-returning", "经过调整后的回归大型时空扭曲": "big-returning-changed",
    "大型时空扭曲新增2": "big-new",
}
txt_rows = []
cur_sec = None
i = 0
while i < len(lines):
    line = lines[i].strip()
    if not line:
        i += 1
        continue
    if line in sections:
        cur_sec = line
        i += 1
        continue
    if line in ("时空扭曲酒馆", "小型时空扭曲", "大型时空扭曲"):
        i += 1
        continue
    # 名字行：下一非空行是 [..] 开头
    j = i + 1
    while j < len(lines) and not lines[j].strip():
        j += 1
    detail = lines[j].strip() if j < len(lines) else ""
    if line.startswith("改动前：") or line.startswith("改动后："):
        if txt_rows:
            key = "before" if line.startswith("改动前：") else "after"
            txt_rows[-1][key] = line.split("：", 1)[1].strip()
        i += 1
        continue
    if True:
        cost = ""
        mc = re.match(r"^\[([^\]]+)\]\s*(.*)$", detail)
        body = detail
        if mc:
            cost = mc.group(1)
            body = mc.group(2)
        if not detail.startswith("["):
            txt_rows.append({"name": line, "section": cur_sec or "", "cost": "", "detail": ""})
            i += 1
            continue
        txt_rows.append({"name": line, "section": cur_sec or "", "cost": cost, "detail": body})
        i = j + 1
        continue
    i += 1

# --- 合并 ---
rows = []
for r in txt_rows:
    name = r["name"]
    hc = cards.get(name) or {}
    rows.append({
        "name": name,
        "section": r["section"],
        "size": "big" if "大型" in (r["section"] or "") else "small",
        "cost": r["cost"],
        "detail": r["detail"],
        "before": r.get("before", ""),
        "after": r.get("after", ""),
        "tier": hc.get("tier"),
        "attack": hc.get("attack"),
        "health": hc.get("health"),
        "text": hc.get("text") or r["detail"],
        "dbfId": img_map[name] if isinstance(img_map.get(name), int) else None,
        "hasImage": name in img_map,
        "imageFile": (str(img_map[name]) + ".webp") if isinstance(img_map.get(name), int) else (img_map.get(name) or ""),
        "source": "官方公告 txt + hsbg.cards 37.2",
    })

seen = set()
uniq = []
for r in rows:
    if r["name"] in seen:
        continue
    seen.add(r["name"])
    uniq.append(r)

out = {
    "patch": "37.2",
    "generatedAt": "manual-build",
    "source": ["C:\\Users\\l2625\\Desktop\\时空扭曲酒馆.txt", "S:\\TavernCas\\网页数据\\hsbg（hsbg.cards 37.2）"],
    "counts": {
        "total": len(uniq),
        "withImage": sum(1 for r in uniq if r["hasImage"]),
        "withTier": sum(1 for r in uniq if r["tier"]),
        "withStats": sum(1 for r in uniq if r["attack"] is not None),
        "withCost": sum(1 for r in uniq if r["cost"]),
    },
    "cards": uniq,
}
json.dump(out, io.open(r"S:\TavernCas\data\meta\timewarp-37.2.build.json", "w", encoding="utf-8"), ensure_ascii=False, indent=1)

from collections import Counter
print("txt 条目", len(txt_rows), "| 去重后", len(uniq))
print("HTML 卡名", len(cards), "| HTML 图片", len(img_map))
print("分区分布", Counter(r["section"] for r in uniq).most_common())
print("有图", out["counts"]["withImage"], "有等级", out["counts"]["withTier"], "有身材", out["counts"]["withStats"], "有费用", out["counts"]["withCost"])
print("无图样例", [r["name"] for r in uniq if not r["hasImage"]][:6])
print("无等级样例", [r["name"] for r in uniq if not r["tier"]][:6])
