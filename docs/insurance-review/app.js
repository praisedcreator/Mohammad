"use strict";
// Browser implementation mirrors the deterministic Python checklist. Cloud features require a separate local Python service.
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
  if(caseData.source==="pdf")for(const f of findings)for(const e of f.evidence)e.page=kinds.indexOf(e.document)+1;
  const counts=Object.fromEntries(["PASS","FAIL","MISSING","ERROR"].map(s=>[s,findings.filter(f=>f.status===s).length]));
  const action=counts.FAIL||counts.ERROR?"REQUEST_CORRECTIONS":counts.MISSING?"REQUEST_EVIDENCE":"READY_FOR_REVIEW";
  return {case_id:caseData.id,checklist_version:SPEC.checklist.version,action,counts,findings,scope:SPEC.checklist.scope};
}
const titles={quote:"Accepted quote",policy:"Issued policy",evidence:"Supporting evidence"};
const boilerplate=new Set(["MOTOR INSURANCE / TRAINING PACK","Fictional example","Use only for the policy review demonstration.","DEMO ONLY / NO INSURANCE COVER"]);
function parsePage(lines,kind,page){
  if(lines.join("\n").length>16000)throw Error("A page exceeds the text limit.");
  const footer="Page "+page+" of 3";
  const fields=lines.map(s=>s.trim()).filter(s=>{
    const clean=s.replace(/\s+/g," ");
    return s&&!boilerplate.has(clean)&&clean!==footer&&clean!=="DEMO ONLY / NO INSURANCE COVER "+footer;
  });
  if(fields.shift()!==titles[kind]||!fields.some(s=>/^[a-z_]+\s*:/.test(s)))
    throw Error("Page "+page+" must contain the heading “"+titles[kind]+"” and readable fields.");
  return fields.join("\n");
}
async function parsePDF(bytes){
  if(!bytes.length||bytes.length>2097152||String.fromCharCode(...bytes.slice(0,5))!=="%PDF-")throw Error("Choose a PDF up to 2 MiB.");
  const hash=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",bytes)),n=>n.toString(16).padStart(2,"0")).join("");
  const pdfjs=await import("./pdf.min.js");
  pdfjs.GlobalWorkerOptions.workerSrc=new URL("./pdf.worker.min.js",location.href).href;
  const loading=pdfjs.getDocument({data:bytes,isEvalSupported:false,useSystemFonts:false,disableFontFace:true,stopAtErrors:true});
  try{
    const pdf=await loading.promise;
    if(pdf.numPages!==3)throw Error("Use a three-page pack with a quote, a policy and evidence.");
    const pack={id:"PDF-"+hash.slice(0,12),sha256:hash,source:"pdf",title:"Local PDF",description:"Three pages read. Expand each section to verify the extracted fields."};
    for(const [i,kind] of kinds.entries()){
      const page=await pdf.getPage(i+1), text=await page.getTextContent();
      const lines=[];let lastY=null;
      for(const item of text.items){
        if(!item.str?.trim())continue;
        const y=item.transform[5];
        if(lastY===null||Math.abs(y-lastY)>2)lines.push(item.str);
        else lines[lines.length-1]+=" "+item.str;
        lastY=item.hasEOL?null:y;
      }
      pack[kind]=parsePage(lines,kind,i+1);
    }
    return pack;
  }finally{await loading.destroy();}
}
const issuesOf=r=>r.findings.filter(f=>f.status!=="PASS");
const flagsOf=r=>issuesOf(r).map(f=>({id:f.id,topic:f.title,status:f.status}));
function checkPlan(p,report){
  const ids=issuesOf(report).map(f=>f.id).sort();
  if(!p||!Array.isArray(p.order)||JSON.stringify([...p.order].sort())!==JSON.stringify(ids)||
    ![p.reason,p.request].every(t=>typeof t==="string"&&t.trim().length>=8&&t.length<=460&&!/[\d<>@\r\n]|https?:\/\/|\b(approve\w*|reject\w*|deny|denied|legally|guarantee\w*)\b/i.test(t)))throw Error("The draft failed validation.");
  return p;
}
function message(report,plan){
  const issues=issuesOf(report),order=plan?.order||issues.map(f=>f.id);
  const request=plan?.request||(issues.length?"Please check these differences against the source documents and send an updated pack.":"All eight checks passed. Please carry out the final manual review.");
  return ["Subject: "+report.case_id+" | "+(issues.length?"Follow-up requested":"Final review requested"),"",
    "Hello Operations Team,","",request,"",...order.map(id=>{const f=issues.find(x=>x.id===id);return "- "+id+" / "+f.title+" / "+f.status+". "+f.detail;}),"","Please confirm the next step with the reviewer.","","Thank you."].join("\n");
}
if(typeof module!=="undefined")module.exports={analyze,parsePage,checkPlan,message};
if(typeof document!=="undefined"){
const $=id=>document.getElementById(id);
const el=(tag,content,cls)=>{const x=document.createElement(tag); x.textContent=content;if(cls)x.className=cls;return x;};
const labels={READY_FOR_REVIEW:"Ready for review",REQUEST_CORRECTIONS:"Corrections needed",REQUEST_EVIDENCE:"Evidence needed"};
const historyRows=[];
let local=false,live=false,nano=false,pack=null,currentFile=null,report=null,proposal=null,brief=null,trace=[],entry=null,apiResult=null,busy=false;
let activeDevice=null;
function addTrace(event,detail){
  trace.push({sequence:trace.length+1,event,detail});
  $("trace").replaceChildren(...trace.map(t=>el("li",t.event.replaceAll("_"," ")+" · "+t.detail)));
}
function stats(){
  const sum=key=>historyRows.reduce((total,row)=>total+row[key],0);
  const pairs=[["Reviews",historyRows.length],["Flagged items",sum("flags")],["Returned",historyRows.filter(r=>r.status==="Returned").length],["Completed",historyRows.filter(r=>r.status==="Completed").length]];
  $("stats").replaceChildren(...pairs.map(([title,v])=>{const x=el("div","");x.append(el("strong",v),el("span",title));return x;}));
  $("history").replaceChildren(...historyRows.map(r=>{const tr=el("tr","");for(const v of [r.id,r.flags,r.source,r.ms+" ms",r.status])tr.append(el("td",v));return tr;}));
}
function controls(){
  for(const id of ["case","run","sample","pick","pdf","ai","clear"])$(id).disabled=busy;
  $("run").disabled=busy||!pack;
  $("draft").disabled=busy||!report||!!proposal;
  const pending=proposal?.status==="AWAITING_REVIEW";
  $("return").disabled=busy||!pending;
  $("complete").disabled=busy||!pending||report?.action!=="READY_FOR_REVIEW";
  $("download").disabled=busy||!report;
  $("reviewer").disabled=busy||!!proposal&&!pending;
  $("email").disabled=$("save-email").disabled=busy||!proposal;
  $("ai").hidden=!(live||nano)||!report||!!proposal||!!apiResult;
  $("ai").textContent=activeDevice?"Cancel on-device generation":live?"Generate live Gemini brief":"Generate on-device AI brief";
}
function renderFindings(){
  const flags=issuesOf(report);
  const rows=$("issues").checked?flags:report.findings;
  $("count").textContent=flags.length+" flagged · "+report.findings.length+" checked";
  $("findings").replaceChildren(...rows.map(f=>{
    const d=el("details","");d.open=f.status!=="PASS";
    const s=el("summary","");s.append(el("span",f.id+" · "+f.title),el("span",f.status,"tag "+f.status));
    d.append(s,el("p",f.detail),el("p",f.rule,"rule"));
    for(const e of f.evidence)d.append(el("div",e.document+(e.page?" · p. "+e.page:"")+" · line "+e.line+" | "+e.quote,"evidence"));
    if(!f.evidence.length)d.append(el("p","No supporting line found."));return d;
  }));
  if(!rows.length)$("findings").append(el("p","No issues were flagged."));
}
function renderBrief(){
  const plan=brief?.plan,flags=issuesOf(report);
  const first=plan?.order.length?flags.find(f=>f.id===plan.order[0]):flags[0];
  $("focus").textContent=first?"Check "+first.title.toLowerCase()+" first":"Ready for a human check";
  $("reason").textContent=plan?.reason||(first?first.rule:"All eight checks passed. A reviewer still needs to look at the supporting documents.");
  $("ai-source").textContent=brief?.label||"Checklist";
  $("ai-link").hidden=brief?.mode!=="recorded";
  $("ai-info").textContent=brief?.mode==="recorded"?"Saved Gemini 3.1 Flash-Lite response for CASE-002. No new API call.":brief?.mode==="live_gemini"?"Live Gemini response using only the flagged rule codes, topics and statuses.":brief?.mode==="device"?"Generated on this device. Verify the wording.":"The checklist supplies the next step."+(local?"":" The public CASE-002 also includes a saved Gemini response.");
  if(live&&!apiResult)$("ai-info").textContent+=" Live mode sends rule IDs, topics and statuses to Gemini. API charges may apply.";
  entry.source=$("ai-source").textContent;stats();controls();
}
function reset(){
  activeDevice?.abort();activeDevice=null;
  report=proposal=brief=apiResult=entry=null;trace=[];
  for(const id of ["summary","findings","review-status","trace","ai-status","outbox","documents","action","count"])$(id).replaceChildren();
  $("case-description").textContent=pack?.description||"Choose another PDF or select a practice case.";
  $("proposal").textContent="No proposal prepared.";$("email").value="";$("brief").hidden=true;
  if(pack)$("documents").replaceChildren(...kinds.map((kind,i)=>{
    const d=el("details","");d.append(el("summary",(pack.source==="pdf"?"Page "+(i+1)+" · ":"")+titles[kind]),el("pre",pack[kind]));return d;
  }));
  controls();
}
function review(){
  reset();addTrace("read_documents",pack.id+(pack.source==="pdf"?" · PDF, 3 pages":" · fictional records"));
  addTrace("get_checklist",SPEC.checklist.version+" · 8 rules");
  const start=performance.now();report=analyze(pack);
  entry={id:pack.id,flags:issuesOf(report).length,status:"Checked",ms:(performance.now()-start).toFixed(2)};
  historyRows.unshift(entry);
  $("summary").replaceChildren(...Object.entries(report.counts).map(([k,v])=>{
    const x=el("div","",k);x.append(el("strong",v),el("span",k[0]+k.slice(1).toLowerCase()));return x;
  }));
  $("action").textContent=labels[report.action];renderFindings();
  addTrace("evaluate_case",report.findings.length+" checks · "+labels[report.action]);
  const rec=SPEC.recording;
  if(!local&&pack.id===rec.case&&JSON.stringify(rec.signals)===JSON.stringify(flagsOf(report))){
    brief={mode:"recorded",label:"Saved AI brief",model:rec.model,utc:rec.utc,plan:checkPlan(rec.plan,report)};
    addTrace("saved_brief","Gemini example · no API request");
  }
  $("brief").hidden=false;renderBrief();
}
function choose(){
  if($("case").value==="pdf"&&currentFile)return review();
  currentFile=null;$("pdf").value="";$("pdf-message").textContent="";
  $("case").querySelector('option[value="pdf"]')?.remove();
  pack=SPEC.cases.find(c=>c.id===$("case").value);review();
}
async function intake(file){
  busy=true;pack=currentFile=null;reset();$("case").value="";
  $("pdf-message").textContent="Reading PDF…";$("pdf-message").classList.remove("error");
  try{
    if(!file){
      const r=await fetch("sample-pack.pdf");if(!r.ok)throw Error("Download the sample, then choose it from your device.");
      file=await r.blob();
    }
    if(file.size>2097152)throw Error("Choose a PDF up to 2 MiB.");
    pack=await parsePDF(new Uint8Array(await file.arrayBuffer()));currentFile=file;
    if(!$("case").querySelector('option[value="pdf"]'))$("case").add(new Option("Imported PDF · three pages","pdf"));
    $("case").value="pdf";$("pdf-message").textContent="PDF read successfully. Verify the extracted fields above.";review();
  }catch(e){
    $("pdf-message").textContent=/^(Use |Choose |Page |A page|Download )/.test(e.message)?e.message:"Could not read this PDF. Use the text sample on the hosted demo without password protection.";
    $("pdf-message").classList.add("error");$("case").querySelector('option[value="pdf"]')?.remove();$("case").value="";
  }finally{busy=false;controls();$("pdf").value="";}
}
async function api(path,body,pdf=false,ai=false){
  const res=await fetch("/api/"+path,{method:"POST",headers:{"Content-Type":pdf?"application/pdf":"application/json","X-Review-Demo":"1","X-Review-AI":ai?"gemini":"offline"},body:pdf?body:JSON.stringify(body),signal:AbortSignal.timeout(35000)});
  if(!res.ok)throw Error("Local service could not record this request. Check the current review state.");
  return res.json();
}
async function serverProposal(ai){
  const result=await api("review",currentFile||{case:pack.id},!!currentFile,ai);
  const actual=result.proposal.report;
  if(actual.case_id!==report.case_id||actual.checklist_version!==report.checklist_version||
    JSON.stringify(actual.findings.map(f=>[f.id,f.status,f.evidence]))!==JSON.stringify(report.findings.map(f=>[f.id,f.status,f.evidence]))||
    actual.action!==report.action)throw Error("The PDF readers disagree. Inspect the original pack.");
  addTrace("sqlite_proposal",result.proposal.id);
  return result;
}
async function generate(){
  if(activeDevice){activeDevice.abort();return;}
  busy=live;controls();$("ai-status").textContent=live?"Preparing a review brief…":"Generating on this device. You can prepare the current draft at any time.";
  const token=report;
  try{
    if(live){
      apiResult=await serverProposal(true);
      const ai=apiResult.briefing;
      if(ai.mode!=="live_gemini")throw Error("Live AI unavailable or invalid. Using the checklist instead.");
      brief={...ai,label:"Live Gemini",plan:checkPlan(ai.plan,report)};
    }else{
      const controller=new AbortController(),signal=controller.signal;
      activeDevice=controller;$("ai").textContent="Cancel on-device generation";
      const limit=setTimeout(()=>controller.abort(),120000);
      const deadline=new Promise((_,reject)=>signal.addEventListener("abort",()=>reject(Error("Time limit reached")),{once:true}));
      let session;
      try{
        session=await Promise.race([LanguageModel.create({expectedOutputs:[{type:"text",languages:["en"]}],signal}),deadline]);
        const ids=issuesOf(report).map(f=>f.id);
        const schema={type:"object",properties:{order:{type:"array",items:{type:"string",...(ids.length?{enum:ids}:{})},minItems:ids.length,maxItems:ids.length},reason:{type:"string"},request:{type:"string"}},required:["order","reason","request"],additionalProperties:false};
        const reply=await Promise.race([session.prompt("Rank these flags in order using each id once. Give a brief reason and one short request to operations. No numbers, codes or decisions in the prose. If empty, request a final human check. Flags: "+JSON.stringify(flagsOf(report)),{responseConstraint:schema,signal}),deadline]);
        if(signal.aborted||token!==report||proposal)return;
        brief={mode:"device",label:"On-device AI",plan:checkPlan(JSON.parse(reply),report)};
      }finally{clearTimeout(limit);session?.destroy();}
    }
    $("ai-status").textContent="Draft generated. Check it before use.";addTrace("ai_brief",brief.mode);
  }catch(e){
    if(token!==report||proposal)return;
    $("ai-status").textContent="AI unavailable, too slow or invalid. Continue with the current brief.";
    addTrace("ai_unavailable","No new AI wording accepted");
  }finally{
    if(token===report&&!proposal){activeDevice=null;busy=false;renderBrief();}
  }
}
async function prepare(){
  if(busy||!report||proposal)return;
  if(activeDevice){activeDevice.abort();activeDevice=null;$("ai-status").textContent="Prepared with the current brief.";}
  busy=true;controls();
  try{
    if(local&&!apiResult)apiResult=await serverProposal(false);
    const saved=apiResult?.proposal;
    proposal={id:saved?.id||"BROWSER-"+pack.id,action:report.action,finding_ids:issuesOf(report).map(f=>f.id),status:saved?.status||"AWAITING_REVIEW",reviewer:saved?.reviewer||null};
    if(proposal.reviewer)$("reviewer").value=proposal.reviewer;
    $("proposal").textContent=proposal.id+" · "+proposal.status.replaceAll("_"," ").toLowerCase();
    addTrace("prepare_handover",proposal.finding_ids.join(", ")||"All checks passed");
    $("email").value=message(report,brief?.plan);
    $("review-status").textContent=proposal.status!=="AWAITING_REVIEW"?"Loaded the existing human decision.":report.action==="READY_FOR_REVIEW"?"A reviewer can complete this review.":"Resolve the flagged items before completion.";
    entry.status=proposal.status==="AWAITING_REVIEW"?"Awaiting review":proposal.status==="REVIEW_COMPLETED"?"Completed":"Returned";stats();
    $("handover").scrollIntoView({block:"start"});
  }catch(e){$("review-status").textContent=e.message;$("handover").scrollIntoView({block:"start"});}
  finally{busy=false;controls();}
}
async function decide(decision){
  if(busy||proposal?.status!=="AWAITING_REVIEW"||(decision==="complete"&&report.action!=="READY_FOR_REVIEW"))return;
  const reviewer=$("reviewer").value.trim();if(!reviewer){$("review-status").textContent="Enter a reviewer label first.";return;}
  busy=true;controls();
  try{
    if(local)await api("decision",{id:proposal.id,hash:apiResult.proposal.hash,reviewer,decision});
    proposal.status=decision==="complete"?"REVIEW_COMPLETED":"RETURNED_FOR_CORRECTION";proposal.reviewer=reviewer;proposal.decision=decision;
    $("proposal").textContent=proposal.id+" · "+proposal.status.replaceAll("_"," ").toLowerCase();
    $("review-status").textContent=proposal.status.replaceAll("_"," ")+" · "+reviewer+(local?" (SQLite)":" (session only)");
    $("outbox").textContent=local?"Review event queued locally. No email sent.":"Decision added to the report. No email sent.";
    entry.status=decision==="complete"?"Completed":"Returned";stats();addTrace("human_review",decision+" · "+reviewer);
    if(local)addTrace("outbox",proposal.id+".reviewed");
  }catch(e){$("review-status").textContent=e.message;}
  finally{busy=false;controls();}
}
function save(text,type,name){
  const url=URL.createObjectURL(new Blob([text],{type}));
  const a=document.createElement("a");a.href=url;a.download=pack.id+name;a.click();setTimeout(()=>URL.revokeObjectURL(url),5000);
}
$("download").onclick=()=>save(JSON.stringify({mode:local?"local_api":"browser",case:pack,report,proposal,brief,trace,draft:$("email").value,checks_ms:entry.ms,agent:apiResult?{run_id:apiResult.run_id,hash:apiResult.proposal.hash,trace:apiResult.trace}:null},null,2)+"\n","application/json","-review.json");
$("save-email").onclick=()=>save($("email").value,"text/plain","-draft.txt");
$("case").onchange=choose;$("run").onclick=review;$("draft").onclick=prepare;$("ai").onclick=generate;
$("complete").onclick=()=>decide("complete");$("return").onclick=()=>decide("return");
$("issues").onchange=()=>{if(report)renderFindings();};
$("clear").onclick=()=>{historyRows.length=0;stats();};
$("sample").onclick=()=>intake(null);$("pick").onclick=()=>$("pdf").click();
$("pdf").onchange=()=>{if($("pdf").files[0])intake($("pdf").files[0]);};
async function init(){
  busy=true;controls();
  if(location.hostname==="127.0.0.1"){
    try{
      const res=await fetch("/api/status",{signal:AbortSignal.timeout(2000)});
      const status=res.ok?await res.json():{};
      local=status.local===true;live=local&&status.gemini===true;
    }catch{}
  }
  if(local){
    $("mode").textContent=live?"Local API · Gemini enabled":"Local API · SQLite";
    $("pdfnote").textContent+=" Preparing a proposal stores the extracted data on this computer.";
  }
  for(const c of SPEC.cases){$("case").add(new Option(c.id+" — "+c.title,c.id));}
  busy=false;$("case").value="CASE-002";choose();
  if(!local&&window.LanguageModel){
    try{nano=await LanguageModel.availability({expectedOutputs:[{type:"text",languages:["en"]}]})==="available";}catch{}
    controls();
  }
}
init();
}
