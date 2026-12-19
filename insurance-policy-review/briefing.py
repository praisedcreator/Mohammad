"""Use only checklist codes/statuses to plan the next steps. No document text leaves the machine."""
import json
import os
import re
import time
import urllib.error
import urllib.request

from review import CHECKLIST

MODEL = "gemini-3.1-flash-lite"
TITLES = {rule["id"]: rule["title"] for rule in CHECKLIST["rules"]}
TITLES["DOC-01"] = "Document format"
PROMPT = (
    "Plan a fictional insurance operations review. Group related findings and prioritize "
    "the first item to investigate. For order use each literal id exactly once, e.g. QA-03. "
    "Copy every flagged id including digits and hyphens. In the two prose fields only, "
    "Write a short, specific plain-English reason for checking the first item before the rest. "
    "Write one short polite request to an internal operations colleague covering the flagged "
    "issues explicitly by topic. Omit greetings, amounts, codes, identifiers, digits and signatures in prose. "
    "Use sentence case. Do not decide coverage, assert a completed action or give legal advice. "
    "If there are no flags use an empty list, explain the need for a human check and request one."
)
SCHEMA = {"type": "object", "properties": {
    "order": {"type": "array", "items": {"type": "string"}},
    "reason": {"type": "string"}, "request": {"type": "string"}},
    "required": ["order", "reason", "request"]}


def signal(report):
    """Create a closed vocabulary projection. Titles come from the local checklist."""
    return [{"id": f["id"], "topic": TITLES[f["id"]], "status": f["status"]}
            for f in report["findings"] if f["status"] != "PASS"]


def validate(plan, flags):
    if not isinstance(plan, dict) or set(plan) != set(SCHEMA["required"]):
        raise ValueError("Invalid plan format")
    order = plan["order"]
    if (not isinstance(order, list) or not all(isinstance(x, str) for x in order)
            or sorted(order) != sorted(f["id"] for f in flags)):
        raise ValueError("AI omitted, duplicated or invented an issue")
    for name in ("reason", "request"):
        text = plan[name]
        if (not isinstance(text, str) or not 8 <= len(text.strip()) <= 460
                or re.search(r"[\d<>@\r\n]|https?://|\b(approve\w*|reject\w*|deny|denied|legally|guarantee\w*)\b",
                             text, re.I)):
            raise ValueError("AI draft contains an unsupported claim or format")
    return plan


def generate(payload):
    key = os.environ.get("GEMINI_API_KEY", "").strip()
    if not key:
        raise ValueError("No Gemini key configured")
    req = urllib.request.Request(
        "https://generativelanguage.googleapis.com/v1beta/models/" + MODEL + ":generateContent",
        data=json.dumps(payload).encode(), headers={"Content-Type": "application/json", "x-goog-api-key": key})
    try:
        with urllib.request.urlopen(req, timeout=25) as response:
            return json.load(response)
    except urllib.error.HTTPError as exc:
        raise ValueError(f"Gemini returned HTTP {exc.code}. Use the offline workflow.") from None
    except (OSError, ValueError):
        raise ValueError("Gemini request unavailable. Use the offline workflow.") from None


def propose(report, request=generate):
    flags = signal(report)
    ids = [f["id"] for f in flags]
    order = {"type": "array", "items": {"type": "string", **({"enum": ids} if ids else {})},
             "minItems": len(ids), "maxItems": len(ids)}
    schema = {**SCHEMA, "properties": {**SCHEMA["properties"], "order": order}}
    payload = {"contents": [{"parts": [{"text": PROMPT + "\nFlags: " + json.dumps(flags)}]}],
               "generationConfig": {"responseMimeType": "application/json",
                                    "responseJsonSchema": schema, "maxOutputTokens": 1100,
                                    "thinkingConfig": {"thinkingLevel": "minimal"}}}
    start = time.perf_counter()
    reply = request(payload)
    duration = round((time.perf_counter() - start) * 1000)
    try:
        candidate = reply["candidates"][0]
        if candidate["finishReason"] != "STOP":
            raise ValueError("Model did not complete")
        content = next(p["text"] for p in candidate["content"]["parts"] if "text" in p and not p.get("thought"))
        plan = validate(json.loads(content), flags)
    except (KeyError, TypeError, IndexError, StopIteration, ValueError):
        raise ValueError("AI response failed validation. Use the offline workflow.") from None
    return {"model": reply.get("modelVersion", MODEL), "elapsed_ms": duration, "signals": flags,
            "plan": plan, "tokens": {k: reply.get("usageMetadata", {}).get(k) for k in
                                     ("promptTokenCount", "candidatesTokenCount", "totalTokenCount")}}


if __name__ == "__main__":
    import argparse
    from datetime import datetime, timezone
    from review import CASES, analyze
    parser = argparse.ArgumentParser(description="Run one live Gemini briefing on fictional QA codes only.")
    parser.add_argument("--case", choices=CASES, default="CASE-002")
    args = parser.parse_args()
    print(json.dumps({"case": args.case, "utc": datetime.now(timezone.utc).isoformat(),
                      **propose(analyze(CASES[args.case]))}, indent=2))
