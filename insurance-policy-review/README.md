# AI Insurance Policy Review and Compliance Agent

An applied AI automation portfolio project by Mohammad Khalique. It reviews a **fictional** motor insurance quote, issued policy and supporting evidence against a versioned internal QA checklist, prepares a traceable proposal and keeps the review decision with a human.

[Open the interactive browser demo](https://praisedcreator.github.io/Mohammad/insurance-review/) · [Python agent](agent.py) · [Checklist](data/checklist.json) · [Practice cases](data/cases.json)

## Business problem

Operations teams compare quotes with issued policy documents, reconcile amounts and check whether required acknowledgements are present. A review can surface issues before the pack reaches a supervisor. In this prototype, data fields and the QA rules are fictional. The rules do not represent legal requirements or any insurer's actual underwriting policy. A review completion is a local workflow decision, never a policy issuance, coverage decision or legal compliance certification.

## Working demonstration

Open the browser demo above. It runs the deterministic review immediately without credentials or an installation.

1. Start with **CASE-002**. The quote offers AED 90,000 coverage and AED 750 deductible, but the policy records AED 80,000 and AED 1,000. The premium also differs.
2. Run the review. Five checks pass and three fail. Expand a finding to see the checklist instruction, source document and line.
3. Prepare a review proposal and return it for correction. The complete-review button remains unavailable while findings remain unresolved.
4. Select **CASE-001**. All eight checks pass. Prepare a proposal and record a separate demo human decision.
5. Try CASE-003 (missing evidence and an unconfirmed disclosure) and CASE-004 (invalid coverage period and duplicate field).
6. Download the JSON report and trace. Browser state lasts for the current case in the current tab. Changing a case or rerunning it resets that state.

The browser uses a locally executed JavaScript checklist engine. The same fixture and rule definitions generate the browser bundle. Its findings are compared against the Python implementation in the parity test.

## Python workflow

Python 3.10+ is sufficient. No dependencies or keys are required for the offline path. From the repository root:

```powershell
cd insurance-policy-review
python agent.py run --case CASE-002 --out runs/mismatch.json
python agent.py run --case CASE-001 --out runs/complete-case.json
python -m unittest -v test_review.py
```

The commands create review proposals and trace records in `.runtime/reviews.sqlite`. JSON output includes the original fictional document pack, rule findings, proposal ID, SHA-256 hash, status and ordered tool trace. A repeated identical proposal reuses the same record, including its current review status.

To inspect and return the mismatch proposal, use the exact ID and hash from the generated JSON:

```powershell
$review = Get-Content -Raw runs/mismatch.json | ConvertFrom-Json
python agent.py inspect $review.proposal.id
python agent.py review $review.proposal.id --expected-hash $review.proposal.hash --reviewer "Demo reviewer" --decision return
```

For CASE-001, the same command with its own ID/hash and `--decision complete` records a completed demo review. An unresolved finding blocks completion. A mismatched hash and a second decision also fail. The requested reviewer name is a demo label, not verified identity. SQLite and the JSON trace are editable local records, not a tamper-proof audit service.

## Architecture and model-led option

```mermaid
flowchart LR
  A[Quote / issued policy / supporting evidence] --> B[Field extraction and exact line citations]
  B --> C[Eight versioned QA rules]
  C --> D[Validated proposal]
  D --> E[(SQLite and trace)]
  E --> F[Separate human reviewer]
  G[Optional GPT tool-calling agent] --> A
  G --> C
  G --> D
```

The default offline driver calls the same four tools in a scripted order. The optional model-led driver uses the OpenAI Responses API to select and call the tools. These are:

| Tool | Purpose |
| --- | --- |
| `get_documents` | Read only the selected synthetic case pack |
| `get_checklist` | Retrieve the versioned internal QA instructions |
| `evaluate_case` | Apply deterministic comparisons with source-line evidence |
| `create_proposal` | Persist a draft whose action and issue IDs must match the verified findings |

A bounded eight-turn loop rejects unrecognized tools, unexpected arguments and inconsistent proposal contents. The model cannot complete a review. The human review command is separate from the tool registry.

To exercise the optional paid path, set `OPENAI_API_KEY` securely in your own shell and choose a supported model with `OPENAI_MODEL`. The default is `gpt-6.2-sol`.

```powershell
python agent.py run --case CASE-002 --provider openai --out runs/model-proposal.json
```

This path sends the selected fictional case and tool results to OpenAI. It uses the Responses API's typed function calls and strict tool definitions. See [OpenAI function calling](https://developers.openai.com/api/docs/guides/function-calling). A model request can incur charges. The contract was tested with scripted API responses. Live model inference was not exercised during this project's validation. The default CLI and browser demo are free of cloud calls.

## Implementation and evaluation

| Component | Evidence |
| --- | --- |
| Extraction, duplicates, missing fields, ISO dates, exact decimal comparisons | [review.py](review.py) |
| Proposal persistence, idempotency, integrity hash, human review and tool controls | [agent.py](agent.py) |
| Model-tool orchestration and review-state tests | [test_review.py](test_review.py) |
| Browser demo, generated fixtures and parity check | [browser source](../docs/insurance-review/app.js), [sync_browser.py](sync_browser.py), [test_browser.cjs](test_browser.cjs) |
| Local validation and representative output | [VALIDATION.json](VALIDATION.json), [example report](examples/mismatch-report.json) |

For browser parity, use Python and Node.js from the project directory:

```powershell
python sync_browser.py --check
node test_browser.cjs python
```

The fixture extractor expects one `field: value` entry per line. Missing, invalid, duplicated or unknown values raise findings. PDF/OCR, document classification, real policy wording, authentication, CRM integration and production data handling would require further engineering. No real client data, external policy changes, insurance underwriting, claims payments or regulatory opinions are included.

For a pilot, establish baselines for review time, missed defects, false alarms and human acceptance. Record corrections and reviewer feedback across a representative approved test set. The limited practice cases demonstrate functionality and cannot establish time savings or production accuracy.
