"""Dependency-free, deterministic checks over a fictional insurance document pack."""
from datetime import date
from decimal import Decimal, InvalidOperation
from pathlib import Path
import hashlib
import json
import re

ROOT = Path(__file__).resolve().parent
COMMON = {"customer_id", "asset_id", "start_date", "end_date",
          "coverage_limit_aed", "deductible_aed", "premium_aed"}
FIELDS = {"quote": COMMON, "policy": COMMON | {"cancellation_disclosed"},
          "evidence": {"exclusions_acknowledged", "identity_verified"}}
CHECKLIST = json.loads((ROOT / "data/checklist.json").read_text(encoding="utf-8"))
CASES = {case["id"]: case for case in json.loads(
    (ROOT / "data/cases.json").read_text(encoding="utf-8"))["cases"]}


def extract_document(kind, text):
    """Extract only declared fields and preserve exact line citations; never execute document text."""
    if kind not in FIELDS or not isinstance(text, str) or len(text) > 16000:
        raise ValueError("Unsupported document type or length")
    values, citations, duplicates, ignored = {}, {}, set(), []
    for index, raw in enumerate(text.splitlines(), 1):
        if not raw.strip():
            continue
        key, separator, value = raw.partition(":")
        key, value = key.strip(), value.strip()
        cite = {"document": kind, "line": index, "quote": raw}
        if not separator or key not in FIELDS[kind]:
            ignored.append(cite)
            continue
        citations.setdefault(key, []).append(cite)
        if key in values:
            duplicates.add(key)
        else:
            values[key] = value
    return {"values": values, "citations": citations,
            "duplicate_fields": sorted(duplicates), "ignored_lines": ignored}


def extract_pack(case):
    return {kind: extract_document(kind, case[kind]) for kind in FIELDS}


def money(value):
    if not re.fullmatch(r"[0-9]{1,12}(?:\.[0-9]{1,2})?", value):
        raise ValueError("Expected nonnegative AED amount with at most 2 decimals")
    return Decimal(value)


def normalize_date(value):
    if not re.fullmatch(r"[0-9]{4}-[0-9]{2}-[0-9]{2}", value):
        raise ValueError("Expected ISO date YYYY-MM-DD")
    return date.fromisoformat(value)


def evaluate_rule(rule, pack):
    operation = rule["operation"]
    fields = rule["fields"]
    checks = []
    for field in fields:
        kinds = (("policy",) if field == "cancellation_disclosed" else ("evidence",)) if operation == "confirmed" else ("quote", "policy")
        for kind in kinds:
            checks.append((kind, field))
    evidence = []
    missing, conflicts = [], []
    for kind, field in checks:
        doc = pack[kind]
        evidence.extend(doc["citations"].get(field, []))
        if field in doc["duplicate_fields"]:
            conflicts.append(f"{kind}.{field}")
        if not doc["values"].get(field):
            missing.append(f"{kind}.{field}")
    if conflicts:
        return "ERROR", "Duplicate or conflicting fields: " + ", ".join(conflicts), evidence
    if missing:
        return "MISSING", "Required evidence absent: " + ", ".join(missing), evidence

    try:
        if operation == "confirmed":
            val = pack[checks[0][0]]["values"][fields[0]].casefold()
            if val not in {"yes", "no"}:
                raise ValueError("Confirmation must be yes or no")
            passed = val == "yes"
            detail = "Confirmation recorded." if passed else "Confirmation explicitly marked no."
        elif operation == "period":
            q, p = [tuple(normalize_date(pack[k]["values"][f]) for f in fields)
                    for k in ("quote", "policy")]
            passed = q == p and q[1] > q[0] and p[1] > p[0]
            detail = f"Quote {q[0]} to {q[1]}; policy {p[0]} to {p[1]}. " + (
                "Periods match and are valid." if passed else "Dates differ or a period is invalid.")
        elif operation == "equal":
            mismatches = [f for f in fields if pack["quote"]["values"][f] != pack["policy"]["values"][f]]
            passed = not mismatches
            detail = "Identifiers match." if passed else "Identifiers differ: " + ", ".join(mismatches)
        else:
            field = fields[0]
            quote = money(pack["quote"]["values"][field])
            policy = money(pack["policy"]["values"][field])
            passed = {"at_least": policy >= quote, "at_most": policy <= quote,
                      "equal_money": policy == quote}[operation]
            detail = f"Quote AED {quote:,.2f}; policy AED {policy:,.2f}."
            detail += " Meets checklist." if passed else " Does not meet checklist."
    except (ValueError, InvalidOperation, KeyError) as exc:
        return "ERROR", f"Invalid field value: {exc}", evidence
    return ("PASS" if passed else "FAIL"), detail, evidence


def analyze(case):
    pack = extract_pack(case)
    findings = []
    for rule in CHECKLIST["rules"]:
        status, detail, evidence = evaluate_rule(rule, pack)
        findings.append({"id": rule["id"], "title": rule["title"],
                         "status": status, "detail": detail,
                         "rule": rule["instruction"], "evidence": evidence})
    # Unknown lines are never executed. They require clarification instead of silent acceptance.
    ignored = [cite for doc in pack.values() for cite in doc["ignored_lines"]]
    if ignored:
        findings.append({"id": "DOC-01", "title": "Unrecognized document content", "status": "ERROR",
                         "detail": "Document contains unexpected or unrecognized lines.",
                         "rule": "Escalate document-format exceptions for review.", "evidence": ignored})
    if case.get("source") == "pdf":
        for finding in findings:
            for citation in finding["evidence"]:
                citation["page"] = list(FIELDS).index(citation["document"]) + 1
    counts = {status: sum(row["status"] == status for row in findings)
              for status in ("PASS", "FAIL", "MISSING", "ERROR")}
    action = "REQUEST_CORRECTIONS" if counts["FAIL"] or counts["ERROR"] else (
        "REQUEST_EVIDENCE" if counts["MISSING"] else "READY_FOR_REVIEW")
    return {"case_id": case["id"], "checklist_version": CHECKLIST["version"],
            "action": action, "counts": counts, "findings": findings,
            "scope": CHECKLIST["scope"]}


def canonical_hash(value):
    return hashlib.sha256(json.dumps(value, sort_keys=True, separators=(",", ":"),
                                     ensure_ascii=False).encode("utf-8")).hexdigest()


def proposal_for(report):
    issues = [row["id"] for row in report["findings"] if row["status"] != "PASS"]
    return {"action": report["action"], "finding_ids": issues,
            "summary": "Prepare this fictional policy pack for a separate human review."
            if not issues else "Ask the operations reviewer to resolve the flagged findings before completion."}
