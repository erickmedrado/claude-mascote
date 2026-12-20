"""Gera as camadas do mascote (corpo sem olhos + 4 pernas) a partir do sprite original.

Uso: python tools/make_assets.py
Entrada : tools/sprite-original.png (1205x1305, fundo transparente)
Saída   : assets/body.png, assets/leg1..4.png, assets/layout.json, assets/icon.png
As coordenadas do layout.json ficam no sistema do sprite original (1205x1305).
"""
import json, os
from PIL import Image
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(HERE, "sprite-original.png")
OUT = os.path.join(HERE, "..", "assets")
os.makedirs(OUT, exist_ok=True)

img = Image.open(SRC).convert("RGBA")
a = np.array(img)

ORANGE = (253, 113, 35, 255)
# apaga os olhos (retângulos pretos 104x104) pintando com a cor do corpo
for x0, x1 in ((366, 484), (721, 839)):
    a[397:516, x0:x1] = ORANGE
img = Image.fromarray(a)

BODY = (48, 256, 1155, 906)          # x0, y0, x1, y1 (corpo + braços, sem pernas)
LEGS = [(211, 360), (387, 540), (666, 818), (842, 989)]
LEG_TOP, LEG_BOTTOM = 906, 1050
LEG_CROP_TOP = 866                    # pernas incluem 40 unidades "dentro" do corpo p/ girar sem abrir fresta
S = 0.5                               # escala dos arquivos gravados

def save(crop, name):
    w, h = crop.size
    crop.resize((round(w * S), round(h * S)), Image.LANCZOS).save(os.path.join(OUT, name))

save(img.crop(BODY), "body.png")
layout = {
    "assetScale": S,
    "body": {"x": BODY[0], "y": BODY[1], "w": BODY[2] - BODY[0], "h": BODY[3] - BODY[1]},
    "legs": [],
    # olhos: 3x3 "pixels" de ~34.7 unidades
    "eye": {"w": 104, "h": 104, "cy": 455.5, "cxLeft": 424.5, "cxRight": 779.5, "unit": 34.7},
    "feet": {"x": 600, "y": 1048},
}
for i, (x0, x1) in enumerate(LEGS, 1):
    save(img.crop((x0, LEG_CROP_TOP, x1, LEG_BOTTOM)), f"leg{i}.png")
    layout["legs"].append({"x": x0, "y": LEG_CROP_TOP, "w": x1 - x0, "h": LEG_BOTTOM - LEG_CROP_TOP, "pivotY": LEG_TOP})

with open(os.path.join(OUT, "layout.json"), "w") as f:
    json.dump(layout, f, indent=2)

# ícone (bandeja / ícone do app): sprite completo com olhos
full = Image.open(SRC).convert("RGBA").crop((40, 250, 1165, 1055))
side = max(full.size)
sq = Image.new("RGBA", (side, side), (0, 0, 0, 0))
sq.paste(full, ((side - full.width) // 2, (side - full.height) // 2))
sq.resize((256, 256), Image.LANCZOS).save(os.path.join(OUT, "icon.png"))
print("ok", layout["body"])
