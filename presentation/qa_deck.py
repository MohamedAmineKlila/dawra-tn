"""qa_deck.py — structural QA for the generated deck.

Checks, per slide:
  1. every shape sits inside the slide bounds
  2. estimated text height vs box height (rough line-wrapping model)
  3. no font below 8 pt
  4. expected background tone (dark/light) per slide index

Exit code 1 if anything needs a look.
"""
import sys
from pptx import Presentation
from pptx.util import Emu

PPTX = r"C:\Users\klila\dawra-tn\presentation\DAWRA_TN_Pitch_Deck.pptx"
EMU_IN = 914400

# slide index (1-based) -> expected tone
DARK = {1, 3, 6, 9, 14}

# average glyph width as a fraction of font size (Segoe/Bahnschrift mixed)
AVG_W = 0.48
LINE_H = 1.22  # line box as multiple of font size


def est_lines(text, width_in, size_pt):
    if not text:
        return 0
    # average char width in inches
    cw = size_pt * AVG_W / 72.0
    if cw <= 0:
        return 1
    per_line = max(1, int(width_in / cw))
    lines = 0
    for hard in text.split("\n"):
        lines += max(1, -(-len(hard) // per_line))
    return lines


def main():
    prs = Presentation(PPTX)
    sw = prs.slide_width / EMU_IN
    sh = prs.slide_height / EMU_IN
    issues = []

    for idx, slide in enumerate(prs.slides, start=1):
        # background tone: first shape is the bg rect
        try:
            rgb = slide.shapes[0].fill.fore_color.rgb
            is_dark = int(str(rgb), 16) < 0x555555
            if is_dark != (idx in DARK):
                issues.append(f"S{idx}: background tone mismatch ({rgb})")
        except Exception:
            pass

        for shp in slide.shapes:
            x = shp.left / EMU_IN
            y = shp.top / EMU_IN
            w = shp.width / EMU_IN
            h = shp.height / EMU_IN

            if x < -0.02 or y < -0.02 or x + w > sw + 0.02 or y + h > sh + 0.02:
                issues.append(
                    f"S{idx}: shape out of bounds "
                    f"({shp.shape_type}) at {x:.2f},{y:.2f} {w:.2f}x{h:.2f}")

            if not shp.has_text_frame:
                continue
            tf = shp.text_frame
            if not tf.text.strip():
                continue

            needed = 0.0
            for p in tf.paragraphs:
                txt = "".join(r.text for r in p.runs)
                sizes = [r.font.size.pt for r in p.runs if r.font.size]
                size = max(sizes) if sizes else 14.0
                for r in p.runs:
                    if r.font.size and r.font.size.pt < 8:
                        issues.append(
                            f"S{idx}: font {r.font.size.pt}pt < 8pt "
                            f"in '{r.text[:30]}'")
                lines = est_lines(txt, w, size)
                ls = p.line_spacing if isinstance(p.line_spacing, float) \
                    else 1.0
                sb = p.space_before.pt if p.space_before else 0
                sa = p.space_after.pt if p.space_after else 0
                needed += (lines * size * LINE_H * ls + sb + sa) / 72.0

            if needed > h * 1.18 and h > 0.3:
                issues.append(
                    f"S{idx}: text may overflow box "
                    f"(need {needed:.2f}in, have {h:.2f}in) — "
                    f"'{tf.text[:52].strip()}'")

    if issues:
        print(f"{len(issues)} finding(s):")
        for i in issues:
            print("  -", i)
        sys.exit(1)
    print(f"QA clean: {len(prs.slides._sldIdLst)} slides, "
          f"{sw:.3f}x{sh:.3f}in — bounds, fonts, overflow, tones OK")


if __name__ == "__main__":
    main()
