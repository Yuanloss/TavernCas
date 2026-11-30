import os
from PIL import Image, ImageDraw

SRC = r"S:\TavernCas\dist\probe\tex_0.png"
OUT = r"S:\TavernCas\dist\icon.ico"
FAV = r"S:\TavernCas\web\favicon.ico"
PREVIEW = r"S:\TavernCas\dist\icon-preview.png"

def avatar(size):
    base = Image.open(SRC).convert("RGBA")
    # 聚焦鲍勃面部
    crop = base.crop((246, 84, 512, 350)).resize((size * 4, size * 4), Image.LANCZOS)
    S = crop.width
    mask = Image.new("L", (S, S), 0)
    ImageDraw.Draw(mask).rounded_rectangle([0, 0, S - 1, S - 1], radius=int(S * 0.24), fill=255)
    out = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    out.paste(crop, (0, 0), mask)
    # 金色描边
    ring = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    ImageDraw.Draw(ring).rounded_rectangle(
        [int(S * 0.012), int(S * 0.012), S - int(S * 0.012), S - int(S * 0.012)],
        radius=int(S * 0.235), outline=(232, 178, 58, 255), width=max(2, int(S * 0.018)))
    out.alpha_composite(ring)
    return out.resize((size, size), Image.LANCZOS)

sizes = [256, 128, 64, 48, 32, 24, 16]
imgs = [avatar(s) for s in sizes]
imgs[0].save(OUT, format="ICO", sizes=[(s, s) for s in sizes], append_images=imgs[1:])
imgs[0].save(FAV, format="ICO", sizes=[(s, s) for s in sizes], append_images=imgs[1:])
imgs[1].save(PREVIEW)
print("icon ok", os.path.getsize(OUT))
