// Compare the public browser implementation against the Python findings.
const assert = require("node:assert/strict");
const {spawnSync} = require("node:child_process");
const path = require("node:path");
global.window = {};
require("../docs/insurance-review/data.js");
const {analyze,parsePage,checkPlan,message} = require("../docs/insurance-review/app.js");
const expected = spawnSync(process.argv[2] || "python", [
  "-c", "import json; from review import CASES, analyze; print(json.dumps([analyze(c) for c in CASES.values()]))"
], {cwd: __dirname, encoding:"utf8"});
if(expected.status !== 0) throw Error(expected.stderr || String(expected.error));
const normalize = report => ({
  case_id: report.case_id, action: report.action, counts: report.counts,
  findings: report.findings.map(f=>({id:f.id,status:f.status,evidence:f.evidence}))
});
assert.deepEqual(window.INSURANCE_DEMO.cases.map(c=>normalize(analyze(c))),
  JSON.parse(expected.stdout).map(normalize));
console.log("Browser/Python parity: four cases, 32 rule results and line citations matched.");
const demo = window.INSURANCE_DEMO;
const sample = {...demo.cases[1], source:"pdf"};
const sampleReport = analyze(sample);
const quoted = ["Accepted quote",...sample.quote.split("\n"),"DEMO ONLY / NO INSURANCE COVER Page 1 of 3"];
assert.equal(parsePage(quoted,"quote",1),sample.quote);
assert.throws(()=>parsePage(quoted,"policy",2));
assert.deepEqual(sampleReport.findings[2].evidence.map(e=>e.page),[1,2]);
assert.throws(()=>checkPlan({...demo.recording.plan,order:["QA-01"]},sampleReport));
assert.match(message(sampleReport,checkPlan(demo.recording.plan,sampleReport)),/QA-03.*90,000\.00/);
assert.match(message(analyze(demo.cases[0]),null),/All eight checks passed/);
console.log("PDF footer, page evidence, priority validation and follow-up draft checks passed.");
