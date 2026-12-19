"""Generate the browser fixture bundle from the canonical JSON files."""
import json
from pathlib import Path
import sys
from review import CHECKLIST, CASES, ROOT

target = ROOT.parent / "docs/insurance-review/data.js"
content = "window.INSURANCE_DEMO = " + json.dumps(
    {"checklist": CHECKLIST, "cases": list(CASES.values()),
     "recording": json.loads((ROOT / "gemini-example.json").read_text(encoding="utf-8"))},
    indent=2, ensure_ascii=True
) + ";\n"
if "--check" in sys.argv:
    if target.read_text(encoding="utf-8") != content:
        raise SystemExit("Browser fixtures differ from Python fixture source")
else:
    target.write_text(content, encoding="utf-8", newline="\n")
