# AI Insurance Policy Review and Compliance Agent

**[Try the demo](https://praisedcreator.github.io/Mohammad/insurance-review/) · [Watch the two-minute walkthrough](https://praisedcreator.github.io/Mohammad/insurance-review/#walkthrough) · [Inspect the recorded Gemini output](gemini-example.json)**

A motor policy arrived with **AED 10,000 less cover** than the customer accepted. The deductible rose by AED 250 and the premium by AED 100. This project shows how an operations reviewer can catch all three differences, verify the amounts and prepare a correction request.

This independent portfolio project by Mohammad Khalique uses fictional documents and internal QA rules. It cannot certify regulatory compliance, underwrite a customer, issue a policy or decide a claim.

## Try it in your browser

1. Open the demo. **CASE-002** runs automatically. Select **Only flagged** and expand **QA-03**. The quote lists AED 90,000 and the issued limit is AED 80,000.
2. Read **Review brief**. This case shows a saved response from a real Gemini call that recommends which issue to check first.
3. Select **Prepare review proposal**. Check the editable email against the amounts. **Complete review** stays disabled when any issue remains. Select **Return for correction** and download the report and draft. No email is sent.
4. Select **Read sample PDF** or [download the pack](../docs/insurance-review/sample-pack.pdf) and select **Choose PDF**. The application extracts all three pages. Compare the fields and page citations against the document.
5. Switch to **CASE-001**, prepare a proposal and complete the clean case. **Session overview** shows each run, flags, elapsed checklist time and human decisions. Switching cases resets the current draft. Refreshing clears session history.

| Practice case | What to check | Expected result |
| --- | --- | --- |
| CASE-001 | Matching documents | 8 pass, human completion available |
| CASE-002 | Limit, deductible and premium | 5 pass, 3 fail |
| CASE-003 | Two missing records and a disclosure marked no | 5 pass, 2 missing, 1 fail |
| CASE-004 | Invalid dates and duplicate limit | 6 pass, 1 fail, 1 error |

## What AI contributes

[Python](review.py) checks identifiers, dates, three amounts, exclusions, identity evidence and cancellation disclosure. The [Gemini integration](briefing.py) receives **only the flagged rule codes, fixed topic labels and statuses**. It ranks the checks, suggests where to start and drafts a request for operations. The application inserts figures directly from the verified report.

An early model response added unrelated codes. The validator rejected the draft. The revised request limits the allowed codes to that case and verifies that each one appears exactly once. If a response fails validation, the checklist supplies a template instead. The reviewer checks meaning, accuracy and tone.

| Mode | Where data goes | How to identify an AI result |
| --- | --- | --- |
| Public website | The PDF stays in your browser. No cloud key required. | CASE-002 is labelled **Saved AI brief**. Other cases use a template. A compatible browser with an already available [on-device model](https://developer.chrome.com/docs/ai/prompt-api) can also generate a brief. This worked in a compatible Chrome session with the practice PDF. It can take time. You can cancel or prepare the current draft while you wait. |
| Local Python app | The browser submits the practice file to the local service when you request a proposal or brief. | The **Live Gemini** label confirms a fresh model result. Otherwise the checklist remains available. |
| OpenAI tool calling | An optional separate command sends the selected built-in fictional case and tool outputs to OpenAI. | Scripted tests cover this adapter. Live OpenAI inference remains unverified. |

## Run the local app

Use Python 3.12. In PowerShell, start from the repository root.

```powershell
cd insurance-policy-review
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
python serve.py
```

Open [the local app](http://127.0.0.1:8787/). Use Ctrl+C to stop. On macOS or Linux use `source .venv/bin/activate`. Serve the page over HTTP to enable PDF module loading.

For **live AI**, configure `GEMINI_API_KEY` securely in your local environment, outside Git. Provider charges may apply. Restart with `python serve.py --gemini`, read the sample PDF and choose **Generate live Gemini brief**. Check the label before reporting a result as live.

The first command below runs offline. The second uses one optional [Gemini API](https://ai.google.dev/api/generate-content) request. Check the returned briefing mode for `live_gemini` or `fallback`.

```powershell
python workflow.py --pdf ../docs/insurance-review/sample-pack.pdf --out runs/review.json
python workflow.py --case CASE-002 --gemini --out runs/brief.json
```

## Design and contribution

```mermaid
flowchart TD
    A[Practice PDF or example] --> B[Extract fields and cite sources]
    B --> C[Eight deterministic checks]
    C --> D[Verified proposal and trace]
    C -->|Codes, topics and statuses| E[Optional Gemini brief]
    E --> F[Validate priorities and wording]
    F -->|Valid| G[Editable follow-up draft]
    F -->|Invalid| H[Checklist template]
    H --> G
    D --> G
    G --> I[Human review]
    I --> J[Local decision and SQLite event queue]
    J --> K[Optional local webhook]
```

Mohammad Khalique chose insurance review as the portfolio use case and requested PDF intake, AI assistance and workflow automation. Codex assisted with implementation, tests, documentation and publishing. The demonstration is separate from employer delivery history.

- **Separate checks from drafting.** A generated sentence cannot change the amounts or clear an exception. The [agent](agent.py) has no approval tool.
- **Keep credentials local.** The [Python workflow](workflow.py) stores a proposal and trace. The browser checks the Python results against its own findings before it accepts a local proposal.
- **Save the decision and event together.** A receiver can retry a missed notification without a second human decision.

## Separate agent and review commands

Python 3.10+ is sufficient. No dependencies or keys are required for the offline path. Start at the repository root in a new terminal.

```powershell
cd insurance-policy-review
python agent.py run --case CASE-002 --out runs/mismatch.json
python agent.py run --case CASE-001 --out runs/complete-case.json
python -m unittest -v test_review.py
```

The commands create review proposals and trace records in `.runtime/reviews.sqlite`. JSON output includes the original fictional document pack, rule findings, proposal ID, SHA-256 hash, status and ordered tool trace. A repeated identical proposal reuses the same record, including its current review status.

Inspect and return a fresh proposal using its ID and hash.

```powershell
$review = Get-Content -Raw runs/mismatch.json | ConvertFrom-Json
python agent.py inspect $review.proposal.id
python agent.py review $review.proposal.id --expected-hash $review.proposal.hash --reviewer "Demo reviewer" --decision return
```

For CASE-001, the same command with its own ID/hash and `--decision complete` records a completed demo review. An unresolved finding blocks completion. A mismatched hash and a second decision also fail. The requested reviewer name is a demo label, not verified identity. SQLite and the JSON trace are editable local records.

The optional OpenAI driver uses `OPENAI_API_KEY` and `OPENAI_MODEL`. Choose a [compatible tool-calling model](https://developers.openai.com/api/docs/guides/function-calling) available to your account. Run `python agent.py run --case CASE-002 --provider openai`. The model has up to eight turns to call `get_documents`, `get_checklist`, `evaluate_case` and `create_proposal`. Its proposed action and issue list must match the verified report.

## Local API and webhook exercise

The [local service](serve.py) listens on 127.0.0.1. POST requests require `X-Review-Demo: 1`. Use fictional data only. Try this in a second terminal with a fresh CASE-003.

```powershell
$base = 'http://127.0.0.1:8787'
$headers = @{'X-Review-Demo'='1'}
$r = Invoke-RestMethod "$base/api/review" -Method Post -Headers $headers -ContentType 'application/json' -Body '{"case":"CASE-003"}'
$body = @{id=$r.proposal.id; hash=$r.proposal.hash; reviewer='Demo reviewer'; decision='return'} | ConvertTo-Json
Invoke-RestMethod "$base/api/decision" -Method Post -Headers $headers -ContentType 'application/json' -Body $body
Invoke-RestMethod "$base/api/events"
```

`POST /api/review` also accepts raw `application/pdf` bytes. For a live brief send `X-Review-AI: gemini` on a server started with `--gemini`. `GET /api/events` shows the latest 50 queued decisions. Each event contains an event ID, proposal reference, status and flagged codes. It excludes the reviewer name and document contents.

With a local test receiver, use `python serve.py --deliver http://127.0.0.1:9001/review`. The relay permits explicit loopback destinations only and follows no redirects. Retry after a failure. Receivers should deduplicate on `Idempotency-Key`. To exercise a temporary receiver, run `python -m unittest test_workflow.WorkflowTests.test_event_delivery_and_retry`.

## Tests and evidence

```powershell
python -m unittest -v test_review.py test_workflow.py
python sync_browser.py --check
node test_browser.cjs python
```

The [validation record](VALIDATION.json) covers 23 Python tests, 32 expected statuses across four cases and the browser comparison. The [saved Gemini example](gemini-example.json) took 1.07 seconds. Median PDF extraction plus checks took 9.89 ms over 25 local runs after one warmup on the same small file. The dashboard measures checklist time only. This sample cannot establish real-world accuracy or time savings.

**Input format.** Use a trusted, unencrypted text PDF up to 2 MiB with three pages headed `Accepted quote`, `Issued policy` and `Supporting evidence`. Put one `key: value` field per line, using [the sample keys](data/cases.json) and ISO dates. Evidence lines count nonblank content lines after removing known headers and footers. The system flags missing, conflicting and unexpected fields. It does not support scans, OCR, arbitrary insurance contracts or handwriting. Optional ReportLab 4.4.10 can rebuild the sample using `python make_example.py`.

**Privacy.** Use fictional practice packs only. The local database in `.runtime/reviews.sqlite` and JSON downloads contain the extracted data. Reviewer names are unverified labels. Records are editable. A production pilot would need authentication, retention controls, document isolation and approved business rules.

The browser bundles Mozilla PDF.js 5.6.205 from `pdfjs-dist`. The minified modules use .js filenames for static hosting and retain their original notices. See the [Apache 2.0 license](../docs/insurance-review/PDFJS-LICENSE.txt). The walkthrough uses synthetic narration and English captions.
