"""verify_renders.py — pixel-check the PowerPoint-exported slide renders.

Confirms what PowerPoint actually drew: background tones, key coloured
regions (right stats panel, bottom band, progress bar), and that the
screenshot areas carry real image content instead of flat fill.
"""
import glob
import os
import sys
from PIL import Image

PREV = r"C:\Users\klila\dawra-tn\presentation\preview"
DARK = {1, 3, 6, 9, 14}
SW_IN, SH_IN = 13.333, 7.5
W, H = 1600, 900


def px(x_in, y_in):
    return int(x_in / SW_IN * W), int(y_in / SH_IN * H)


def region(im, x0, y0, x1, y1):
    a, b = px(x0, y0), px(x1, y1)
    return im.crop((a[0], a[1], b[0], b[1]))


def mean_rgb(im):
    small = im.resize((32, 32))
    pxs = list(small.getdata())
    n = len(pxs)
    return tuple(sum(c[i] for c in pxs) // n for i in range(3))


def close(c, target, tol=18):
    return all(abs(c[i] - target[i]) <= tol for i in range(3))


issues = []
files = sorted(glob.glob(os.path.join(PREV, "slide-*.png")))
if len(files) != 14:
    issues.append(f"expected 14 renders, found {len(files)}")

for f in files:
    idx = int(os.path.basename(f).split("-")[1].split(".")[0])
    im = Image.open(f).convert("RGB")
    if im.size != (W, H):
        issues.append(f"S{idx}: size {im.size} != {W}x{H}")
    g = im.convert("L")
    hist = g.histogram()
    luma = sum(i * c for i, c in enumerate(hist)) / sum(hist)
    dark = idx in DARK
    if dark and luma > 110:
        issues.append(f"S{idx}: expected dark, mean luma {luma:.0f}")
    if not dark and luma < 130:
        issues.append(f"S{idx}: expected light, mean luma {luma:.0f}")
    # not blank: luma spread
    var = g.resize((80, 45)).getdata()
    mean = sum(var) / len(var)
    spread = sum((v - mean) ** 2 for v in var) / len(var)
    if spread < 120:
        issues.append(f"S{idx}: looks blank (spread {spread:.0f})")

# targeted region checks
def check(name, cond):
    if not cond:
        issues.append(name)

im1 = Image.open(files[0]).convert("RGB")
check("S1 right stats panel not NAVY800",
      close(mean_rgb(region(im1, 9.0, 1.0, 13.0, 6.5)), (11, 37, 69), 14))
check("S1 left not NAVY900",
      close(mean_rgb(region(im1, 0.2, 0.2, 8.4, 7.3)), (7, 26, 51), 12))

im5 = Image.open(files[4]).convert("RGB")
check("S5 bottom band not NAVY800",
      close(mean_rgb(region(im5, 0.2, 5.9, 13.1, 6.7)), (11, 37, 69), 14))

im7 = Image.open(files[6]).convert("RGB")
left_img = region(im7, 1.0, 2.4, 7.8, 5.8)
colors = len(left_img.resize((160, 90)).getcolors(160 * 90) or [])
check(f"S7 dashboard screenshot area flat ({colors} colours)", colors > 800)
right_img = region(im7, 8.7, 2.3, 12.4, 4.1)
colors_r = len(right_img.resize((120, 60)).getcolors(120 * 60) or [])
check(f"S7 optimiser screenshot area flat ({colors_r} colours)",
      colors_r > 500)

im10 = Image.open(files[9]).convert("RGB")
bar_y0, bar_y1 = px(0, 5.79)[1], px(0, 5.89)[1]
teal_x1 = px(0.72 + 11.9 * 0.63, 0)[0]
bar = im10.crop((px(2.0, 0)[0], bar_y0, teal_x1 - 20, bar_y1))
check("S10 progress fill not teal",
      close(mean_rgb(bar), (13, 148, 136), 30))
rest = im10.crop((teal_x1 + 40, bar_y0, px(12.5, 0)[0], bar_y1))
check("S10 progress remainder not border grey",
      close(mean_rgb(rest), (228, 234, 242), 14))

if issues:
    print(f"{len(issues)} finding(s):")
    for i in issues:
        print("  -", i)
    sys.exit(1)
print("renders verified: tones, panels, screenshot areas, progress bar OK")
