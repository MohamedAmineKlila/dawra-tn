"""verify_screenshots.py — content check for deck captures without eyeballing.

For each PNG it reports:
  - dimensions
  - sidebar/panel width: first x where the image stops being dark (login page
    has a dark half-width panel, app pages only a ~16% sidebar)
  - green / teal / red pixel counts (KPI numbers, badges, buttons)

Expected signatures:
  01-login      dark panel up to ~50% width, teal button, no green KPIs
  02-dashboard  dark sidebar ~16%, green KPI + teal button
  03-orders     dark sidebar ~16%, strong green (216 delivered badge), amber
  04-optimizer  dark sidebar, teal/green result accents
  05-predictions dark sidebar, green "AI Live" + chart colors
  06-journey    dark sidebar, teal timeline accents
  07-analytics  dark sidebar, green KPI + multicolour charts
"""
import glob
import os
from PIL import Image

DARK_R, DARK_G, DARK_B = 60, 70, 95  # navy upper bound


def analyse(path):
    im = Image.open(path).convert("RGB")
    w, h = im.size
    px = im.load()

    # column brightness profile (sample rows for speed)
    step_y = max(1, h // 120)
    step_x = max(1, w // 320)
    cols = []
    for x in range(0, w, step_x):
        total = 0
        n = 0
        for y in range(0, h, step_y):
            r, g, b = px[x, y]
            total += (r + g + b) / 3
            n += 1
        cols.append(total / n)

    # dark panel width: first x where column brightness exceeds 150
    panel_pct = 0.0
    for i, br in enumerate(cols):
        if br > 150:
            panel_pct = (i * step_x) / w * 100
            break
    else:
        panel_pct = 100.0

    green = teal = red = amber = 0
    for y in range(0, h, step_y):
        for x in range(0, w, step_x):
            r, g, b = px[x, y]
            if g > 140 and r < 120 and b < 140 and g - r > 50 and g - b > 30:
                green += 1
            if b > 120 and g > 120 and r < 100 and abs(g - b) < 70:
                teal += 1
            if r > 170 and g < 110 and b < 110:
                red += 1
            if r > 190 and 120 < g < 190 and b < 100:
                amber += 1

    return w, h, panel_pct, green, teal, red, amber


for path in sorted(glob.glob(r"C:\Users\klila\dawra-tn\screenshots\0*.png")):
    w, h, panel, g, t, r, a = analyse(path)
    name = os.path.basename(path)
    print(f"{name:30s} {w}x{h}  dark-panel={panel:5.1f}%  green={g:5d} teal={t:5d} red={r:4d} amber={a:4d}")
