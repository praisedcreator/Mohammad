"""Three-page, text-only practice PDF format, shared with the browser."""
from hashlib import sha256
from io import BytesIO
import re

TITLES = {"quote": "Accepted quote", "policy": "Issued policy", "evidence": "Supporting evidence"}
BOILERPLATE = {"MOTOR INSURANCE / TRAINING PACK", "Fictional example",
               "Use only for the policy review demonstration.", "DEMO ONLY / NO INSURANCE COVER"}
LIMIT = 2 * 1024 * 1024


def parse_page(text, kind, page_no):
    if not text or len(text) > 16000:
        raise ValueError("Use a text PDF under 16,000 characters per page. Scans are unsupported.")
    content = []
    for line in text.splitlines():
        clean = line.strip()
        footer = f"Page {page_no} of 3"
        if not clean or " ".join(clean.split()) in BOILERPLATE | {footer, "DEMO ONLY / NO INSURANCE COVER " + footer}:
            continue
        content.append(clean)
    if not content or content[0] != TITLES[kind]:
        raise ValueError(f"Page {page_no} must start with {TITLES[kind]}")
    if len(content) < 2 or not any(re.match(r"^[a-z_]+\s*:", s) for s in content[1:]):
        raise ValueError(f"No readable fields on page {page_no}")
    return "\n".join(content[1:])


def read_pack(data):
    from pypdf import PdfReader
    if not 0 < len(data) <= LIMIT or not data.startswith(b"%PDF-"):
        raise ValueError("Choose a PDF up to 2 MiB")
    reader = PdfReader(BytesIO(data))
    if reader.is_encrypted or len(reader.pages) != 3:
        raise ValueError("Use an unencrypted three-page practice pack")
    case = {"id": "PDF-" + sha256(data).hexdigest()[:12], "source": "pdf",
            "sha256": sha256(data).hexdigest()}
    for i, kind in enumerate(TITLES):
        case[kind] = parse_page(reader.pages[i].extract_text(), kind, i + 1)
    return case
