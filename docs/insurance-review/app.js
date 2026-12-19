"use strict";
// Browser implementation mirrors the deterministic Python checklist. No network or LLM calls.
const SPEC = window.INSURANCE_DEMO;
const kinds = ["quote", "policy", "evidence"];
const common = ["customer_id","asset_id","start_date","end_date","coverage_limit_aed","deductible_aed","premium_aed"];
const allowed = {quote: common, policy: [...common,"cancellation_disclosed"], evidence:["exclusions_acknowledged","identity_verified"]};
function extract(kind, text) {
  const values = {}, citations = {}, duplicates = new Set(), ignored = [];
  text.split(/\r?\n/).forEach((line,i) => {
    if (!line.trim()) return;
    const colon = line.indexOf(":");
    const key = colon < 0 ? "" : line.slice(0,colon).trim();
    const cite = {document:kind,line:i+1,quote:line};
    if (!allowed[kind].includes(key)) { ignored.push(cite); return; }
    (citations[key] ||= []).push(cite);
    if (Object.hasOwn(values,key)) duplicates.add(key);
    else values[key] = line.slice(colon+1).trim();
  });
  return {values,citations,duplicates,ignored};
}
function cents(value) {
  if (!/^[0-9]{1,12}(?:\.[0-9]{1,2})?$/.test(value)) throw Error("Invalid AED amount");
  const [whole,decimal=""] = value.split(".");
  return BigInt(whole)*100n+BigInt(decimal.padEnd(2,"0"));
}
function validDate(value) {
  if (!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(value) || value.startsWith("0000")) throw Error("Invalid date");
  const date = new Date(value+"T00:00:00Z");
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0,10)!==value) throw Error("Invalid date");
  return value;
}
function evaluate(rule, pack) {
  const evidence=[],missing=[],conflicts=[];
  for (const field of rule.fields) {
    const sources=rule.operation==="confirmed" ? [field==="cancellation_disclosed"?"policy":"evidence"] : ["quote","policy"];
    for (const kind of sources) {
      evidence.push(...(pack[kind].citations[field] || []));
      if (pack[kind].duplicates.has(field)) conflicts.push(kind+"."+field);
      if (!pack[kind].values[field]) missing.push(kind+"."+field);
    }
  }
  let status,detail;
  if (conflicts.length) {status="ERROR";detail="Duplicate or conflicting fields: "+conflicts.join(", ");}
  else if (missing.length) {status="MISSING";detail="Required evidence absent: "+missing.join(", ");}
  else try {
    const q=pack.quote.values,p=pack.policy.values,field=rule.fields[0];
    let pass;
    switch(rule.operation) {
      case "confirmed": {
        const value=(field==="cancellation_disclosed"?p:pack.evidence.values)[field].toLowerCase();
        if (!["yes","no"].includes(value)) throw Error("Confirmation must be yes or no");
        pass=value==="yes";detail=pass?"Confirmation recorded.":"Confirmation explicitly marked no.";break;
      }
      case "period":
        [q.start_date,q.end_date,p.start_date,p.end_date].forEach(validDate);
        pass=q.start_date===p.start_date && q.end_date===p.end_date && q.end_date>q.start_date && p.end_date>p.start_date;
        detail="Quote "+q.start_date+" to "+q.end_date+"; policy "+p.start_date+" to "+p.end_date+". "+(pass?"Periods match and are valid.":"Dates differ or a period is invalid.");
        break;
      case "equal": {
        const mismatches=rule.fields.filter(f=>q[f]!==p[f]);
        pass=mismatches.length===0;detail=pass?"Identifiers match.":"Identifiers differ: "+mismatches.join(", ");break;
      }
      default: {
        const quote=cents(q[field]),policy=cents(p[field]);
        pass=rule.operation==="at_least"?policy>=quote:rule.operation==="at_most"?policy<=quote:policy===quote;
        const format=a=>(Number(a)/100).toLocaleString("en-US",{minimumFractionDigits:2,maximumFractionDigits:2});
        detail="Quote AED "+format(quote)+"; policy AED "+format(policy)+". "+(pass?"Meets checklist.":"Does not meet checklist.");
      }
    }
    status=pass?"PASS":"FAIL";
  } catch(error) {status="ERROR";detail="Invalid field value: "+error.message;}
  return {id:rule.id,title:rule.title,status,detail,rule:rule.instruction,evidence};
}
function analyze(caseData) {
  const pack=Object.fromEntries(kinds.map(kind=>[kind,extract(kind,caseData[kind])]));
  const findings=SPEC.checklist.rules.map(rule=>evaluate(rule,pack));
  const ignored=kinds.flatMap(k=>pack[k].ignored);
  if(ignored.length) findings.push({id:"DOC-01",title:"Unrecognized document content",status:"ERROR",detail:"Document contains unexpected or unrecognized lines.",rule:"Escalate document-format exceptions for review.",evidence:ignored});
  const counts=Object.fromEntries(["PASS","FAIL","MISSING","ERROR"].map(s=>[s,findings.filter(f=>f.status===s).length]));
  const action=counts.FAIL||counts.ERROR?"REQUEST_CORRECTIONS":counts.MISSING?"REQUEST_EVIDENCE":"READY_FOR_REVIEW";
  return {case_id:caseData.id,checklist_version:SPEC.checklist.version,action,counts,findings,scope:SPEC.checklist.scope};
}
if(typeof module!=="undefined") module.exports={analyze};
if(typeof document!=="undefined"){
const $=id=>document.getElementById(id);
const el=(tag,content,cls)=>{const x=document.createElement(tag); x.textContent=content;if(cls)x.className=cls;return x;};
let report=null,proposal=null,trace=[];
const actionLabels={READY_FOR_REVIEW:"Ready for review",REQUEST_CORRECTIONS:"Corrections needed",REQUEST_EVIDENCE:"Evidence needed"};
function addTrace(event,detail){
  trace.push({sequence:trace.length+1,event,detail});
  $("trace").replaceChildren(...trace.map(t=>el("li",t.event.replaceAll("_"," ")+" · "+t.detail)));
}
function current(){return SPEC.cases.find(c=>c.id===$("case").value);}
function reset(){
  report=null;proposal=null;trace=[];
  const c=current();
  $("case-description").textContent=c.description;
  $("documents").replaceChildren(...kinds.map(kind=>{
    const d=el("details","");d.append(el("summary",kind==="quote"?"Accepted quote":kind==="policy"?"Issued policy":"Supporting evidence"),
      el("pre",c[kind]));return d;
  }));
  $("summary").replaceChildren(el("p","Select Run policy review to inspect the findings."));
  $("findings").replaceChildren();$("action").textContent="Ready";
  $("proposal").textContent="No proposal prepared.";$("review-status").textContent="";
  $("trace").replaceChildren(el("li","Run a case to record the review steps."));
  for(const id of ["draft","complete","return","download"])$(id).disabled=true;
}
for(const c of SPEC.cases){const option=el("option",c.id+" — "+c.title);option.value=c.id;$("case").append(option);}
$("case").addEventListener("change",reset);
$("run").addEventListener("click",()=>{
  reset();const c=current();addTrace("read_documents",c.id+" · quote, policy, evidence");
  addTrace("get_checklist",SPEC.checklist.version+" · 8 internal QA rules");
  report=analyze(c);
  $("summary").replaceChildren(...Object.entries(report.counts).map(([k,v])=>{
    const m=el("div","",k);m.append(el("strong",v),el("span",k));return m;
  }));
  $("action").textContent=actionLabels[report.action];
  $("findings").replaceChildren(...report.findings.map(f=>{
    const d=el("details","");d.open=f.status!=="PASS";
    const s=el("summary","");s.append(el("span",f.id+" · "+f.title),el("span",f.status,"badge "+f.status));
    d.append(s,el("p",f.detail),el("p",f.rule));
    for(const e of f.evidence) d.append(el("div",e.document+" · line "+e.line+" | "+e.quote,"evidence"));
    if(!f.evidence.length)d.append(el("p","No supporting line found."));
    return d;
  }));
  addTrace("evaluate_case",report.findings.length+" findings · "+actionLabels[report.action]);
  $("draft").disabled=false;$("download").disabled=false;
});
$("draft").addEventListener("click",()=>{
  proposal={id:"BROWSER-"+current().id,action:report.action,finding_ids:report.findings.filter(f=>f.status!=="PASS").map(f=>f.id),status:"AWAITING_REVIEW",reviewer:null};
  $("proposal").textContent=proposal.id+" · "+actionLabels[proposal.action]+" · awaiting human review.";
  $("complete").disabled=report.action!=="READY_FOR_REVIEW";$("return").disabled=false;$("draft").disabled=true;
  addTrace("create_proposal",proposal.id+" · "+(proposal.finding_ids.join(", ")||"No flagged findings"));
  $("review-status").textContent=report.action==="READY_FOR_REVIEW"?"A reviewer can complete this demo review.":"Resolve outstanding findings before completion.";
});
function decide(decision){
  if(!proposal||proposal.status!=="AWAITING_REVIEW"||(decision==="complete"&&report.action!=="READY_FOR_REVIEW"))return;
  const reviewer=$("reviewer").value.trim();if(!reviewer){$("review-status").textContent="Enter a reviewer label first.";return;}
  proposal.status=decision==="complete"?"REVIEW_COMPLETED":"RETURNED_FOR_CORRECTION";proposal.reviewer=reviewer;proposal.decision=decision;
  $("proposal").textContent=proposal.id+" · "+actionLabels[proposal.action]+" · "+proposal.status.replaceAll("_"," ").toLowerCase()+".";
  $("review-status").textContent=proposal.status.replaceAll("_"," ")+" · "+reviewer+" (local simulation)";
  $("complete").disabled=true;$("return").disabled=true;
  addTrace("human_review",decision+" · "+reviewer);
}
$("complete").addEventListener("click",()=>decide("complete"));
$("return").addEventListener("click",()=>decide("return"));
$("download").addEventListener("click",()=>{
  const payload={mode:"browser_offline",case:current(),report,proposal,trace};
  const url=URL.createObjectURL(new Blob([JSON.stringify(payload,null,2)+"\n"],{type:"application/json"}));
  const a=document.createElement("a");a.href=url;a.download=current().id+"-insurance-review.json";a.click();URL.revokeObjectURL(url);
});
$("case").value="CASE-002";reset();$("run").click();
}
