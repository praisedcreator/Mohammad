"""Rebuild the fictional, text-based PDF with ReportLab (optional developer dependency)."""
from reportlab.pdfgen.canvas import Canvas
from reportlab.lib.pagesizes import A4
from reportlab.lib.colors import HexColor
from review import CASES, ROOT

NAVY, BLUE, MUTED = "#122D43", "#007B78", "#526879"
PAGES = {"quote": "Accepted quote", "policy": "Issued policy", "evidence": "Supporting evidence"}


def write_sample(path, case):
    c = Canvas(str(path), pagesize=A4, invariant=True)
    c.setAuthor("Mohammad Khalique")
    c.setTitle("Fictional motor insurance | Review pack")
    def label(x, y, text, size=11, color=NAVY, font="Helvetica"):
        c.setFillColor(HexColor(color))
        c.setFont(font, size)
        c.drawString(x, y, text)
    for n, (section, title) in enumerate(PAGES.items(), 1):
        c.setFillColor(HexColor(NAVY))
        c.rect(0, 708, 596, 136, fill=1, stroke=0)
        label(48, 786, "MOTOR INSURANCE   /   TRAINING PACK", 10, "#93DCD4", "Helvetica-Bold")
        label(48, 739, title, 31, "#FFFFFF", "Helvetica-Bold")
        label(48, 664, "Fictional example", 13, BLUE, "Helvetica-Bold")
        label(48, 641, "Use only for the policy review demonstration.", 11, MUTED)
        for i, item in enumerate(case[section].splitlines()):
            y = 568 - i * 48
            c.setFillColor(HexColor("#ECF3F6" if i % 2 == 0 else "#F7FAFB"))
            c.roundRect(48, y-14, 499, 44, 6, fill=1, stroke=0)
            label(64, y+2, item, 12, NAVY, "Courier-Bold")
        c.setStrokeColor(HexColor("#C9DCE1"))
        c.line(48, 86, 547, 86)
        label(48, 59, "DEMO ONLY   /   NO INSURANCE COVER", 9, MUTED, "Helvetica-Bold")
        label(475, 59, f"Page {n} of 3", 10, MUTED)
        c.showPage()
    c.save()


if __name__ == "__main__":
    write_sample(ROOT.parent / "docs/insurance-review/sample-pack.pdf", CASES["CASE-002"])
