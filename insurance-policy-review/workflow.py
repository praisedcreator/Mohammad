"""Python workflow for the PDF and fixture paths. All correspondence remains a draft."""
import argparse
import json
from pathlib import Path
from time import perf_counter

from agent import ReviewAgent, Store
from briefing import propose
from documents import LIMIT, read_pack
from review import CASES, ROOT, canonical_hash


def build_draft(proposal, briefing):
    report = proposal["report"]
    issues = {f["id"]: f for f in report["findings"] if f["status"] != "PASS"}
    plan = briefing.get("plan")
    order = plan["order"] if plan else list(issues)
    intro = (plan["request"] if plan else "Please check the points below against the source documents."
             if issues else "Please perform the final manual check. All eight automated checks passed.")
    lines = [f"- {k} / {issues[k]['title']} / {issues[k]['status']}. {issues[k]['detail']}" for k in order]
    return {"subject": f"Internal review | {report['case_id']} | " +
                       ("Follow-up requested" if issues else "Final check requested"),
            "body": "\n".join(["Hello Operations Team,", "", intro, *lines, "",
                               "Please confirm the next step with the reviewer.", "", "Thank you."]),
            "delivery": "DRAFT_ONLY"}


def run(case, store, live=False, provider=propose):
    start = perf_counter()
    result = ReviewAgent(case, store).offline()
    proposal, run_id = result["proposal"], result["run_id"]
    checks_ms = round((perf_counter() - start) * 1000, 2)
    briefing = {"mode": "template"}
    if live:
        try:
            briefing = {"mode": "live_gemini", **provider(proposal["report"])}
        except (ValueError, OSError):
            briefing = {"mode": "fallback", "notice": "AI unavailable or invalid. Using verified findings only."}
    draft = build_draft(proposal, briefing)
    store.log(run_id, "briefing", {"mode": briefing["mode"], "proposal_id": proposal["id"]})
    store.log(run_id, "draft_created", {"hash": canonical_hash(draft), "sent": False})
    result.update(briefing=briefing, draft=draft, checks_and_storage_ms=checks_ms,
                  trace=store.traces(run_id))
    return result


def main():
    p = argparse.ArgumentParser(description=__doc__)
    src = p.add_mutually_exclusive_group()
    src.add_argument("--pdf", type=Path)
    src.add_argument("--case", choices=CASES, default="CASE-002")
    p.add_argument("--gemini", action="store_true", help="Use one optional live API request on checklist codes")
    p.add_argument("--db", type=Path, default=ROOT / ".runtime/reviews.sqlite")
    p.add_argument("--out", type=Path)
    args = p.parse_args()
    if args.pdf:
        with args.pdf.open("rb") as stream:
            case = read_pack(stream.read(LIMIT + 1))
    else:
        case = CASES[args.case]
    args.db.parent.mkdir(parents=True, exist_ok=True)
    store = Store(args.db)
    try:
        output = json.dumps(run(case, store, args.gemini), indent=2)
    finally:
        store.close()
    if args.out:
        args.out.parent.mkdir(parents=True, exist_ok=True)
        args.out.write_text(output + "\n", encoding="utf-8")
    print(output)


if __name__ == "__main__":
    main()
