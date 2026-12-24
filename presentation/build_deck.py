#!/usr/bin/env python3
"""
build_deck.py — DAWRA TN 14-slide pitch deck (16:9, .pptx).

Design contract (deliberate, documented):
  - Brand: the app's own navy / teal system — this deck and the product
    must read as one thing.
  - Type: Bahnschrift SemiBold Condensed (display) · Segoe UI (body) ·
    Cascadia Mono (eyebrows, data, status) — all locally installed, none
    of the stock "AI deck" defaults.
  - Layout: editorial and asymmetric — no centred hero + card triads, no
    gradients, no emoji, no decorative 01/02/03. Tracked mono caps
    eyebrows are the carried-over product signature.
  - Honesty: every figure is labelled with its source (workspace
    database / held-out evaluation). No invented market sizes,
    prices, ROI or quotes.

Usage:  python build_deck.py     → presentation/DAWRA_TN_Pitch_Deck.pptx
"""
import os
from pptx import Presentation
from pptx.util import Inches, Pt, Emu
from pptx.dml.color import RGBColor
from pptx.enum.text import PP_ALIGN, MSO_ANCHOR, MSO_AUTO_SIZE
from pptx.enum.shapes import MSO_SHAPE
from pptx.oxml.ns import qn

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
SHOTS = os.path.join(ROOT, "screenshots")
OUT_DIR = os.path.join(ROOT, "presentation")
OUT = os.path.join(OUT_DIR, "DAWRA_TN_Pitch_Deck.pptx")

# ── palette (mirrors frontend/src/styles/main.css) ──────────────────────────
NAVY900 = RGBColor(0x07, 0x1A, 0x33)
NAVY800 = RGBColor(0x0B, 0x25, 0x45)
NAVY700 = RGBColor(0x12, 0x3A, 0x63)
NAVY600 = RGBColor(0x1B, 0x4F, 0x7E)
TEAL600 = RGBColor(0x0D, 0x94, 0x88)
TEAL500 = RGBColor(0x0E, 0xA5, 0xA4)
TEAL400 = RGBColor(0x2D, 0xD4, 0xBF)
TEAL50 = RGBColor(0xF0, 0xFD, 0xFA)
BG = RGBColor(0xF4, 0xF7, 0xFB)
SURFACE = RGBColor(0xFF, 0xFF, 0xFF)
BORDER = RGBColor(0xE4, 0xEA, 0xF2)
BORDER_STRONG = RGBColor(0xD3, 0xDC, 0xE9)
TEXT = RGBColor(0x0F, 0x17, 0x2A)
TEXT2 = RGBColor(0x47, 0x55, 0x69)
TEXT3 = RGBColor(0x7C, 0x8A, 0xA0)
ON_DARK = RGBColor(0xE8, 0xF0, 0xF8)
ON_DARK2 = RGBColor(0xB9, 0xCB, 0xE2)
ON_DARK3 = RGBColor(0x7E, 0x99, 0xBC)
GREEN = RGBColor(0x16, 0xA3, 0x4A)
AMBER = RGBColor(0xD9, 0x77, 0x06)
RED = RGBColor(0xDC, 0x26, 0x26)
WHITE = RGBColor(0xFF, 0xFF, 0xFF)

# ── type ────────────────────────────────────────────────────────────────────
F_DISP = "Bahnschrift SemiBold Condensed"
F_DISP2 = "Bahnschrift SemiBold"
F_BODY = "Segoe UI"
F_BODY_L = "Segoe UI Light"
F_BODY_SB = "Segoe UI Semibold"
F_MONO = "Cascadia Mono"

SW, SH = 13.333, 7.5
MX = 0.72          # page margin
TOTAL = 14


# ── primitives ──────────────────────────────────────────────────────────────
def new_slide(prs, dark=NAVY900):
    s = prs.slides.add_slide(prs.slide_layouts[6])  # blank
    bg = s.shapes.add_shape(MSO_SHAPE.RECTANGLE, 0, 0,
                            prs.slide_width, prs.slide_height)
    bg.fill.solid()
    bg.fill.fore_color.rgb = dark if dark else BG
    bg.line.fill.background()
    bg.shadow.inherit = False
    return s


def rect(s, x, y, w, h, fill=None, line=None, lw=0.75, rounded=False,
         radius=0.12):
    shp = s.shapes.add_shape(
        MSO_SHAPE.ROUNDED_RECTANGLE if rounded else MSO_SHAPE.RECTANGLE,
        Inches(x), Inches(y), Inches(w), Inches(h))
    if rounded:
        try:
            shp.adjustments[0] = radius
        except Exception:
            pass
    if fill is None:
        shp.fill.background()
    else:
        shp.fill.solid()
        shp.fill.fore_color.rgb = fill
    if line is None:
        shp.line.fill.background()
    else:
        shp.line.color.rgb = line
        shp.line.width = Pt(lw)
    shp.shadow.inherit = False
    return shp


def hline(s, x, y, w, color=BORDER, weight=0.75):
    ln = s.shapes.add_connector(1, Inches(x), Inches(y),
                                Inches(x + w), Inches(y))
    ln.line.color.rgb = color
    ln.line.width = Pt(weight)
    ln.shadow.inherit = False
    return ln


def vline(s, x, y, h, color=BORDER, weight=0.75):
    ln = s.shapes.add_connector(1, Inches(x), Inches(y),
                                Inches(x), Inches(y + h))
    ln.line.color.rgb = color
    ln.line.width = Pt(weight)
    ln.shadow.inherit = False
    return ln


def tbox(s, x, y, w, h, anchor=MSO_ANCHOR.TOP):
    tb = s.shapes.add_textbox(Inches(x), Inches(y), Inches(w), Inches(h))
    tf = tb.text_frame
    tf.word_wrap = True
    tf.auto_size = MSO_AUTO_SIZE.NONE
    tf.margin_left = tf.margin_right = tf.margin_top = tf.margin_bottom = 0
    tf.vertical_anchor = anchor
    return tf


def para(tf, first=False, align=PP_ALIGN.LEFT, before=0, after=0,
         spacing=None, rtl=False):
    p = tf.paragraphs[0] if first else tf.add_paragraph()
    p.alignment = align
    if before:
        p.space_before = Pt(before)
    if after:
        p.space_after = Pt(after)
    if spacing:
        p.line_spacing = spacing
    if rtl:
        p._pPr.set("rtl", "1")
    return p


def run(p, text, font=F_BODY, size=14, color=TEXT, bold=False,
        tracking=None, cs=None):
    r = p.add_run()
    r.text = text
    f = r.font
    f.name = font
    f.size = Pt(size)
    f.bold = bold
    f.color.rgb = color
    rPr = r._r.get_or_add_rPr()
    if tracking is not None:            # letter-spacing in 1/100 pt
        rPr.set("spc", str(int(tracking * 100)))
    if cs or font in (F_MONO,):         # complex-script face (Arabic etc.)
        el = rPr.find(qn("a:cs"))
        if el is None:
            el = rPr.makeelement(qn("a:cs"), {})
            rPr.append(el)
        el.set("typeface", cs or font)
    return r


def text(s, x, y, w, h, blocks, anchor=MSO_ANCHOR.TOP):
    """blocks: list of dicts → paragraphs.
    {t, font, size, color, bold, tracking, align, before, after, spacing, rtl}
    or {runs: [(t, kwargs), ...], ...} for mixed formatting."""
    tf = tbox(s, x, y, w, h, anchor)
    for i, b in enumerate(blocks):
        p = para(tf, first=(i == 0), align=b.get("align", PP_ALIGN.LEFT),
                 before=b.get("before", 0), after=b.get("after", 0),
                 spacing=b.get("spacing"), rtl=b.get("rtl", False))
        if "runs" in b:
            for t, kw in b["runs"]:
                run(p, t, **kw)
        else:
            run(p, b.get("t", ""), font=b.get("font", F_BODY),
                size=b.get("size", 14), color=b.get("color", TEXT),
                bold=b.get("bold", False), tracking=b.get("tracking"),
                cs=b.get("cs"))
    return tf


def eyebrow(s, x, y, t, color=TEAL600, w=7.0, size=10.5, tracking=2.2):
    return text(s, x, y, w, 0.26, [dict(t=t.upper(), font=F_MONO,
                                        size=size, color=color,
                                        tracking=tracking)])


def headline(s, x, y, w, h, t, color=NAVY800, size=36, spacing=0.96):
    return text(s, x, y, w, h, [dict(t=t, font=F_DISP, size=size,
                                     color=color, spacing=spacing)])


def chrome(s, n, dark=False):
    c = ON_DARK3 if dark else TEXT3
    text(s, MX, SH - 0.46, 3.0, 0.24,
         [dict(t="DAWRA TN", font=F_MONO, size=8.5, color=c, tracking=1.6)])
    text(s, SW - MX - 2.0, SH - 0.46, 2.0, 0.24,
         [dict(t=f"{n:02d} / {TOTAL}", font=F_MONO, size=8.5, color=c,
               tracking=1.6, align=PP_ALIGN.RIGHT)])


def picture(s, name, x, y, w, frame=BORDER):
    """Insert a screenshot at width w (16:9 source) with a hairline frame."""
    path = os.path.join(SHOTS, name)
    pic = s.shapes.add_picture(path, Inches(x), Inches(y), width=Inches(w))
    h = w * 1800 / 3200
    if frame is not None:
        fr = rect(s, x, y, w, h, fill=None, line=frame, lw=1.0)
        fr.shadow.inherit = False
    return h


def gallery_cell(s, name, label, x, y, w, cap_h=0.36):
    """One screenshot + caption strip for the complete product tour."""
    h = picture(s, name, x, y, w)
    caption_bar(s, x, y + h - cap_h, w, label, h=cap_h)


def caption_bar(s, x, y, w, t, h=0.44):
    """Solid navy caption strip pinned to the bottom of a screenshot."""
    rect(s, x, y, w, h, fill=NAVY800)
    text(s, x + 0.14, y + 0.055, w - 0.28, h - 0.11,
         [dict(t=t, font=F_MONO, size=8.5, color=ON_DARK, tracking=1.1,
               spacing=1.12)], anchor=MSO_ANCHOR.MIDDLE)


# ═══════════════════════════════════════════════════════════════════════════
def build():
    prs = Presentation()
    prs.slide_width = Emu(12192000)     # 13.333 in — exact 16:9
    prs.slide_height = Emu(6858000)      # 7.5 in

    # ── 01 · OPENING ───────────────────────────────────────────────────────
    s = new_slide(prs, NAVY900)
    rect(s, 8.72, 0, SW - 8.72, SH, fill=NAVY800)
    vline(s, 8.72, 0.6, SH - 1.2, NAVY700, 1.0)

    text(s, 0.9, 1.28, 7.4, 0.3,
         [dict(t="GRAND TUNIS · DELIVERY INTELLIGENCE", font=F_MONO,
               size=11, color=TEAL400, tracking=2.6)])
    text(s, 0.86, 1.66, 7.6, 1.5,
         [dict(t="DAWRA TN", font=F_DISP, size=92, color=WHITE,
               spacing=0.92)])
    text(s, 0.9, 3.14, 7.0, 0.5,
         [dict(t="دَوْرة تونس", font=F_BODY, size=25, color=TEAL400,
               rtl=True)])
    hline(s, 0.9, 3.86, 2.3, TEAL500, 2.5)
    text(s, 0.9, 4.12, 7.3, 0.5,
         [dict(t="Smarter Routes. Faster Deliveries. Better Business.",
               font=F_BODY_L, size=21, color=ON_DARK)])
    text(s, 0.9, 4.86, 6.9, 1.0,
         [dict(t="AI-powered delivery optimisation for Tunisian SMBs — "
                 "delay prediction, route sequencing and live tracking "
                 "in one workspace.", font=F_BODY, size=13.5,
               color=ON_DARK2, spacing=1.42)])
    text(s, 0.9, 6.62, 7.0, 0.3,
         [dict(t="TEAM PRESENTATION · DECEMBER 2026", font=F_MONO,
               size=9.5, color=ON_DARK3, tracking=2.0)])

    stats = [("9", "APPLICATION MODULES"),
             ("4", "PROJECT PITSTOPS"),
             ("2–3", "STOPS PER OPTIMISED RUN")]
    yy = 1.75
    for i, (num, lab) in enumerate(stats):
        text(s, 9.15, yy, 3.4, 0.75,
             [dict(t=num, font=F_DISP, size=46, color=TEAL400)])
        text(s, 9.18, yy + 0.78, 3.4, 0.5,
             [dict(t=lab, font=F_MONO, size=9.5, color=ON_DARK2,
                   tracking=1.8, spacing=1.3)])
        if i < 2:
            hline(s, 9.15, yy + 1.42, 3.0, NAVY700, 1.0)
        yy += 1.72

    # ── 02 · PROBLEM ───────────────────────────────────────────────────────
    s = new_slide(prs, None)
    eyebrow(s, MX, 0.62, "The problem")
    headline(s, MX, 0.98, 10.6, 1.4,
             "Deliveries are planned in heads, on paper and in group chats.",
             size=37)

    pains = [
        ("A", "Routes built from memory",
         "The dispatcher sequences stops by experience. The same ten "
         "deliveries cost different fuel every day — and nobody can "
         "explain why."),
        ("B", "Lateness surfaces too late",
         "A delay is discovered when the customer calls, not while it "
         "is still avoidable by re-sequencing the run."),
        ("C", "Data accumulates, never feeds back",
         "Delivered and delayed records pile up in spreadsheets. "
         "Tomorrow's plan is built without them."),
    ]
    yy = 2.62
    for letter, head, body in pains:
        hline(s, MX, yy, 7.35, BORDER, 1.0)
        text(s, MX, yy + 0.2, 0.5, 0.3,
             [dict(t=letter, font=F_MONO, size=13, color=TEAL600,
                   bold=True)])
        text(s, MX + 0.52, yy + 0.16, 6.7, 0.36,
             [dict(t=head, font=F_DISP2, size=17.5, color=NAVY800)])
        text(s, MX + 0.52, yy + 0.58, 6.75, 0.85,
             [dict(t=body, font=F_BODY, size=12.5, color=TEXT2,
                   spacing=1.32)])
        yy += 1.42

    # right — sourced from the in-app journey record
    rect(s, 8.5, 2.62, 4.1, 3.4, fill=SURFACE, line=BORDER, lw=1.0)
    eyebrow(s, 8.78, 2.92, "Verified in pitstop 1", w=3.6)
    text(s, 8.78, 3.3, 3.55, 2.0,
         [dict(t="The problem statement and its verification criteria "
                 "were agreed before any code was written.",
               font=F_BODY, size=13, color=TEXT, spacing=1.38, after=8),
          dict(t="Pitstop 1 closed 10 of 10 recorded items — objective, "
                 "activities, deliverables, validation and evidence.",
               font=F_BODY, size=12, color=TEXT2, spacing=1.34)])
    hline(s, 8.78, 5.42, 3.55, BORDER, 1.0)
    text(s, 8.78, 5.56, 3.55, 0.4,
         [dict(t="SOURCE: DAWRA DEVELOPMENT JOURNEY\nPITSTOP 1 · 10/10 ITEMS",
               font=F_MONO, size=8.5, color=TEXT3, tracking=1.2,
               spacing=1.3)])
    chrome(s, 2)

    # ── 03 · WHY IT MATTERS ────────────────────────────────────────────────
    s = new_slide(prs, NAVY800)
    eyebrow(s, MX, 0.62, "Why it matters", color=TEAL400)
    headline(s, MX, 0.98, 11.4, 1.3,
             "Every avoidable delay is paid three times: fuel, service, "
             "trust.", color=WHITE, size=36)

    costs = [
        ("FUEL", "Detours, idling and repeat attempts burn distance that "
                 "a sequenced route would have avoided."),
        ("SERVICE", "Failed attempts and refunds hit the margin once — "
                    "then again when the replacement goes out."),
        ("RETENTION", "Repeated lateness is what customers remember, and "
                      "what they switch courier over."),
    ]
    yy = 2.62
    for lab, body in costs:
        hline(s, MX, yy, 11.9, NAVY700, 1.0)
        text(s, MX, yy + 0.24, 2.5, 0.35,
             [dict(t=lab, font=F_MONO, size=13, color=TEAL400,
                   tracking=2.4)])
        text(s, MX + 2.7, yy + 0.18, 9.0, 0.7,
             [dict(t=body, font=F_BODY, size=14, color=ON_DARK,
                   spacing=1.3)])
        yy += 1.06

    # labelled workspace evidence
    rect(s, MX, 5.96, 11.9, 1.02, fill=NAVY900, line=NAVY700, lw=1.0)
    text(s, MX + 0.26, 6.1, 3.6, 0.6,
         [dict(t="WORKSPACE SNAPSHOT", font=F_MONO, size=9.5,
               color=TEAL400, tracking=1.8, after=3),
          dict(t="computed live from the workspace database", font=F_BODY,
               size=10, color=ON_DARK3)])
    demos = [("260", "orders"), ("24", "delayed (9.2%)"),
             ("7", "high-risk flagged"), ("90%", "on-time")]
    xx = 4.7
    for num, lab in demos:
        text(s, xx, 6.12, 2.1, 0.4,
             [dict(t=num, font=F_DISP2, size=21, color=WHITE)])
        text(s, xx, 6.5, 2.1, 0.3,
             [dict(t=lab, font=F_MONO, size=8.5, color=ON_DARK2,
                   tracking=1.0)])
        xx += 2.0
    chrome(s, 3, dark=True)

    # ── 04 · SOLUTION ──────────────────────────────────────────────────────
    s = new_slide(prs, None)
    eyebrow(s, MX, 0.62, "The solution")
    headline(s, MX, 0.98, 11.6, 1.3,
             "One workspace: predict the risk, optimise the route, track "
             "the delivery.", size=35)

    modules = [
        ("M1", "Authentication & roles"), ("M2", "Dashboard"),
        ("M3", "Order management"), ("M4", "AI delay prediction"),
        ("M5", "Route optimiser"), ("M6", "Delivery scheduling"),
        ("M7", "Live tracking"), ("M8", "Historical data"),
        ("M9", "Analytics"),
    ]
    cw, ch, gx, gy = 2.4, 0.68, 0.17, 0.2
    x0, y0 = MX, 2.62
    for i, (code, lab) in enumerate(modules):
        cx = x0 + (i % 3) * (cw + gx)
        cy = y0 + (i // 3) * (ch + gy)
        rect(s, cx, cy, cw, ch, fill=SURFACE, line=BORDER, lw=1.0,
             rounded=True, radius=0.16)
        text(s, cx + 0.16, cy + 0.1, 0.5, 0.24,
             [dict(t=code, font=F_MONO, size=8.5, color=TEAL600,
                   tracking=1.0)])
        text(s, cx + 0.16, cy + 0.33, cw - 0.3, 0.28,
             [dict(t=lab, font=F_BODY_SB, size=11.5, color=NAVY800)])
    text(s, MX, 5.42, 7.6, 0.7,
         [dict(t="Role-based access — admin, manager and operator. Every "
                 "action is attributed to a user, every prediction to a "
                 "model version.", font=F_BODY, size=12, color=TEXT2,
               spacing=1.34)])

    vline(s, 8.5, 2.62, 3.7, BORDER, 1.0)
    eyebrow(s, 8.8, 2.66, "Under the hood", w=3.8)
    stack = [("FRONTEND", "Vue 3 · Vite · Pinia · Chart.js"),
             ("API", "Node.js · Fastify · JWT roles"),
             ("DATA", "SQLite — 15 tables"),
             ("ML", "Python · scikit-learn · Flask"),
             ("MAPS", "Google Maps, or labelled demo mode")]
    yy = 3.06
    for k, v in stack:
        text(s, 8.8, yy, 1.3, 0.26,
             [dict(t=k, font=F_MONO, size=9, color=TEAL600, tracking=1.4)])
        text(s, 8.8, yy + 0.24, 3.7, 0.3,
             [dict(t=v, font=F_BODY, size=12, color=TEXT)])
        yy += 0.64
    text(s, 8.8, yy + 0.08, 3.7, 0.6,
         [dict(t="No Maps key? The app says so on screen — it never "
                 "pretends.", font=F_BODY, size=11, color=TEXT3,
               spacing=1.3)])
    chrome(s, 4)

    # ── 05 · HOW IT WORKS ──────────────────────────────────────────────────
    s = new_slide(prs, None)
    eyebrow(s, MX, 0.62, "How it works")
    headline(s, MX, 0.98, 11.0, 1.0,
             "Five steps from order to proof of delivery.", size=36)

    steps = [
        ("01", "ORDERS", "Capture stops, promise windows and districts "
                         "from one list."),
        ("02", "AI RISK", "Every order gets a delay probability — and "
                          "the reasons behind it."),
        ("03", "OPTIMISE", "Pick 2–3 stops; exact brute force finds "
                           "the shortest order."),
        ("04", "SCHEDULE", "Assign runs to operators with load and "
                           "capacity visible."),
        ("05", "TRACK", "Follow the run, record events, keep the audit "
                        "trail."),
    ]
    sw_, gap = 2.18, 0.31
    x = MX
    y = 2.66
    for i, (num, title, body) in enumerate(steps):
        hline(s, x, y, sw_, NAVY800, 2.0)
        text(s, x, y + 0.18, sw_, 0.3,
             [dict(t=num, font=F_MONO, size=11, color=TEAL600,
                   tracking=1.6)])
        text(s, x, y + 0.5, sw_, 0.36,
             [dict(t=title, font=F_DISP2, size=17, color=NAVY800)])
        text(s, x, y + 0.94, sw_, 1.2,
             [dict(t=body, font=F_BODY, size=11.5, color=TEXT2,
                   spacing=1.32)])
        if i < 4:
            ar = s.shapes.add_shape(MSO_SHAPE.ISOSCELES_TRIANGLE,
                                    Inches(x + sw_ + 0.08),
                                    Inches(y + 0.52), Inches(0.15),
                                    Inches(0.17))
            ar.rotation = 90
            ar.fill.solid()
            ar.fill.fore_color.rgb = TEAL500
            ar.line.fill.background()
            ar.shadow.inherit = False
        x += sw_ + gap

    rect(s, 0, 5.7, SW, 1.16, fill=NAVY800)
    text(s, MX, 5.9, 7.6, 0.8,
         [dict(t="Two independent engines. The risk model never touches "
                 "sequencing — a wrong prediction cannot corrupt a route.",
               font=F_BODY, size=13.5, color=ON_DARK, spacing=1.3)])
    text(s, 8.7, 5.94, 3.9, 0.7,
         [dict(t="NEAREST-NEIGHBOUR → 2-OPT\nEXACT BRUTE FORCE (n ≤ 8)",
               font=F_MONO, size=10, color=TEAL400, tracking=1.4,
               spacing=1.4)])
    chrome(s, 5)

    # ── 06 · AI TECHNOLOGY ─────────────────────────────────────────────────
    s = new_slide(prs, NAVY900)
    eyebrow(s, MX, 0.62, "AI technology", color=TEAL400)
    headline(s, MX, 0.98, 11.8, 1.3,
             "A Random Forest that says why — and a fallback that never "
             "lies.", color=WHITE, size=35)

    # metrics panel
    rect(s, MX, 2.5, 4.35, 3.9, fill=NAVY800, line=NAVY700, lw=1.0)
    text(s, MX + 0.26, 2.72, 3.9, 0.3,
         [dict(t="HELD-OUT TEST · 121 ROWS", font=F_MONO, size=9.5,
               color=TEAL400, tracking=1.8)])
    metrics = [("ROC-AUC", "0.7945"), ("PR-AUC", "0.6648"),
               ("F1", "0.6813"), ("Accuracy", "0.7603"),
               ("Recall", "0.8158")]
    yy = 3.14
    for lab, val in metrics:
        text(s, MX + 0.26, yy, 2.2, 0.34,
             [dict(t=lab, font=F_BODY, size=13, color=ON_DARK2)])
        text(s, MX + 1.9, yy - 0.05, 2.2, 0.4,
             [dict(t=val, font=F_MONO, size=17, color=WHITE,
                   align=PP_ALIGN.RIGHT)])
        yy += 0.5
        if lab != "Recall":
            hline(s, MX + 0.26, yy - 0.08, 3.83, NAVY700, 0.75)
    text(s, MX + 0.26, yy + 0.06, 3.85, 0.6,
         [dict(t="chronological split, no shuffle · train 480 / test 121 "
                 "· 601-row dataset",
               font=F_MONO, size=8, color=ON_DARK3, spacing=1.35)])

    # what it learns from
    x2 = 5.5
    eyebrow(s, x2, 2.54, "What it learns from", color=TEAL400, w=3.4)
    text(s, x2, 2.9, 3.5, 1.1,
         [dict(t="55 engineered features: promise window, service type, "
                 "traffic level, district, distance, operator "
                 "experience, hour and weekday.",
               font=F_BODY, size=12.5, color=ON_DARK, spacing=1.36)])
    eyebrow(s, x2, 4.18, "Top signal", color=TEAL400, w=3.4)
    feats = [("service_type_express", 0.246), ("promise_gap_min", 0.240),
             ("traffic_level_high", 0.032)]
    yy = 4.56
    for name, v in feats:
        text(s, x2, yy, 2.3, 0.26,
             [dict(t=name, font=F_MONO, size=9.5, color=ON_DARK2)])
        text(s, x2 + 2.35, yy, 0.7, 0.26,
             [dict(t=f"{v:.3f}", font=F_MONO, size=9.5, color=TEAL400,
                   align=PP_ALIGN.RIGHT)])
        rect(s, x2, yy + 0.26, 3.05 * (v / 0.246), 0.07, fill=TEAL500)
        yy += 0.52

    # honesty column
    x3 = 9.5
    vline(s, 9.2, 2.5, 3.9, NAVY700, 1.0)
    eyebrow(s, x3, 2.54, "Explained, always", color=TEAL400, w=3.2)
    text(s, x3, 2.9, 3.1, 1.3,
         [dict(t="Each score ships with a linear-surrogate explanation "
                 "(fit R² = 0.98): which factors pushed the risk up, "
                 "which pulled it down.",
               font=F_BODY, size=12.5, color=ON_DARK, spacing=1.36)])
    eyebrow(s, x3, 4.4, "If the service is down", color=TEAL400, w=3.2)
    text(s, x3, 4.76, 3.1, 1.3,
         [dict(t="A labelled heuristic fallback (thresholds 0.35 / 0.65) "
                 "takes over — the UI always states which source "
                 "produced the number.",
               font=F_BODY, size=12.5, color=ON_DARK, spacing=1.36)])

    hline(s, MX, 6.7, 11.9, NAVY700, 1.0)
    text(s, MX, 6.84, 11.9, 0.3,
         [dict(t="DELIBERATELY SIMPLE — NO DEEP LEARNING, NO "
                 "HYPERPARAMETER SEARCH · TRAINED IN ~4.2 S SO IT CAN "
                 "BE RETRAINED ON NEW DATA",
               font=F_MONO, size=8.5, color=ON_DARK3, tracking=1.4)])
    chrome(s, 6, dark=True)

    # ── 07 · LIVE DEMO ─────────────────────────────────────────────────────
    s = new_slide(prs, None)
    eyebrow(s, MX, 0.62, "Live demo")
    headline(s, MX, 0.98, 11.5, 0.9,
             "The running product — real screenshots, not mockups.",
             size=33)

    h = picture(s, "02-dashboard.png", MX, 2.06, 7.4)
    caption_bar(s, MX, 2.06 + h - 0.44, 7.4,
                "DASHBOARD — 260 ORDERS · 90% ON-TIME · "
                "216.7 KM EST. SAVED")

    rx, rw = 8.5, 4.1
    h1 = picture(s, "04-optimizer-result.png", rx, 2.06, rw)
    caption_bar(s, rx, 2.06 + h1 - 0.44, rw,
                "OPTIMISER — 54.2 → 51.3 KM · 2.9 KM SAVED (5.4%) · "
                "EXACT BRUTE FORCE", h=0.52)
    y2 = 2.06 + h1 + 0.2
    h2 = picture(s, "05-ai-predictions.png", rx, y2, rw)
    caption_bar(s, rx, y2 + h2 - 0.52, rw,
                "AI PREDICTIONS — LIVE MODEL · ROC-AUC 0.795 ON "
                "HELD-OUT TEST", h=0.52)
    chrome(s, 7)

    # ── 08 · TARGET MARKET ─────────────────────────────────────────────────
    s = new_slide(prs, None)
    eyebrow(s, MX, 0.62, "Target market")
    headline(s, MX, 0.98, 11.6, 1.3,
             "Grand Tunis first: dense, same-day, 2–3 stop runs.",
             size=36)

    eyebrow(s, MX, 2.5, "Beachhead")
    text(s, MX, 2.86, 6.4, 1.1,
         [dict(t="Owner-operated delivery teams of 3–15 people across "
                 "Grand Tunis — the stop density that makes 2–3 stop "
                 "optimisation pay off immediately.",
               font=F_BODY, size=13.5, color=TEXT, spacing=1.38)])
    text(s, MX, 4.06, 6.4, 0.6,
         [dict(t="E-COMMERCE PARCELS · PHARMACIES · GROCERY ·\n"
                 "FLOWERS & GIFTS · AUTO PARTS",
               font=F_MONO, size=10, color=TEAL600, tracking=1.6,
               spacing=1.5)])
    text(s, MX, 4.86, 6.4, 0.8,
         [dict(t="Today they coordinate by phone and WhatsApp groups; "
                 "distance and delay are never measured, so nothing "
                 "improves month to month.",
               font=F_BODY, size=12.5, color=TEXT2, spacing=1.34)])

    rect(s, 7.7, 2.5, 4.9, 2.9, fill=SURFACE, line=BORDER, lw=1.0)
    eyebrow(s, 8.0, 2.78, "Why here first", w=4.2)
    whys = [
        ("Stop density", "short runs, many drops per kilometre"),
        ("Bilingual ops", "French and Arabic addresses and windows"),
        ("Same-day pressure", "promise windows measured in hours"),
    ]
    yy = 3.2
    for head, body in whys:
        rect(s, 8.0, yy + 0.07, 0.1, 0.1, fill=TEAL500)
        text(s, 8.24, yy, 4.1, 0.6,
             [dict(runs=[(head + " — ", dict(font=F_BODY_SB, size=12.5,
                                              color=NAVY800)),
                         (body, dict(font=F_BODY, size=12.5,
                                     color=TEXT2))], spacing=1.3)])
        yy += 0.72

    # expansion ladder
    ladder = ["GRAND TUNIS — PILOT", "OTHER CITIES", "SFAX · SOUSSE → MAGHREB"]
    x = MX
    for i, step in enumerate(ladder):
        w = [3.0, 2.5, 3.6][i]
        rect(s, x, 5.86, w, 0.56, fill=None, line=BORDER_STRONG, lw=1.0,
             rounded=True, radius=0.24)
        text(s, x, 5.97, w, 0.34,
             [dict(t=step, font=F_MONO, size=10, color=NAVY700,
                   tracking=1.4, align=PP_ALIGN.CENTER)])
        x += w
        if i < 2:
            ar = s.shapes.add_shape(MSO_SHAPE.ISOSCELES_TRIANGLE,
                                    Inches(x + 0.14), Inches(6.02),
                                    Inches(0.15), Inches(0.17))
            ar.rotation = 90
            ar.fill.solid()
            ar.fill.fore_color.rgb = TEAL500
            ar.line.fill.background()
            ar.shadow.inherit = False
            x += 0.5
    text(s, MX, 6.62, 11.9, 0.3,
         [dict(t="Expansion follows pilot demand — no market-size "
                 "figures are claimed without primary data.",
               font=F_BODY, size=10.5, color=TEXT3)])
    chrome(s, 8)

    # ── 09 · BUSINESS VALUE ────────────────────────────────────────────────
    s = new_slide(prs, NAVY800)
    eyebrow(s, MX, 0.62, "Business value", color=TEAL400)
    headline(s, MX, 0.98, 11.8, 1.3,
             "Value a customer can measure — and numbers we refuse to "
             "invent.", color=WHITE, size=35)

    values = [
        ("ROUTE", "Google Routes runs cut 5.4% of distance "
                  "(54.2 → 51.3 km) and 75.3 min of drive time — "
                  "shown as estimates, not a fuel bill."),
        ("RISK", "Every order shows low / 35–65% / high before "
                 "dispatch, so exceptions get attention first."),
        ("DISPATCH", "Sequencing replaces manual ordering; every run "
                     "shows before and after."),
        ("AUDIT", "Each prediction states its source — live model or "
                  "fallback. Nothing is silently guessed."),
    ]
    yy = 2.56
    for lab, body in values:
        hline(s, MX, yy, 6.9, NAVY700, 1.0)
        text(s, MX, yy + 0.2, 1.7, 0.3,
             [dict(t=lab, font=F_MONO, size=11.5, color=TEAL400,
                   tracking=2.0)])
        text(s, MX + 1.8, yy + 0.15, 5.05, 0.75,
             [dict(t=body, font=F_BODY, size=12.5, color=ON_DARK,
                   spacing=1.3)])
        yy += 1.0

    rect(s, 8.1, 2.56, 4.5, 4.0, fill=NAVY900, line=NAVY700, lw=1.0)
    eyebrow(s, 8.4, 2.84, "Revenue model — proposed", color=TEAL400,
            w=3.9, size=9.5)
    text(s, 8.4, 3.2, 3.9, 1.5,
         [dict(t="Monthly SaaS per workspace, tiered by active routes "
                 "and seats.", font=F_BODY, size=13, color=ON_DARK,
               spacing=1.38, after=8),
          dict(t="Pricing is deliberately not stated here — it is a "
                 "Pitstop 4 validation question, not a fact.",
               font=F_BODY, size=12, color=ON_DARK2, spacing=1.34)])
    hline(s, 8.4, 4.86, 3.9, NAVY700, 1.0)
    eyebrow(s, 8.4, 5.04, "What we will not claim", color=TEAL400,
            w=3.9, size=9.5)
    text(s, 8.4, 5.4, 3.9, 1.1,
         [dict(t="No fabricated ROI, no invented customer quotes, no "
                 "unverified savings. Every figure states its source and "
                 "methodology.",
               font=F_BODY, size=12, color=ON_DARK2, spacing=1.34)])
    chrome(s, 9, dark=True)

    # ── 10 · ROADMAP ───────────────────────────────────────────────────────
    s = new_slide(prs, None)
    eyebrow(s, MX, 0.62, "Roadmap")
    headline(s, MX, 0.98, 8.3, 1.5,
             "Four pitstops from problem statement to business-ready "
             "product.", size=33)
    hs = picture(s, "06-development-journey.png", 9.42, 0.6, 3.2,
                 frame=BORDER)
    caption_bar(s, 9.42, 0.6 + hs - 0.4, 3.2,
                "IN-APP: THE JOURNEY, TRACKED LIVE", h=0.4)

    ytl = 3.16
    hline(s, MX + 0.17, ytl, 11.5, BORDER_STRONG, 1.5)
    pitstops = [
        ("1", "PITSTOP 1 · COMPLETE", "Problem Definition & "
         "Verification", "Problem statement and verification criteria "
         "agreed — 10/10 items closed.", TEAL600, GREEN),
        ("2", "PITSTOP 2 · COMPLETE", "Problem Validation & AI "
         "Experimentation", "Dataset, EDA and model evaluation — "
         "ROC-AUC 0.7945 held out — 11/11 items.", TEAL600, GREEN),
        ("3", "PITSTOP 3 · IN PROGRESS", "Prototype Development",
         "Nine modules, working app, initial testing report — 6/12 "
         "items done.", AMBER, AMBER),
        ("4", "PITSTOP 4 · PLANNED", "Final Validation & Business "
         "Readiness", "Field validation, pricing and pilot readiness — "
         "0/10 items.", TEXT3, TEXT3),
    ]
    x = MX
    nw = 2.86
    for num, status, name, body, dot, scol in pitstops:
        c = s.shapes.add_shape(MSO_SHAPE.OVAL, Inches(x), Inches(ytl - 0.17),
                               Inches(0.34), Inches(0.34))
        c.fill.solid()
        c.fill.fore_color.rgb = dot
        c.line.color.rgb = WHITE
        c.line.width = Pt(2.0)
        c.shadow.inherit = False
        ctf = c.text_frame
        ctf.margin_left = ctf.margin_right = 0
        ctf.margin_top = ctf.margin_bottom = 0
        cp = ctf.paragraphs[0]
        cp.alignment = PP_ALIGN.CENTER
        run(cp, num, font=F_MONO, size=11, color=WHITE, bold=True)

        text(s, x, ytl + 0.34, nw, 0.26,
             [dict(t=status, font=F_MONO, size=8.5, color=scol,
                   tracking=1.2)])
        text(s, x, ytl + 0.64, nw - 0.2, 0.7,
             [dict(t=name, font=F_DISP2, size=15.5, color=NAVY800,
                   spacing=1.05)])
        text(s, x, ytl + 1.36, nw - 0.2, 1.0,
             [dict(t=body, font=F_BODY, size=11, color=TEXT2,
                   spacing=1.3)])
        x += nw + 0.1

    # overall progress
    text(s, MX, 5.42, 5.0, 0.3,
         [dict(t="OVERALL PROGRESS — 63%", font=F_MONO, size=10,
               color=NAVY700, tracking=1.8)])
    rect(s, MX, 5.76, 11.9, 0.16, fill=BORDER, rounded=True, radius=0.5)
    rect(s, MX, 5.76, 11.9 * 0.63, 0.16, fill=TEAL600, rounded=True,
         radius=0.5)

    eyebrow(s, MX, 6.22, "Next after the prototype", w=6.0)
    text(s, MX, 6.54, 7.6, 0.6,
         [dict(t="Google Maps key for live routing · a real Grand Tunis "
                 "pilot partner · driver-side mobile view.",
               font=F_BODY, size=12, color=TEXT2, spacing=1.3)])
    chrome(s, 10)

    # ── 11 · TEAM ──────────────────────────────────────────────────────────
    s = new_slide(prs, None)
    eyebrow(s, MX, 0.62, "The team")
    text(s, MX, 1.5, 4.2, 2.0,
         [dict(t="Five people,\none product.", font=F_DISP, size=44,
               color=NAVY800, spacing=0.98)])
    text(s, MX, 3.5, 4.0, 1.6,
         [dict(t="Built end-to-end across four pitstops — from problem "
                 "verification to a running platform with a trained "
                 "model.",
               font=F_BODY, size=13, color=TEXT2, spacing=1.4)])
    text(s, MX, 6.3, 4.2, 0.5,
         [dict(t="دَوْرة تونس", font=F_BODY, size=16, color=TEAL600,
               rtl=True)])

    team = [
        ("Mohamed Amine Klila", "PROJECT LEAD & FULL-STACK"),
        ("Bara Whibi", "AI / ML ENGINEER"),
        ("Eya Rbaii", "FRONTEND & UX"),
        ("Nour Mediouni", "BACKEND & DATA"),
        ("Yasmine Mejri", "QA & BUSINESS ANALYSIS"),
    ]
    x = 5.6
    w = 7.05
    yy = 1.32
    for i, (name, role) in enumerate(team):
        hline(s, x, yy, w, BORDER, 1.0)
        text(s, x, yy + 0.24, w, 0.5,
             [dict(t=name, font=F_DISP2, size=23, color=NAVY800)])
        text(s, x, yy + 0.72, w, 0.26,
             [dict(t=role, font=F_MONO, size=10, color=TEAL600,
                   tracking=1.8)])
        yy += 1.1
    hline(s, x, yy, w, BORDER, 1.0)
    chrome(s, 11)

    # ── 12 · PRODUCT TOUR (1/2) ────────────────────────────────────────────
    s = new_slide(prs, None)
    eyebrow(s, MX, 0.60, "Product tour · 1 / 2")
    headline(s, MX, 0.96, 11.9, 0.88,
             "Every page of the running product — access, dispatch and AI.",
             size=27)

    w4, g4, y1 = 2.72, 0.18, 1.94
    for i, (name, label) in enumerate([
        ("01-login.png", "SIGN IN"),
        ("13-register.png", "CREATE WORKSPACE"),
        ("02-dashboard.png", "DASHBOARD"),
        ("03-orders.png", "ORDERS"),
    ]):
        gallery_cell(s, name, label, MX + i * (w4 + g4), y1, w4)

    w3, g3, y2 = 3.78, 0.25, 3.78
    for i, (name, label) in enumerate([
        ("12-order-detail.png", "ORDER DETAIL"),
        ("04-optimizer-result.png", "ROUTE OPTIMIZER"),
        ("05-ai-predictions.png", "AI PREDICTIONS"),
    ]):
        gallery_cell(s, name, label, MX + i * (w3 + g3), y2, w3)

    text(s, MX, 6.22, 11.8, 0.26,
         [dict(t="13 PAGES · CAPTURED AT 1600 × 900 (2×) · DOM-VERIFIED · "
                 "0 CONSOLE ERRORS",
               font=F_MONO, size=9, color=TEXT3, tracking=1.4)])
    chrome(s, 12)

    # ── 13 · PRODUCT TOUR (2/2) ────────────────────────────────────────────
    s = new_slide(prs, None)
    eyebrow(s, MX, 0.60, "Product tour · 2 / 2")
    headline(s, MX, 0.96, 11.9, 0.88,
             "Operations, intelligence and methodology in one workspace.",
             size=27)

    for i, (name, label) in enumerate([
        ("08-schedule.png", "DELIVERY SCHEDULE"),
        ("09-tracking.png", "TRACKING"),
        ("10-historical-data.png", "HISTORICAL DATA"),
    ]):
        gallery_cell(s, name, label, MX + i * (w3 + g3), y1, w3)

    for i, (name, label) in enumerate([
        ("07-analytics.png", "ANALYTICS"),
        ("06-development-journey.png", "DEVELOPMENT JOURNEY"),
        ("11-settings.png", "SETTINGS"),
    ]):
        gallery_cell(s, name, label, MX + i * (w3 + g3), 4.30, w3)

    text(s, MX, 6.66, 11.8, 0.26,
         [dict(t="GOOGLE MAPS LIVE · LIVE AI MODEL · 76 API ENDPOINTS",
               font=F_MONO, size=9, color=TEXT3, tracking=1.4)])
    chrome(s, 13)

    # ── 14 · CLOSING ───────────────────────────────────────────────────────
    s = new_slide(prs, NAVY900)
    rect(s, 0, 0, 0.16, SH, fill=TEAL500)
    eyebrow(s, 1.0, 1.1, "Thank you", color=TEAL400)
    text(s, 0.96, 1.5, 11.6, 2.46,
         [dict(t="Smarter Routes.\nFaster Deliveries.\nBetter Business.",
               font=F_DISP, size=50, color=WHITE, spacing=0.98)])
    hline(s, 1.0, 4.06, 2.3, TEAL500, 2.5)
    text(s, 1.0, 4.3, 8.6, 0.8,
         [dict(t="DAWRA TN is ready to pilot with a Grand Tunis delivery "
                 "team — the app runs today with live Google Maps routing.",
               font=F_BODY, size=15, color=ON_DARK, spacing=1.38)])

    rect(s, 1.0, 5.3, 4.6, 1.4, fill=NAVY800, line=NAVY700, lw=1.0)
    text(s, 1.26, 5.5, 4.1, 0.3,
         [dict(t="TRY IT NOW", font=F_MONO, size=9.5, color=TEAL400,
               tracking=2.0)])
    text(s, 1.26, 5.84, 4.1, 0.7,
         [dict(t="127.0.0.1:4000 · admin@dawra.tn\npassword: Dawra@2026",
               font=F_MONO, size=11.5, color=WHITE, spacing=1.42)])

    text(s, 6.3, 5.3, 6.1, 1.5,
         [dict(t="HOW FIGURES ARE PRODUCED", font=F_MONO, size=9.5,
               color=TEAL400, tracking=2.0, after=6),
          dict(t="Dashboard and optimiser figures are computed live from "
                 "the workspace database and Google Routes API; model "
                 "metrics come from the held-out evaluation split. All "
                 "savings are estimates.",
               font=F_BODY, size=12, color=ON_DARK2, spacing=1.36)])
    text(s, 1.0, 6.96, 11.4, 0.3,
         [dict(t="KLILA · WHIBI · RBAII · MEDIOUNI · MEJRI",
               font=F_MONO, size=9.5, color=ON_DARK3, tracking=2.4)])
    chrome(s, 14, dark=True)

    os.makedirs(OUT_DIR, exist_ok=True)
    prs.save(OUT)
    print(f"saved {OUT}  ({len(prs.slides.__iter__.__self__._sldIdLst)} slides)")


if __name__ == "__main__":
    build()
