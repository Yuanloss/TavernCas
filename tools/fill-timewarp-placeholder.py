import json, os
from PIL import Image, ImageDraw, ImageFont

POOL = r"S:\TavernCas\data\meta\pool-index.json"
IMG_DIR = r"S:\TavernCas\data\images"
COMMUNITY = r"S:\TavernCas\data\meta\community-37.2.json"

pool = json.load(open(POOL, encoding="utf-8"))
community = json.load(open(COMMUNITY, encoding="utf-8"))

all_tw_names = []
for s in community["sections"]:
    if "时空扭曲" in s["title"]:
        all_tw_names += list(s.get("names") or [])
have = {r["name"] for r in pool.get("timewarp", [])}
missing = [n for n in dict.fromkeys(all_tw_names) if n not in have]
print("时空扭曲总条目", len(dict.fromkeys(all_tw_names)), "已匹配", len(have), "缺", len(missing))

# 生成统一占位图（600x840，酒馆暗底 + 角标）
W, H = 600, 840
img = Image.new("RGB", (W, H), (26, 22, 18))
d = ImageDraw.Draw(img)
for y in range(H):  # 竖向渐变
    t = y / H
    d.line([(0, y), (W, y)], fill=(int(26 + 22 * t), int(22 + 16 * t), int(18 + 10 * t)))
d.rectangle([10, 10, W - 11, H - 11], outline=(120, 92, 48), width=4)
def font(size):
    for p in (r"C:\Windows\Fonts\msyh.ttc", r"C:\Windows\Fonts\msyhbd.ttc", r"C:\Windows\Fonts\simhei.ttf"):
        if os.path.exists(p):
            try:
                return ImageFont.truetype(p, size)
            except Exception:
                continue
    return ImageFont.load_default()
f1 = font(46); f2 = font(26)
def center(text, y, fnt, fill):
    box = d.textbbox((0, 0), text, font=fnt)
    d.text(((W - (box[2] - box[0])) / 2, y), text, font=fnt, fill=fill)
center("时空扭曲", 300, f1, (232, 205, 150))
center("数据待补", 380, f2, (170, 140, 100))
center("37.2", 440, f2, (120, 100, 72))
tmp = os.path.join(IMG_DIR, "_placeholder_src.png")
img.save(tmp)

# 每个缺失条目分配一个稳定 id 并写入占位图
rows = pool.get("timewarp", [])
next_id = 900001
for name in missing:
    dbf = next_id
    next_id += 1
    rows.append({
        "pool": "timewarp",
        "name": name,
        "hsId": "",
        "dbfId": dbf,
        "type": "BATTLEGROUND_SPELL" if name.endswith("之力") else "MINION",
        "tier": None,
        "text": "",
        "attack": None,
        "health": None,
        "placeholder": True,
    })
    src = Image.open(tmp).convert("RGBA")
    src.save(os.path.join(IMG_DIR, str(dbf) + "-n.webp"), "WEBP", quality=80, method=2)

pool["timewarp"] = rows
json.dump(pool, open(POOL, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
os.remove(tmp)
print("补齐后时空扭曲", len(rows), "条（其中占位", len(missing), "条）")
print("示例", rows[-len(missing):][:3])
