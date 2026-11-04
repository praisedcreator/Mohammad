const STOP=new Set('a an and are as at be before by can do does for from has have how i in is it its may of on or our should that the these this to we what when where which who will with would you your'.split(' '));
export function tokens(s){return (s.toLowerCase().match(/[a-z0-9]+/g)||[]).filter(t=>!STOP.has(t)&&t.length>1);}
export function lexicalSearch(question,policies){
 const docs=policies.map(p=>tokens(p.title+' '+p.text)),q=tokens(question),N=docs.length;
 const vocabulary=new Set([...docs.flat(),...q]);
 const idf=new Map([...vocabulary].map(t=>[t,Math.log((N+1)/(1+docs.filter(d=>d.includes(t)).length))+1]));
 const vector=ts=>{const v=new Map();for(const t of ts)v.set(t,(v.get(t)||0)+1);for(const [t,n] of v)v.set(t,n*idf.get(t));const norm=Math.hypot(...v.values())||1;for(const [t,n] of v)v.set(t,n/norm);return v;};
 const qv=vector(q);return policies.map((p,i)=>{const dv=vector(docs[i]);return {...p,score:[...qv].reduce((s,[t,n])=>s+n*(dv.get(t)||0),0)};}).sort((a,b)=>b.score-a.score);
}
export function inspectOrder(question,records){const ids=[...new Set((question.toUpperCase().match(/ORD-\d+/g)||[]))];if(ids.length>1)return {kind:'multiple',message:'Please choose one order to review first. Records are not combined.'};if(!ids.length)return null;const record=records.find(r=>r.Order_ID===ids[0]);return record?{kind:'record',record}:{kind:'missing',message:`${ids[0]} was not found in the fictional records. Verify the ID with a support agent.`};}
export function resultFor(question,ranked,records,threshold=.17){const order=inspectOrder(question,records);const sources=ranked.slice(0,3);const answered=!!sources.length&&sources[0].score>=threshold;return {question,answered,sources:answered?sources:[],order,needsReview:/refund|change|cancel|send|dispatch|late|not ready/i.test(question)||order?.kind==='missing',mode:'extractive'};}
export function createReview(result,note,id){if(!result?.answered)throw new Error('Evidence is required before creating a review.');return {id,status:'draft',question:result.question,note:String(note||'Review the cited evidence.').slice(0,500),policyIds:result.sources.map(p=>p.id),orderId:result.order?.record?.Order_ID||null};}
export function approveReview(review){if(review.status!=='draft')throw new Error('Only a draft can be approved.');return {...review,status:'approved locally'};}
export function evaluateCases(cases,policies){return cases.map(c=>{const r=resultFor(c.question,lexicalSearch(c.question,policies),[]);return {id:c.id,pass:c.policy_id?r.answered&&r.sources.some(p=>p.id===c.policy_id):!r.answered};});}
