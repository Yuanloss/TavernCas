import os
from PIL import Image

src = Image.open(r"S:\TavernCas\build\bob-src.jpg").convert("RGB")
cx, cy, side = 555, 545, 390
box = (cx - side // 2, cy - side // 2, cx + side // 2, cy + side // 2)
face = src.crop(box).convert("RGBA")
face.save(r"S:\TavernCas\build\bob-face.png")

sizes = [256, 128, 64, 48, 32, 24, 16]
face.save(r"S:\TavernCas\dist\icon.ico", format="ICO", sizes=[(s, s) for s in sizes])
face.resize((64, 64), Image.LANCZOS).save(r"S:\TavernCas\web\icon.png", "PNG")
face.resize((32, 32), Image.LANCZOS).save(r"S:\TavernCas\web\icon-32.png", "PNG")
face.resize((256, 256), Image.LANCZOS).save(r"S:\TavernCas\dist\icon-preview.png", "PNG")
face.resize((256, 256), Image.LANCZOS).save(r"S:\TavernCas\s-icoprev.png", "PNG")
print("crop box", box, "ico", os.path.getsize(r"S:\TavernCas\dist\icon.ico"))
