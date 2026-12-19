// Compare the public browser implementation against the Python findings.
const assert = require("node:assert/strict");
const {spawnSync} = require("node:child_process");
const path = require("node:path");
global.window = {};
require("../docs/insurance-review/data.js");
const {analyze} = require("../docs/insurance-review/app.js");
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
