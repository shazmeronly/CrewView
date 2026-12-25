
(() => {
"use strict";
const KEY="crewview-training-v1", MONTHS="Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" ");
const $=id=>document.getElementById(id);
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
function read(key,fallback){try{return JSON.parse(localStorage.getItem(key)||"null")??fallback}catch{return fallback}}
let data=read(KEY,{events:[],choices:{}}), draft=[], batchFiles=[], pendingFiles=[], busy=false;
if(!Array.isArray(data.events))data={events:[],choices:{}};
data.choices=data.choices||{};
data.events=data.events.map(autoReport);
function save(){try{localStorage.setItem(KEY,JSON.stringify(data));return true}catch{message("Unable to save locally. Keep this tab open and try again.");return false}}
function dateISO(s){
 const t=String(s||"").trim();if(/^\d{4}-\d{2}-\d{2}$/.test(t)){const d=new Date(t+"T00:00:00Z");return !isNaN(d)&&d.toISOString().slice(0,10)===t?t:""}
 const m=t.match(/\b(\d{1,2})[\s-]+([A-Za-z]{3,9})[,\s-]+(\d{4})\b/);if(!m)return "";
 const mon=MONTHS.findIndex(x=>x.toLowerCase()===m[2].slice(0,3).toLowerCase())+1;
 return mon?dateISO(m[3]+"-"+String(mon).padStart(2,"0")+"-"+m[1].padStart(2,"0")):"";
}
function clock(s){const m=String(s||"").trim().match(/^(\d{1,2}):?(\d{2})$/);return m&&+m[1]<24&&+m[2]<60?m[1].padStart(2,"0")+":"+m[2]:""}
function subject(s){const t=String(s||"").trim().toUpperCase().replace(/\s+/g," ");
 if(/738HSEPZ|^SEP$/.test(t))return "SEP";
 if(/738HAVSZ|^AVSEC$/.test(t))return "AVSEC";
 if(/^PERF(?:ORMANCE)?$/.test(t))return "PERFORMANCE";
 if(/^(?:D|DO\d?|OFF(?: DAY)?)$/.test(t))return "OFF";
 if(t==="PH")return "PUBLIC HOLIDAY";
 const uprt=t.match(/\bUPRT\s*([1-4])\s*(?:&|AND|\+|\/)\s*([1-4])\b/);
 if(uprt)return "UPRT "+uprt[1]+"&"+uprt[2];
 if(/\bLST\b/.test(t))return "LST";
 const sim=t.match(/\b(FBS|FFS|EDTO|LVO|RHS)\s*[-#]?\s*(\d+)\b/);
 return sim?sim[1]+" "+sim[2]:t;
}
function times(s){return [...String(s).matchAll(/(?<!\d)(?:[01]\d|2[0-3])[:.]?[0-5]\d(?!\d)/g)].map(x=>clock(x[0].replace(".",":")))}

function autoReport(e){
 const result={...e};
 if(result.source!=="Academy simulator"){result.reportCalculated=false;result.reportPreviousDay=false;return result}
 const start=clock(result.start);
 if(start&&(!clock(result.report)||result.reportCalculated)){
  const [h,m]=start.split(":").map(Number),minutes=h*60+m-60,v=(minutes+1440)%1440;
  result.report=String(Math.floor(v/60)).padStart(2,"0")+":"+String(v%60).padStart(2,"0");result.reportCalculated=true;
 }
 result.reportPreviousDay=Boolean(start&&clock(result.report)&&clock(result.report)>start);
 return result;
}
function sameSession(a,b){return a.source===b.source&&a.date&&a.date===b.date&&a.subject&&a.subject===b.subject&&a.start&&a.start===b.start&&a.end&&a.end===b.end&&a.source==="Academy simulator"&&(!a.report||!b.report||a.report===b.report||a.reportCalculated||b.reportCalculated)}
function combineSession(a,b){
 const merged={...a};
 for(const k of ["instructor","trainees","venue","aircraft","slot","detail"])if(b[k]&&!merged[k])merged[k]=b[k];
 if(b.report&&(!merged.report||merged.reportCalculated&&!b.reportCalculated)){merged.report=b.report;merged.reportCalculated=b.reportCalculated;merged.reportPreviousDay=b.reportPreviousDay}
 return autoReport(merged);
}

function normalized(e){e=autoReport(e);return {date:dateISO(e.date),subject:subject(e.subject),source:e.source,report:clock(e.report),start:clock(e.start),end:clock(e.end),detail:String(e.detail||"").trim(),instructor:String(e.instructor||"").trim(),trainees:String(e.trainees||"").trim(),venue:String(e.venue||"").trim(),aircraft:String(e.aircraft||"").trim(),slot:String(e.slot||"").trim(),reportCalculated:!!e.reportCalculated,reportPreviousDay:!!e.reportPreviousDay}}
function key(e){return [e.source,e.date,e.subject,e.report,e.start,e.end].join("|")}

// A numbered Academy simulator session is identified by its syllabus activity
// and roster month, not by its mutable reporting time, slot or instructor.
// Do not infer cancellation from missing rows in a screenshot.
function simRevisionKey(e){
 const d=dateISO(e.date),a=subject(e.subject);
 return e.source==="Academy simulator"&&d&&/^(?:(?:FBS|FFS|EDTO|LVO|RHS) \d+|UPRT [1-4]&[1-4]|LST)$/.test(a)?[e.source,d.slice(0,7),a].join("|"):"";
}
function sameSimSchedule(a,b){return a.date===b.date&&a.start===b.start&&a.end===b.end&&(!a.report||!b.report||a.report===b.report||a.reportCalculated||b.reportCalculated)}
function revisionConflicts(rows){
 const groups=new Map();
 for(const e of rows){const id=simRevisionKey(e);if(!id)continue;if(!groups.has(id))groups.set(id,[]);groups.get(id).push(e)}
 return [...groups.entries()].filter(([id,group])=>group.some(e=>!sameSimSchedule(group[0],e))).map(([id])=>id);
}
function revisionMerge(oldEvents,rows){
 const combined=[...oldEvents],affected=new Set(),changes=[];
 for(const e of rows){
  const id=simRevisionKey(e);
  if(id){
   const matches=combined.filter(x=>simRevisionKey(x)===id);
   const exact=matches.find(x=>sameSimSchedule(x,e));
   // A changed date or time is a revision. Never carry a previous slot,
   // instructor or report clock into a changed session.
   let merged={...e};
   if(exact){
    merged=combineSession(merged,exact);
    for(const k of ["instructor","trainees","venue","aircraft","slot","detail"])if(e[k])merged[k]=e[k];
    if(e.report&&!e.reportCalculated){merged.report=e.report;merged.reportCalculated=false;merged.reportPreviousDay=e.reportPreviousDay}
   }
   for(const x of matches)affected.add(x.date);
   for(let i=combined.length-1;i>=0;i--)if(simRevisionKey(combined[i])===id)combined.splice(i,1);
   combined.push(autoReport(merged));
   if(matches.some(x=>key(x)!==key(e)||x.instructor!==e.instructor&&e.instructor)||matches.length>1)changes.push({before:matches,after:e});
  }else{
   const i=combined.findIndex(x=>key(x)===key(e)||sameSession(x,e));
   if(i>=0)combined[i]=combineSession(combined[i],e);else combined.push(e);
  }
  affected.add(e.date);
 }
 return {events:combined,affected:[...affected],changes};
}

function official(){
 const lib=read("crewview-roster-library-v2",{}), legacy=read("crewview-roster-cache-v1",null);
 const snapshots=Object.values(lib.rosters||{});if(!snapshots.length&&legacy)snapshots.push(legacy);
 return snapshots.flatMap(s=>{
  if(s.rosterTimeBasis==="UTC"||s.rosterTimeBasis==="SLT")return [];
  return (s.rows||[]).filter(r=>!r._syntheticCalendarRow&&!r._overnightContinuation&&!r._layoverDay&&r.item).map(r=>normalized({source:"iFlight",date:r._operationalDate||r._actualDate||r.date,subject:r.item,report:r.dutyStart,end:r.dutyEnd,detail:[r.dep,r.arr].filter(Boolean).join(" – ")})).filter(e=>e.date&&e.subject);
 });
}
function all(){return [...new Map([...official(),...data.events].map(e=>[key(e),e])).values()]}
function conflict(a,b){
 if(a.date!==b.date)return false;
 if(a.source===b.source)return a.source!=="iFlight"&&a.subject===b.subject&&key(a)!==key(b);
 if(a.subject===b.subject)return ["report","start","end"].some(k=>a[k]&&b[k]&&a[k]!==b[k]);
 if([a.subject,b.subject].some(x=>x==="OFF"||x==="PUBLIC HOLIDAY"))return true;
 // Different activities from separate sources on one date require review, not silent replacement.
 return true;
}
function message(t){$("cv-training-status").textContent=t;const b=$("cv-training-save-status");if(b)b.textContent=t}
function row(e){return '<div class="cvt-row"><b>'+esc(e.subject)+'</b><span>'+esc(e.source)+'</span><small>'+esc([e.report?"Report "+e.report+(e.reportPreviousDay?" (previous day)":"")+(e.reportCalculated?" (calculated)":""):"",e.start?"Start "+e.start:"",e.end?"End "+e.end:"",e.instructor,e.trainees,e.venue,e.aircraft,e.slot,e.detail].filter(Boolean).join(" · ")||"Timing not supplied")+'</small></div>'}

function renderMonthCalendar(month,events){
 const host=$("cv-training-calendar");if(!host||!/^\d{4}-\d{2}$/.test(month))return;
 const [y,m]=month.split("-").map(Number),first=new Date(y,m-1,1),days=new Date(y,m,0).getDate(),offset=(first.getDay()+6)%7;
 let html=["M","T","W","T","F","S","S"].map(d=>'<span class="cvt-weekday">'+d+'</span>').join("");
 for(let i=0;i<offset;i++)html+='<span></span>';
 for(let d=1;d<=days;d++){
  const date=month+"-"+String(d).padStart(2,"0"),es=events.filter(e=>e.date===date),problem=es.some((e,i)=>es.slice(i+1).some(f=>conflict(e,f)));
  const selection=data.choices[date],signature=es.map(key).sort().join(";"),chosen=selection?.signature===signature?es.find(e=>key(e)===selection.key):null;
  const authoritative=es.filter(e=>e.source==="iFlight");
  const items=authoritative.length?authoritative:chosen?[chosen]:[...new Map(es.map(e=>[e.subject,e])).values()];
  html+='<button type="button" class="cvt-cell" data-day="'+date+'"><b>'+d+(problem&&!chosen&&!authoritative.length?' !':'')+'</b>'+items.map(e=>'<span class="'+(e.source==="Academy simulator"?"cvt-sim":e.subject==="OFF"||e.subject==="PUBLIC HOLIDAY"?"cvt-off":"cvt-ground")+'">'+esc(e.subject)+'</span>').join("")+'</button>';
 }
 host.innerHTML=html;
}

function render(){
 const month=$("cv-training-month").value, events=all().filter(e=>e.date.startsWith(month));
 renderMonthCalendar(month,events);
 let out="",count=0;const groups={};events.forEach(e=>(groups[e.date]??=[]).push(e));
 for(const [date,es] of Object.entries(groups).sort(([a],[b])=>a.localeCompare(b))){
  const problem=es.some((e,i)=>es.slice(i+1).some(f=>conflict(e,f)));
  const signature=es.map(key).sort().join(";"), selected=data.choices[date], resolved=problem&&selected?.signature===signature&&es.some(e=>key(e)===selected.key);
  const authoritative=es.filter(e=>e.source==="iFlight");
  if(problem&&!resolved&&!authoritative.length)count++;
  out+='<article class="cvt-day" id="cvt-day-'+esc(date)+'"><h3>'+esc(new Date(date+"T12:00:00").toLocaleDateString("en-GB",{weekday:"short",day:"numeric",month:"short"}))+(problem?' <em>'+ (authoritative.length?"iFlight takes priority":resolved?"Reviewed":"Review discrepancy")+'</em>':"")+'</h3>';
  out+=es.map(e=>row(e)+(authoritative.length&&e.source==="iFlight"?'<small>✓ Official roster — displayed</small>':authoritative.length&&e.source!=="iFlight"?'<small>Academy reference only; matching details may supplement iFlight.</small>':resolved&&key(e)===selected.key?'<small>✓ Preferred entry</small>':"")).join("");
  if(problem&&!authoritative.length)out+='<label>Confirm preferred entry<select data-choice="'+esc(date)+'"><option value="">Unresolved</option>'+es.map(e=>'<option value="'+esc(key(e))+'" '+(resolved&&selected.key===key(e)?"selected":"")+'>'+esc(e.source+" — "+e.subject+" "+(e.report||""))+'</option>').join("")+'</select></label>';
  out+="</article>";
 }
 $("cv-training-list").innerHTML=out||'<p>No imported activities for this month. Blank dates are not off days.</p>';
 $("cv-training-summary").textContent=events.length+" source entries · "+count+" dates to review";
 const lib=read("crewview-roster-library-v2",{});
 $("cv-training-warning").textContent=Object.values(lib.rosters||{}).some(s=>s.rosterTimeBasis==="UTC"||s.rosterTimeBasis==="SLT")?"UTC/station-local iFlight snapshots are excluded until time conversion is supported. Use local-time roster for comparison.":"iFlight takes priority on conflicting dates. Academy training fills unassigned dates and supplements matching official duties.";
}
function addDraft(e={}){draft.push({date:"",subject:"",source:$("cv-training-source").value==="auto"?"Academy simulator":$("cv-training-source").value,report:"",start:"",end:"",detail:"",...e});renderDraft()}
function renderDraft(){
 const entries=draft.map((e,i)=>({e,i,n:normalized(e)})).sort((a,b)=>(a.n.date||"9999").localeCompare(b.n.date||"9999")||a.i-b.i);
 const conflicts=new Set(revisionConflicts(entries.filter(x=>validDraft(x.n)).map(x=>x.n)));
 const invalid=entries.filter(x=>!validDraft(x.n)||conflicts.has(simRevisionKey(x.n))).length;
 const ground=entries.filter(x=>x.n.source==="Academy ground"&&!["OFF","PUBLIC HOLIDAY"].includes(x.n.subject)).length;
 const sim=entries.filter(x=>x.n.source==="Academy simulator").length;
 const off=entries.filter(x=>["OFF","PUBLIC HOLIDAY"].includes(x.n.subject)).length;
 const header=entries.length?'<div class="cvt-preview-header"><b>Import preview</b><small>'+ground+' ground school · '+sim+' simulator · '+off+' off / PH</small><small>Simulator times: session start–end · R = report time (automatically 1h earlier). Tap an activity if you need to correct it.</small></div>':"";
 $("cv-training-draft").innerHTML=header+entries.map(({e,i,n})=>{
  const id=simRevisionKey(n),ambiguous=conflicts.has(id),previous=id?data.events.filter(x=>simRevisionKey(x)===id):[],updated=validDraft(n)&&!ambiguous&&previous.some(x=>key(x)!==key(n)||n.instructor&&x.instructor!==n.instructor)||validDraft(n)&&!ambiguous&&previous.length>1;
  const valid=validDraft(n)&&!ambiguous,day=n.date?new Date(n.date+"T12:00:00").toLocaleDateString("en-GB",{day:"2-digit",month:"short"}):"Date missing";
  const timing=n.source==="Academy simulator"&&n.start&&n.end
    ? n.start+"–"+n.end+(n.report?" · R "+n.report:"")
    : [n.report,n.end].filter(Boolean).join(" – ");
  return '<details class="cvt-edit'+(valid?'':' cvt-invalid')+'" data-draft-index="'+i+'"><summary class="cvt-draft-summary"><span>'+esc(day)+'</span><b>'+esc(n.subject==="OFF"?"D":n.subject==="PUBLIC HOLIDAY"?"PH":n.subject||"Activity missing")+'</b><small>'+esc(ambiguous?"Conflicting sessions":valid?(updated?"Update · ":"")+(timing||"—"):"Needs correction")+'</small></summary>'+
  (updated?'<p><b>Replaces saved session:</b> '+esc(previous.map(x=>x.date+' '+[x.start,x.end].filter(Boolean).join('–')).join('; '))+'</p>':'')+(ambiguous?'<p>Two different schedules for this session. Remove the older draft before saving.</p>':'')+
  '<div class="cvt-edit-head"><small>'+esc(e.fileName||"Imported activity")+'</small><button type="button" data-remove="'+i+'">Remove</button></div><div class="cvt-fields">'+[["date","Date","date"],["subject","Activity","text"],["report",e.reportCalculated?"Report (auto: SIM − 1h)"+(e.reportPreviousDay?" · previous day":""):"Report"+(e.reportPreviousDay?" · previous day":""),"time"],["start","Session start","time"],["end","End","time"],["instructor","Instructor","text"],["trainees","Trainees / training partners","text"],["venue","Venue / classroom","text"],["aircraft","Aircraft / simulator","text"],["slot","Slot","text"],["detail","Other notes","text"]].map(([k,label,type])=>'<label>'+label+'<input type="'+type+'" data-index="'+i+'" data-field="'+k+'" value="'+esc(e[k]||"")+'"></label>').join("")+'<label>Source<select data-index="'+i+'" data-field="source">'+["Academy ground","Academy simulator"].map(v=>'<option '+(e.source===v?"selected":"")+'>'+v+'</option>').join("")+'</select></label></div></details>';
 }).join("");
 $("cv-training-commit").disabled=busy||!!pendingFiles.length||!draft.length;
 const brief=$("cv-training-save-status");if(brief&&!busy)brief.textContent=invalid?invalid+" entries need attention before saving.":draft.length?draft.length+" entries ready to add to CrewView.":"Select roster files to begin.";
 $("cv-training-commit").textContent="Add to CrewView: "+draft.length+" "+(draft.length===1?"entry":"entries");
}
function parseText(raw,source){
 const lines=raw.split(/\r?\n/).map(s=>s.trim()).filter(Boolean);
 const out=[];let currentDate="",pending=null,month=$("cv-training-month").value,expected="";
 const chosen=source==="auto"?(/\b(?:FBS|FFS)\s*\d\b|\bUPRT\s*[1-4]\s*(?:&|AND|\+|\/)\s*[1-4]\b|\bLST\b|SIM START|SIMULATOR ROSTER/i.test(raw)?"Academy simulator":"Academy ground"):source;
 if(chosen==="Academy ground"){
  
  for(const line of lines){
   const m=line.match(/^\s*(\d{1,2}[- ](?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[- ](?:20\d{2}|\d{2}))/i);
   if(!m)continue;
   const d=academyDateText(m[1]),rest=line.slice(m[0].length);
   const a=rest.match(/\b(?:CBT|PERFORMANCE|SYSTEM EXAM|LVO\s*\/\s*EDTO|PBN\s*\/\s*RNP AR|RVSM|AVSEC|SEP|OFF DAY|PUBLIC HOLIDAY)\b/i);
   // Blank subject cells may belong to vertically merged PDF cells; require manual verification.
   const t=times(rest);
   out.push({date:d,subject:a?subject(a[0]):"",source:chosen,report:t[0]||"",start:t[0]||"",end:t[1]||"",detail:"",venue:rest.match(/CLASSROOM\s*\d+/i)?.[0]||""});
  }
 }else{
  for(const line of lines){
   const d=dateISO(line);if(d){currentDate=d;pending=null;expected=""}
   const sim=line.match(/\b(?:UPRT\s*[1-4]\s*(?:&|AND|\+|\/)\s*[1-4]|(?:FBS|FFS|RHS|EDTO|LVO)\s*[-#]?\s*\d+|LST)\b/i);
   if(sim){expected="";const day=line.match(/^\s*(\d{1,2})\s+(?:B737|FBS|FFS|UPRT|LST)/i);
    pending={date:day?dateISO(month+"-"+day[1].padStart(2,"0")):currentDate,subject:subject(sim[0]),source:chosen,report:"",start:"",end:"",detail:""};out.push(pending);
   }
   if(pending){
    const t=times(line.replace(/\b20\d{2}\b/g,""));
    if(/REPORT/i.test(line)){if(t.length)pending.report=t[0];else expected="report"}
    else if(/SIM START/i.test(line)&&/SIM END/i.test(line)){if(t.length>=2){pending.start=t[0];pending.end=t[1]}else expected="both"}
    else if(/SIM START/i.test(line)){if(t.length)pending.start=t[0];else expected="start"}
    else if(/SIM END/i.test(line)){if(t.length)pending.end=t[t.length-1];else expected="end"}
    else if(expected&&/^\s*\d{2}:?\d{2}(?:\s+\d{2}:?\d{2})?\s*$/.test(line)){if(expected==="both"&&t.length>=2){pending.start=t[0];pending.end=t[1]}else if(expected!=="both"&&t.length)pending[expected]=t[0];expected=""}
    else if(/SLOT/i.test(line)&&t.length>=2){pending.start=t[0];pending.end=t[1]}
    if(/INSTRUCTOR/i.test(line)&&!/^INSTRUCTOR\s*:?$/i.test(line))pending.instructor=line.replace(/\bINSTRUCTOR\b\s*:?/i,"").trim();
    if(/TRAINEE/i.test(line)){const name=line.replace(/\bTRAINEE\b\s*:?/gi,"").trim();if(name)pending.trainees=[pending.trainees,name].filter(Boolean).join("; ")}
    if(/B737[- ]?800/i.test(line))pending.aircraft="B737-800";
    const sl=line.match(/SLOT\s*(\d+)/i);if(sl)pending.slot=sl[1];
   }
  }
 }
 return out;
}
async function pdfText(file){
 const pdfjs=await import("https://cdnjs.cloudflare.com/ajax/libs/pdf.js/4.5.136/pdf.min.mjs");
 pdfjs.GlobalWorkerOptions.workerSrc="https://cdnjs.cloudflare.com/ajax/libs/pdf.js/4.5.136/pdf.worker.min.mjs";
 const doc=await pdfjs.getDocument({data:new Uint8Array(await file.arrayBuffer())}).promise;
 const lines=[];
 try{for(let p=1;p<=doc.numPages;p++){
   const page=await doc.getPage(p), text=await page.getTextContent(), groups=[];
   for(const item of text.items){if(!item.str?.trim())continue;const x=item.transform[4],y=item.transform[5];let g=groups.find(g=>Math.abs(g.y-y)<3);if(!g){g={y,parts:[]};groups.push(g)}g.parts.push({x,t:item.str})}
   groups.sort((a,b)=>b.y-a.y).forEach(g=>lines.push(g.parts.sort((a,b)=>a.x-b.x).map(p=>p.t).join(" ")));
 }}finally{await doc.destroy()}
 return lines.join("\n");
}
function loadScript(url){return new Promise((resolve,reject)=>{const s=document.createElement("script");s.src=url;s.onload=resolve;s.onerror=reject;document.head.append(s)})}

function calendarBlocks(canvas){
 const {width:w,height:h}=canvas, pix=canvas.getContext("2d").getImageData(0,0,w,h).data;
 const red=(x,y)=>{const i=(y*w+x)*4;return pix[i]>105&&pix[i]>pix[i+1]*1.65&&pix[i]>pix[i+2]*1.55&&pix[i+1]<115};
 // FSTD/LST simulator sessions are blue; dark-navy navigation is excluded.
 const blue=(x,y)=>{const i=(y*w+x)*4;return pix[i]<95&&pix[i+1]>=35&&pix[i+1]<145&&pix[i+2]>135&&pix[i+2]>pix[i+1]*1.15&&pix[i+2]>pix[i]*2.5};
 // Sample rows for red FFS/UPRT and blue FSTD/LST cards.
 const bands=[];let band=null;
 for(let y=0;y<h;y+=2){
  let runs=[],start=-1,last=-1;
  for(let x=0;x<w;x+=2)if(red(x,y)||blue(x,y)){
   if(start<0||x-last>Math.max(8,w*.007)){if(start>=0)runs.push([start,last]);start=x}last=x;
  }
  if(start>=0)runs.push([start,last]);
  runs=runs.filter(([a,b])=>b-a>w*.055);
  if(!runs.length){if(band&&y-band.last>8){bands.push(band);band=null}continue}
  if(!band)band={top:y,last:y,boxes:[]};
  band.last=y;
  for(const [a,b] of runs){let q=band.boxes.find(q=>Math.min(q.right,b)-Math.max(q.left,a)>Math.min(b-a,q.right-q.left)*.45);
   if(!q)band.boxes.push(q={left:a,right:b,top:y,bottom:y});
   q.left=Math.min(q.left,a);q.right=Math.max(q.right,b);q.bottom=y;
  }
 }
 if(band)bands.push(band);
 return bands.flatMap(b=>b.boxes).filter(q=>{const cw=q.right-q.left,ch=q.bottom-q.top;return cw>w*.055&&cw<w*.24&&ch>Math.max(14,h*.012)&&ch<cw*.85&&ch>cw*.23}).sort((a,b)=>a.top-b.top||a.left-b.left);
}
function cropCanvas(source,x,y,w,h,scale,invert=false){
 x=Math.max(0,Math.floor(x));y=Math.max(0,Math.floor(y));w=Math.min(source.width-x,Math.ceil(w));h=Math.min(source.height-y,Math.ceil(h));
 const c=document.createElement("canvas");c.width=Math.max(1,w*scale);c.height=Math.max(1,h*scale);
 const ctx=c.getContext("2d");ctx.fillStyle="#fff";ctx.fillRect(0,0,c.width,c.height);ctx.drawImage(source,x,y,w,h,0,0,c.width,c.height);
 if(invert){const d=ctx.getImageData(0,0,c.width,c.height);for(let i=0;i<d.data.length;i+=4){const a=d.data[i],b=d.data[i+1],z=d.data[i+2];const blueCard=a<95&&b>=35&&b<145&&z>135&&z>b*1.15&&z>a*2.5;const v=blueCard?255:Math.max(0,Math.min(255,255-(Math.min(b,z)-35)*1.4));d.data[i]=d.data[i+1]=d.data[i+2]=v}ctx.putImageData(d,0,0)}
 return c;
}
function cardTextToRow(raw,date){
 const clean=raw.toUpperCase().replace(/[–—]/g,"-");
 const matches=[...clean.matchAll(/\b(FBS|FFS|EDTO|LVO|RHS)\s*[-#.]?\s*([0-9]{1,2})\b/g)];
 const uprt=clean.match(/\bUPRT\s*([1-4])\s*(?:&|AND|\+|\/)\s*([1-4])\b/);
 const activity=uprt?subject(uprt[0]):/\bLST\b/.test(clean)?"LST":matches.length?subject(matches[matches.length-1][0]):"";
 const t=times(clean.replace(/\bB737[- ]?800\b/g,""));
 const slot=clean.match(/SLOT[\s\S]*?((?:[01]\d|2[0-3])[:.]?[0-5]\d)\s*[-–—]\s*((?:[01]\d|2[0-3])[:.]?[0-5]\d)/);
 const inst=raw.match(/INSTRUCTOR\s*[:;]?\s*([\s\S]*)/i);
 return {date,subject:activity,source:"Academy simulator",report:"",start:slot?clock(slot[1].replace(".",":")):t[0]||"",end:slot?clock(slot[2].replace(".",":")):t[1]||"",detail:"",instructor:inst?inst[1].replace(/\s+/g," ").trim():"",aircraft:/B737[- ]?800/i.test(raw)?"B737-800":"",slot:clean.match(/SLOT\s*(\d+)/)?.[1]||""};
}
// Academy calendars show grey dates belonging to adjacent months.
// A card must occupy its day-of-week column for the selected month:
// Dec 30 is Wednesday, while a false "Jan 30" would be Saturday.
function selectCalendarMonthCards(entries,month){
 const m=String(month||"").match(/^(\d{4})-(\d{2})$/);
 if(!m||entries.length<4)return entries;
 const year=Number(m[1]),mon=Number(m[2]);
 const valid=entries.map((entry,index)=>{
  const day=Number(String(entry.row?.date||"").slice(8,10));
  const maximum=new Date(year,mon,0).getDate();
  if(!Number.isInteger(day)||day<1||day>maximum)return null;
  const weekday=(new Date(year,mon-1,day).getDay()+6)%7;
  return {index,weekday,x:entry.card.left};
 }).filter(Boolean);
 if(valid.length<4)return entries;
 const pitches=[];
 for(let i=0;i<valid.length;i++)for(let j=i+1;j<valid.length;j++){
  const diff=valid[i].weekday-valid[j].weekday;
  if(!diff)continue;
  const pitch=(valid[i].x-valid[j].x)/diff;
  if(pitch>25&&pitch<900)pitches.push(pitch);
 }
 if(pitches.length<3)return entries;
 const median=items=>{
  const sorted=[...items].sort((a,b)=>a-b);
  return sorted[Math.floor(sorted.length/2)];
 };
 const pitch=median(pitches);
 const firstColumn=median(valid.map(item=>item.x-item.weekday*pitch));
 const tolerance=Math.max(18,pitch*.22);
 return entries.filter((entry,index)=>{
  const found=valid.find(item=>item.index===index);
  return !found||Math.abs(found.x-(firstColumn+found.weekday*pitch))<=tolerance;
 });
}
async function calendarImageRows(file,worker,raw){
 const img=new Image(),url=URL.createObjectURL(file);
 try{await new Promise((resolve,reject)=>{img.onload=resolve;img.onerror=reject;img.src=url});
 const c=document.createElement("canvas"),scale=Math.min(1,2200/img.naturalWidth);c.width=Math.round(img.naturalWidth*scale);c.height=Math.round(img.naturalHeight*scale);c.getContext("2d").drawImage(img,0,0,c.width,c.height);
 const cards=calendarBlocks(c);if(!cards.length)return [];
 const selected=$("cv-training-month").value,header=raw.match(/\b(January|February|March|April|May|June|July|August|September|October|November|December)\s+(20\d{2})\b/i);
 const month=header?dateISO("1 "+header[1]+" "+header[2]).slice(0,7):selected;
 const out=[];
 for(let i=0;i<cards.length;i++){
  const q=cards[i],w=q.right-q.left+1,h=q.bottom-q.top+1;
  message("Reading simulator card "+(i+1)+" of "+cards.length+"…");
  await worker.setParameters({tessedit_pageseg_mode:"7",tessedit_char_whitelist:"0123456789"});
  const dateCrop=cropCanvas(c,q.left-4,q.top-h*.43,w*.21,h*.42,4);
  const d=(await worker.recognize(dateCrop)).data.text.trim().match(/\b(?:0?[1-9]|[12]\d|3[01])\b/);
  await worker.setParameters({tessedit_pageseg_mode:"6",tessedit_char_whitelist:""});
  const text=(await worker.recognize(cropCanvas(c,q.left+3,q.top+3,w-6,h-6,4,true))).data.text;
  const row=cardTextToRow(text,d?dateISO(month+"-"+d[0].padStart(2,"0")):"");
  // Keep partial cards editable; never fabricate missing dates, subjects or times.
  out.push({row,card:q});
 }
 return selectCalendarMonthCards(out,month).map(entry=>entry.row);
 }finally{URL.revokeObjectURL(url)}
}


function academyDateText(raw){
 const m=String(raw||"").match(/\b(\d{1,2})\s*[-/. ]\s*(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\s*[-/. ]\s*(20\d{2}|\d{2})\b/i);
 return m?dateISO(m[1]+"-"+m[2]+"-"+(m[3].length===2?"20"+m[3]:m[3])):"";
}
function groupLines(values){
 const out=[];let a=null,b=null;
 for(const v of values){if(a===null){a=b=v}else if(v<=b+2){b=v}else{out.push(Math.round((a+b)/2));a=b=v}}
 if(a!==null)out.push(Math.round((a+b)/2));return out;
}
function groundTableGeometry(canvas){
 const {width:w,height:h}=canvas,p=canvas.getContext("2d").getImageData(0,0,w,h).data;
 const dark=(x,y)=>{const i=(y*w+x)*4;return Math.max(p[i],p[i+1],p[i+2])<150};
 const blue=(x,y)=>{const i=(y*w+x)*4,r=p[i],g=p[i+1],b=p[i+2];return r<75&&b>45&&b>r*1.6&&b>g*1.2};
 let best=0,by=0,headerRows=[];
 for(let y=0;y<h;y++){let n=0;for(let x=0;x<w;x+=2)if(blue(x,y))n++;if(n>w*.175)headerRows.push(y);if(n>best){best=n;by=y}}
 if(best<w*.175)return null;
 const band=[];for(let y=by;y<h&&headerRows.includes(y);y++)band.push(y);
 const top=band.at(-1)||by;
 let left=w,right=0;for(let x=0;x<w;x++)if(blue(x,by)){left=Math.min(left,x);right=Math.max(right,x)}
 if(right-left<w*.35)return null;
 let end=top,miss=0;for(let y=top+1;y<h;y++){
  let yes=false;for(let x=Math.max(0,left-4);x<=Math.min(w-1,left+4);x++)if(dark(x,y))yes=true;
  if(yes){end=y;miss=0}else if(++miss>8)break;
 }
 if(end-top<100)return null;
 let cols=[];for(let x=Math.max(0,left-5);x<=Math.min(w-1,right+5);x++){
  let n=0;for(let y=top;y<=end;y++)if(dark(x,y))n++;
  if(n>(end-top)*.55)cols.push(x)
 }
 cols=groupLines(cols);if(cols.length!==7)return null;
 const boundaries=[];
 for(let i=0;i<6;i++){
  const a=cols[i]+4,b=cols[i+1]-4,lines=[];
  for(let y=top;y<=end;y++){let n=0;for(let x=a;x<=b;x++)if(dark(x,y))n++;if(n>(b-a+1)*.65)lines.push(y)}
  let edges=groupLines(lines);if(!edges.length||edges[0]-top>5)edges.unshift(top);if(end-edges.at(-1)>5)edges.push(end);
  boundaries.push(edges);
 }
 if(boundaries[0].length<4||boundaries[0].length>42)return null;
 return {cols,top,end,boundaries};
}
function groundRowsFromWords(geo,words,scale){
 const {cols,top,boundaries}=geo;
 const tokens=words.filter(w=>w.text?.trim()&&w.bbox).map(w=>({t:w.text,x:cols[0]+(w.bbox.x0+w.bbox.x1)/2/scale,y:top+(w.bbox.y0+w.bbox.y1)/2/scale}));
 function textIn(x0,x1,y0,y1){
  const v=tokens.filter(t=>t.x>x0&&t.x<x1&&t.y>y0&&t.y<y1).sort((a,b)=>a.y-b.y);
  const lines=[];for(const t of v){let line=lines.find(l=>Math.abs(l.y-t.y)<4);if(!line){line={y:t.y,words:[]};lines.push(line)}line.words.push(t)}
  return lines.map(l=>l.words.sort((a,b)=>a.x-b.x).map(t=>t.t).join(" ")).join(" ").trim();
 }
 function cell(col,y){
  const edges=boundaries[col];for(let i=0;i<edges.length-1;i++)if(y>=edges[i]&&y<edges[i+1])return {text:textIn(cols[col],cols[col+1],edges[i],edges[i+1]),a:edges[i],b:edges[i+1]};
  return {text:"",a:0,b:0};
 }
 const dates=boundaries[0],rows=[];
 for(let i=0;i<dates.length-1;i++){
  const a=dates[i],b=dates[i+1],y=(a+b)/2;
  const date=academyDateText(cell(0,y).text);
  const from=clock(cell(1,y).text.replace(/\s/g,"")),to=clock(cell(2,y).text.replace(/\s/g,""));
  const subjectCell=cell(3,y),inst=cell(4,y),venue=cell(5,y);
  const shared=textIn(cols[1],cols[6],subjectCell.a,subjectCell.b);
  const special=!from&&!to?shared.match(/\b(OFF\s*DAY|PUBLIC\s*HOLIDAY)\b/i):null;
  const name=special?subject(special[0]):subject(subjectCell.text);
  rows.push({date,subject:name,source:"Academy ground",report:special?"":from,start:special?"":from,end:special?"":to,instructor:special?"":inst.text,venue:special?"":venue.text,detail:""});
 }
 return rows;
}

async function repairGroundCells(canvas,geo,rows,worker){
 const {cols,boundaries}=geo,cache=new Map();
 function bounds(col,y){const es=boundaries[col];for(let i=0;i<es.length-1;i++)if(y>=es[i]&&y<es[i+1])return [es[i],es[i+1]];return null}
 async function readCell(col,y,kind,lastCol=col){
  const limits=bounds(col,y);if(!limits)return "";
  const [a,b]=limits,key=[col,lastCol,a,b,kind].join("|");if(cache.has(key))return cache.get(key);
  const x0=cols[col]+3,x1=cols[lastCol+1]-3,y0=a+3,y1=b-3;
  if(x1<=x0||y1<=y0)return "";
  const scale=Math.min(5,1800/(x1-x0)),pad=18,c=document.createElement("canvas");
  c.width=Math.ceil((x1-x0)*scale)+pad*2;c.height=Math.ceil((y1-y0)*scale)+pad*2;
  const ctx=c.getContext("2d");ctx.fillStyle="#fff";ctx.fillRect(0,0,c.width,c.height);ctx.drawImage(canvas,x0,y0,x1-x0,y1-y0,pad,pad,c.width-pad*2,c.height-pad*2);
  const p=ctx.getImageData(0,0,c.width,c.height);
  for(let i=0;i<p.data.length;i+=4){const v=Math.min(255,Math.max(0,(Math.min(p.data[i],p.data[i+1],p.data[i+2])-70)*2));p.data[i]=p.data[i+1]=p.data[i+2]=v}
  ctx.putImageData(p,0,0);
  await worker.setParameters({tessedit_pageseg_mode:kind==="time"||kind==="date"||kind==="subject"?"7":"6",tessedit_char_whitelist:kind==="time"?"0123456789:":""});
  const value=(await worker.recognize(c)).data.text.trim().replace(/\s+/g," ");
  cache.set(key,value);return value;
 }
 const dates=boundaries[0],out=[];
 for(let i=0;i<rows.length;i++){
  const e={...rows[i]},y=(dates[i]+dates[i+1])/2;
  message("Checking ground school row "+(i+1)+" of "+rows.length+"…");
  if(!e.date)e.date=academyDateText(await readCell(0,y,"date"));
  if(!e.subject||(!e.report&&!e.end)){
   const candidate=subject(await readCell(3,y,"subject"));
   if(candidate&&!e.subject)e.subject=candidate;
   // Days off and holidays have a single cell spanning every non-date column.
   const sharedBounds=bounds(3,y);
   if(sharedBounds&&!e.report&&!e.end){
    const label=await readCell(3,y,"text",5);
    const special=label.match(/\b(?:OFF\s*DAY|PUBLIC\s*HOLIDAY)\b/i);
    if(special)e.subject=subject(special[0]);
   }
  }
  if(["OFF","PUBLIC HOLIDAY"].includes(e.subject)){Object.assign(e,{report:"",start:"",end:"",instructor:"",venue:""});out.push(e);continue}
  if(!e.report)e.report=clock((await readCell(1,y,"time")).replace(/\s/g,""));
  if(!e.start)e.start=e.report;
  if(!e.end)e.end=clock((await readCell(2,y,"time")).replace(/\s/g,""));
  if(!e.instructor)e.instructor=await readCell(4,y,"text");
  if(!e.venue)e.venue=await readCell(5,y,"text");
  out.push(e);
 }
 return out;
}

async function groundImageRows(file,worker){
 const url=URL.createObjectURL(file),img=new Image();
 try{
  await new Promise((resolve,reject)=>{img.onload=resolve;img.onerror=reject;img.src=url});
  const c=document.createElement("canvas"),ratio=Math.min(1,2200/img.naturalWidth);c.width=Math.round(img.naturalWidth*ratio);c.height=Math.round(img.naturalHeight*ratio);c.getContext("2d").drawImage(img,0,0,c.width,c.height);
  const geo=groundTableGeometry(c);if(!geo)return [];
  const {cols,top,end,boundaries}=geo,scale=Math.min(3,3300/(cols[6]-cols[0]));
  const composite=document.createElement("canvas");composite.width=Math.ceil((cols[6]-cols[0])*scale);composite.height=Math.ceil((end-top)*scale);
  const ctx=composite.getContext("2d");ctx.fillStyle="#fff";ctx.fillRect(0,0,composite.width,composite.height);
  ctx.drawImage(c,cols[0],top,cols[6]-cols[0],end-top,0,0,composite.width,composite.height);
  // Remove only physical table rules; do not erase text spanning merged cells.
  for(let col=0;col<6;col++)for(const y of boundaries[col])ctx.fillRect((cols[col]-cols[0])*scale,(y-top)*scale-2*scale,(cols[col+1]-cols[col])*scale,4*scale);
  for(const x of cols){
   // Vertical rules do not exist in the merged OFF DAY / PUBLIC HOLIDAY cells.
   const source=c.getContext("2d"),p=source.getImageData(Math.max(0,x-1),top,3,end-top).data;
   for(let j=0;j<end-top;j++){
    let n=0;for(let k=0;k<3;k++){const idx=(j*3+k)*4;if(Math.max(p[idx],p[idx+1],p[idx+2])<150)n++}
    // Only erase sustained vertical strokes, not characters crossing this column.
    if(n&&j>3&&j<end-top-4){
     let continuous=true;for(const offset of [-3,3]){let count=0;for(let k=0;k<3;k++){const idx=((j+offset)*3+k)*4;if(Math.max(p[idx],p[idx+1],p[idx+2])<150)count++}if(!count)continuous=false}
     if(continuous)ctx.fillRect((x-cols[0])*scale-scale,j*scale,2.5*scale,scale+1);
    }
   }
  }
  message("Reading ground school table and merged cells…");
  await worker.setParameters({tessedit_pageseg_mode:"11",tessedit_char_whitelist:""});
  const output=(await worker.recognize(composite)).data;
  const rows=groundRowsFromWords(geo,output.words||[],scale);
  const repaired=await repairGroundCells(c,geo,rows,worker);
  return repaired.some(e=>e.date&&e.subject)?repaired:[];
 }finally{URL.revokeObjectURL(url)}
}

async function imageText(file,source="auto"){
 if(!window.Tesseract)await loadScript("https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js");
 const worker=await Tesseract.createWorker("eng",1,{logger:m=>{if(m.status==="recognizing text")message("Reading screenshot: "+Math.round(m.progress*100)+"%")}});
 try{const raw=(await worker.recognize(file)).data.text;let rows=[];const ground=source==="Academy ground"||/GROUND\s*SCHOOL|COURSE\s*SUBJECTS/i.test(raw);if(ground||source==="auto"){try{rows=await groundImageRows(file,worker)}catch(err){console.warn("Ground table recognition failed",err)}}if(!rows.length&&!ground&&source!=="Academy ground"){try{rows=await calendarImageRows(file,worker,raw)}catch(err){console.warn("Calendar block recognition failed",err)}}return {raw,rows}}finally{await worker.terminate()}
}
const style=document.createElement("style");style.textContent=
"#cv-training{box-sizing:border-box;width:min(760px,calc(100vw - 24px));max-width:calc(100vw - 24px);max-height:88dvh;overflow-x:hidden;border:1px solid #a8b7c9;border-radius:16px;padding:16px;color:#172b45;background:#fff;overflow:auto}#cv-training::backdrop{background:#0009}[data-theme=dark] #cv-training{background:#172334;color:#eef4ff;border-color:#425670}#cv-training h2,#cv-training h3{margin:0 0 8px}#cv-training button,#cv-training input,#cv-training select,#cv-training textarea{font:inherit;color:inherit;background:transparent;border:1px solid #8294aa;border-radius:8px;padding:8px;max-width:100%;box-sizing:border-box}#cv-training button{cursor:pointer}#cv-training button:disabled{opacity:.5}#cv-training .cvt-primary{background:#0b5cab;color:white;border-color:#0b5cab}#cv-training label{display:grid;gap:4px;font-size:12px}#cv-training .cvt-fields{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}#cv-training .cvt-fields input{width:100%;min-width:0}#cv-training .cvt-edit,#cv-training .cvt-day{border:1px solid #8294aa66;border-radius:10px;padding:10px;margin:8px 0}#cv-training .cvt-edit-head,#cv-training .cvt-top{display:flex;align-items:center;justify-content:space-between;gap:8px}#cv-training .cvt-row{display:grid;grid-template-columns:1fr auto;gap:4px;padding:8px 0;border-bottom:1px solid #8294aa44}#cv-training .cvt-row small{grid-column:1/-1}#cv-training .cvt-row span{font-size:11px;color:#6281a1}#cv-training em{font-size:11px;font-style:normal;color:#b76c00}#cv-training p{font-size:13px;margin:8px 0}#cv-training .cvt-actions{display:flex;flex-wrap:wrap;gap:8px;margin:10px 0}#cv-training summary{cursor:pointer;font-weight:bold}#cv-training-preview{max-width:100%;max-height:300px;object-fit:contain}#cv-training-status{min-height:18px}#cv-training textarea{width:100%;min-height:80px}#cv-training small{font-size:12px}#cv-training .cvt-upload{display:grid;gap:8px;margin:12px 0}#cv-training .cvt-upload-buttons{display:grid;grid-template-columns:1fr 1fr;gap:8px}#cv-training .cvt-upload-buttons button{min-height:48px;font-size:16px;font-weight:600;white-space:normal}#cv-training input:not([type=file]),#cv-training textarea,#cv-training select{min-width:0;font-size:16px}#cv-training label{min-width:0}#cv-training [hidden]{display:none!important}#cv-training .cvt-calendar{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:3px;margin:12px 0}#cv-training .cvt-cell{min-width:0;min-height:49px;padding:3px;display:flex;flex-direction:column;align-items:stretch;gap:3px;font-size:11px;text-align:left;overflow:hidden}#cv-training .cvt-cell span{font-size:9px;line-height:1.15;padding:3px 2px;border-radius:3px;overflow-wrap:anywhere;color:white}#cv-training .cvt-sim{background:#b91c1c}#cv-training .cvt-ground{background:#0b5cab}#cv-training .cvt-off{background:#64748b}#cv-training .cvt-weekday{text-align:center;font-size:11px}#cv-training .cvt-file{border:1px solid #8294aa66;border-radius:8px;padding:8px;margin:5px 0;overflow-wrap:anywhere}#cv-training .cvt-file summary{font-size:13px}#cv-training .cvt-file-preview{max-width:100%;max-height:240px;object-fit:contain}";
style.textContent+="#cv-training .cvt-save-bar{position:sticky;bottom:-16px;margin:12px -16px -16px;padding:10px 16px max(12px,env(safe-area-inset-bottom));background:inherit;box-shadow:0 -5px 16px #0002;border-top:1px solid #8294aa66;display:grid;gap:6px;z-index:2}#cv-training .cvt-save-bar button{width:100%;min-height:44px}#cv-training .cvt-fields{grid-template-columns:repeat(2,minmax(0,1fr))}#cv-training .cvt-fields label{min-width:0}#cv-training .cvt-fields input,#cv-training .cvt-fields select{width:100%;min-width:0;max-width:100%;box-sizing:border-box}#cv-training .cvt-edit.cvt-invalid{border:2px solid #d97706}";
style.textContent+="#cv-training .cvt-selected-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin:8px 0}#cv-training .cvt-selected-file{border:1px solid #8294aa66;border-radius:10px;padding:8px;display:grid;gap:6px;min-width:0;overflow-wrap:anywhere}#cv-training .cvt-selected-file img{width:100%;height:116px;object-fit:contain;background:#64748b20;border-radius:6px}#cv-training .cvt-selected-file button{min-height:36px}#cv-training #cv-training-process{width:100%;min-height:44px}";
style.textContent+="#cv-training .cvt-preview-header{display:grid;gap:4px;margin:14px 0 8px}#cv-training .cvt-draft-summary{display:grid;grid-template-columns:52px minmax(0,1fr) auto;align-items:center;gap:7px;font-size:13px;min-height:32px}#cv-training .cvt-draft-summary b{overflow-wrap:anywhere}#cv-training .cvt-draft-summary small{font-size:11px;white-space:nowrap}#cv-training details.cvt-edit{padding:7px 9px;margin:4px 0}#cv-training details.cvt-edit[open] .cvt-edit-head{margin:8px 0}#cv-training .cvt-fields input,#cv-training .cvt-fields select{display:block;min-inline-size:0!important;max-inline-size:100%!important;width:100%!important;box-sizing:border-box!important}#cv-training input[type=date],#cv-training input[type=time]{-webkit-appearance:none;appearance:none}#cv-training input::-webkit-date-and-time-value{text-align:left} @media(max-width:480px){#cv-training .cvt-fields{grid-template-columns:minmax(0,1fr)}}";
document.head.append(style);
const dialog=document.createElement("dialog");dialog.id="cv-training";
dialog.innerHTML='<div class="cvt-top"><div><small>CREWVIEW • INTEGRATED BETA</small><h2>Add roster</h2></div><button id="cv-training-close" type="button">Close</button></div><label>Training month<input id="cv-training-month" type="month"></label><p id="cv-training-warning"></p><details open><summary>Import roster files</summary><p>Select multiple screenshots or PDFs, check the selected file previews, then choose Process selected files. You can add more files before saving. CrewView extracts the roster automatically and shows a compact preview before saving. Screenshots are read in your browser; OCR downloads its engine and language data on first use. Simulator report time defaults to one hour before SIM start unless supplied by the roster. Check the preview against your roster.</p><label>Roster type<select id="cv-training-source"><option value="auto">Auto-detect</option><option value="iFlight">iFlight official PDF</option><option>Academy ground</option><option>Academy simulator</option></select></label><div class="cvt-upload"><b>Upload roster</b><div class="cvt-upload-buttons"><button class="cvt-primary" id="cv-training-photo-btn" type="button">📷 Upload Photos</button><button id="cv-training-pdf-btn" type="button">📄 Upload PDFs</button></div><input id="cv-training-photo" type="file" accept="image/*" multiple hidden><input id="cv-training-file" type="file" accept="application/pdf,.pdf" multiple hidden><button id="cv-training-mixed-btn" type="button">＋ Add mixed files (PDFs &amp; photos)</button><input id="cv-training-mixed" type="file" accept="application/pdf,.pdf,image/*" multiple hidden><small id="cv-training-filename">Select multiple files or add another batch.</small><div id="cv-training-selection" hidden></div><button id="cv-training-reset-batch" type="button">Clear unsaved import batch</button><div id="cv-training-files"></div></div><p id="cv-training-status" role="status"></p><div id="cv-training-draft"></div></details><details><summary>Saved roster sources &amp; discrepancies</summary><p id="cv-training-summary"></p><p>iFlight takes priority. Academy entries supplement matching duties or fill unassigned dates.</p><div id="cv-training-calendar" hidden></div><div id="cv-training-list"></div></details><details><summary>Manage Academy imports</summary><p>Remove Academy entries for selected month only. iFlight data will remain unchanged.</p><button id="cv-training-clear" type="button">Clear Academy month</button></details><div class="cvt-save-bar"><small id="cv-training-save-status" role="status">Select roster files to begin.</small><button class="cvt-primary" id="cv-training-commit" type="button" disabled>Add to CrewView</button><button id="cv-training-partial" type="button" hidden>Save valid entries only</button></div>';
document.body.append(dialog);
const month=new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Kuala_Lumpur",year:"numeric",month:"2-digit"}).formatToParts(new Date());
$("cv-training-month").value=month.find(p=>p.type==="year").value+"-"+month.find(p=>p.type==="month").value;
$("cv-training-open").onclick=()=>{render();dialog.showModal()};
$("cv-main-import")?.addEventListener("click",()=>$("cv-training-open").click());
$("cv-training-close").onclick=()=>dialog.close();
$("cv-training-month").onchange=render;

$("cv-training-photo-btn").onclick=()=>$("cv-training-photo").click();
$("cv-training-pdf-btn").onclick=()=>$("cv-training-file").click();
$("cv-training-mixed-btn").onclick=()=>$("cv-training-mixed").click();
function addExtracted(rows,fileName="",fileId=""){
 let added=0;
 for(const row of rows){
  const n=normalized(row);
  const duplicate=n.date&&n.subject&&draft.find(x=>key(normalized(x))===key(n)||sameSession(normalized(x),n));
  if(duplicate){Object.assign(duplicate,combineSession(duplicate,n));continue;}
  draft.push({...autoReport(row),fileName,fileId});added++;
 }
 return added;
}
function renderFiles(){
 $("cv-training-files").innerHTML=batchFiles.map(f=>'<details class="cvt-file"><summary>'+esc(f.name)+' · '+esc(f.status)+'</summary>'+
 (f.url?'<img class="cvt-file-preview" src="'+esc(f.url)+'" alt="Source screenshot">':'')+
 (f.raw?'<label>Extracted text<textarea data-file-text="'+esc(f.id)+'">'+esc(f.raw)+'</textarea></label><button type="button" data-reparse="'+esc(f.id)+'" '+(busy?"disabled":"")+'>Extract edited text</button>':'')+
 (f.error?'<p>'+esc(f.error)+'</p>':'')+
 '<button type="button" data-file-remove="'+esc(f.id)+'" '+(busy?"disabled":"")+'>Remove file and its unsaved entries</button></details>').join("");
}
function setBusy(value){
 busy=value;
 for(const id of ["cv-training-photo-btn","cv-training-pdf-btn","cv-training-mixed-btn","cv-training-photo","cv-training-file","cv-training-mixed","cv-training-month","cv-training-source","cv-training-reset-batch"])$(id).disabled=value;
 renderFiles();renderDraft();
}
$("cv-training-files").addEventListener("input",e=>{
 const f=batchFiles.find(x=>x.id===e.target.dataset.fileText);if(f)f.raw=e.target.value;
});
$("cv-training-files").addEventListener("click",e=>{
 if(busy)return;
 const f=batchFiles.find(x=>x.id===(e.target.dataset.fileRemove||e.target.dataset.reparse));if(!f)return;
 if(e.target.dataset.fileRemove){
  if(f.url)URL.revokeObjectURL(f.url);
  batchFiles=batchFiles.filter(x=>x!==f);draft=draft.filter(x=>x.fileId!==f.id);
 }else{
  const rows=parseText(f.raw,f.source);
  if(!rows.length){message("No entries recognized in "+f.name);return}
  // Re-extraction is explicit and only replaces drafts from this file.
  draft=draft.filter(x=>x.fileId!==f.id);
  f.status=addExtracted(rows,f.name,f.id)+" new drafts";f.error="";
 }
 renderFiles();renderDraft();
});

function renderSelection(){
 const host=$("cv-training-selection");host.hidden=!pendingFiles.length;
 host.innerHTML=pendingFiles.length?'<b>Confirm selected files ('+pendingFiles.length+')</b><p>Only these files will be processed. Remove anything that is not a roster.</p><div class="cvt-selected-grid">'+pendingFiles.map(f=>'<div class="cvt-selected-file">'+(f.url?'<img src="'+esc(f.url)+'" alt="Selected image preview">':'<span>📄 PDF document</span>')+'<small>'+esc(f.name)+'</small><button type="button" data-unselect="'+esc(f.id)+'">Remove</button></div>').join("")+'</div><button class="cvt-primary" id="cv-training-process" type="button">Process '+pendingFiles.length+' selected file(s)</button>':'';
 renderDraft();
}
$("cv-training-selection").addEventListener("click",e=>{
 if(busy)return;
 const id=e.target.dataset.unselect;
 if(id){const f=pendingFiles.find(x=>x.id===id);if(f?.url)URL.revokeObjectURL(f.url);pendingFiles=pendingFiles.filter(x=>x.id!==id);renderSelection();}
 else if(e.target.id==="cv-training-process"){const entries=pendingFiles;pendingFiles=[];renderSelection();processSelected(entries);}
});
$("cv-training-reset-batch").onclick=()=>{
 if(busy)return;
 if((pendingFiles.length||batchFiles.length||draft.length)&&!confirm("Clear all unsaved files and draft entries? Saved rosters will not be removed."))return;
 for(const f of [...pendingFiles,...batchFiles])if(f.url)URL.revokeObjectURL(f.url);
 pendingFiles=[];batchFiles=[];draft=[];renderSelection();renderFiles();renderDraft();$("cv-training-partial").hidden=true;
 $("cv-training-filename").textContent="Select multiple files or add another batch.";
 message("Unsaved import cleared. Saved CrewView rosters are unchanged.");
};
function handleUpload(e){
 const files=Array.from(e.target.files||[]);if(!files.length||busy)return;
 const source=$("cv-training-source").value;
 const entries=files.map((file,i)=>{
  const image=file.type.startsWith("image/")||/\.(png|jpe?g|webp|heic|heif|gif|bmp|tiff?)$/i.test(file.name)||e.target.id==="cv-training-photo";
  const pdf=file.type==="application/pdf"||/\.pdf$/i.test(file.name)||e.target.id==="cv-training-file";
  return {file,image,pdf,id:Date.now()+"-"+Math.random().toString(36).slice(2)+"-"+i,name:file.name||"Selected roster",source,status:"Queued",url:image?URL.createObjectURL(file):"",raw:"",error:""};
 });
 pendingFiles.push(...entries);e.target.value="";renderSelection();
 $("cv-training-filename").textContent=pendingFiles.length+" awaiting confirmation · "+batchFiles.length+" already processed";
 message("Check the selected thumbnails before processing.");
 $("cv-training-selection").scrollIntoView({block:"nearest",behavior:"smooth"});
}
function isRosterEvidence(raw,rows,source){
 const t=String(raw||"");
 const header=/GROUND\s*SCHOOL|COURSE\s*SUBJECTS|FLIGHT\s*SIMULATOR\s*ROSTER|SIMULATOR\s*ROSTER|MAB\s*ACADEMY.*ROSTER/i.test(t);
 const simulator=/\b(?:(?:FBS|FFS|RHS|EDTO|LVO)\s*[-#]?\s*\d+|UPRT\s*[1-4]\s*(?:&|AND|\+|\/)\s*[1-4]|LST)\b/i.test(t)&&/\b(?:SLOT|SIM\s*(?:START|END)|REPORTING\s*TIME|INSTRUCTOR)\b/i.test(t);
 const ground=/\b(?:CLASSROOM|COURSE\s*SUBJECTS|GROUND\s*SCHOOL|OFF\s*DAY|PUBLIC\s*HOLIDAY)\b/i.test(t)&&/\b\d{1,2}\s*[-/. ]\s*(?:JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|OCT|NOV|DEC)\s*[-/. ]\s*(?:20\d{2}|\d{2})\b/i.test(t);
 const grounded=rows.some(e=>e.date&&e.subject&&((e.source==="Academy simulator"&&/^(?:(?:FBS|FFS|RHS|EDTO|LVO)\s+\d+|UPRT [1-4]&[1-4]|LST)$/.test(e.subject)&&e.start&&e.end)||(e.source==="Academy ground"&&/^(CBT|PERFORMANCE|SYSTEM EXAM|LVO\s*\/\s*EDTO|PBN\s*\/\s*RNP AR|RVSM|AVSEC|SEP|OFF|PUBLIC HOLIDAY)$/.test(e.subject))));
 return header||simulator||ground||grounded;
}
async function processSelected(entries){
 if(!entries.length||busy)return;
 setBusy(true);
 batchFiles.push(...entries);
 let count=0,failed=0;
 try{
  for(let i=0;i<entries.length;i++){
   const f=entries[i];f.status="Reading";renderFiles();
   $("cv-training-filename").textContent="Processing file "+(i+1)+" of "+entries.length+" · "+f.name;
   message("Reading "+f.name+"…");
   try{
    if(!f.image&&!f.pdf)throw Error("Unsupported file type. Select a PDF or image.");
    const result=f.image?await imageText(f.file,f.source):{raw:await pdfText(f.file),rows:[]};
    f.raw=result.raw;
    if(f.pdf&&(f.source==="iFlight"||(/\bRoster\s*Report\b/i.test(f.raw)&&!/GROUND\s*SCHOOL|FLIGHT\s*SIMULATOR\s*ROSTER/i.test(f.raw))||(/\bFH\s*:\s*\d+:\d{2}/i.test(f.raw)&&/\bDH\s*:\s*\d+:\d{2}/i.test(f.raw)))){
     if(typeof window.crewViewImportOfficialPDF!=="function")throw Error("Official roster importer is not ready. Use normal PDF upload.");
     const imported=await window.crewViewImportOfficialPDF(f.file);f.status="iFlight imported"+(imported?.month?" · "+imported.month:"");continue;
    }
    if(f.source==="iFlight")throw Error("Select an original iFlight PDF for this roster type.");
    const rows=result.rows.length?result.rows:parseText(f.raw,f.source);
    if(!isRosterEvidence(f.raw,rows,f.source)){f.status="Skipped — not recognised as roster";f.error="";continue;}
    const added=addExtracted(rows,f.name,f.id);count+=added;
    const incomplete=rows.map(normalized).filter(e=>!validDraft(e)).length;
    f.status=rows.length?added+" new drafts"+(rows.length>added?" · "+(rows.length-added)+" duplicates skipped":"")+(incomplete?" · "+incomplete+" incomplete":""):"Needs review";
    if(!rows.length){failed++;f.error="No entries recognized. Try the original PDF or a clearer, cropped roster screenshot."}else if(incomplete){failed++;f.error="Some extracted entries have missing dates, subjects or times. Correct the draft fields before saving."}
   }catch(err){failed++;f.status="Could not read";f.error=String(err.message||err)}
   finally{delete f.file;renderFiles();renderDraft()}
  }
 }finally{
  setBusy(false);
  $("cv-training-filename").textContent=batchFiles.length+" file(s) added. You can upload more before saving.";
  message("Batch finished: "+count+" new drafts from "+entries.length+" file(s). "+(failed?failed+" file(s) need attention. ":"")+"Check the preview, then add to CrewView.");
  if(draft.length)$("cv-training-draft").scrollIntoView({block:"nearest",behavior:"smooth"});
  else if(entries.some(f=>f.status.startsWith("iFlight imported"))&&!failed)dialog.close();
 }
}
$("cv-training-file").onchange=handleUpload;
$("cv-training-photo").onchange=handleUpload;
$("cv-training-mixed").onchange=handleUpload;
$("cv-training-draft").addEventListener("input",e=>{const el=e.target;if(el.dataset.field&&draft[+el.dataset.index]){const i=+el.dataset.index,k=el.dataset.field;draft[i][k]=el.value;if(k==="report")draft[i].reportCalculated=false;if(k==="start"||k==="report"||k==="source"){draft[i]=autoReport(draft[i]);const report=$("cv-training-draft").querySelector(`[data-index="${i}"][data-field="report"]`);if(report&&k!=="report")report.value=draft[i].report||"";}}});
$("cv-training-draft").addEventListener("click",e=>{if(e.target.dataset.remove!==undefined){draft.splice(+e.target.dataset.remove,1);renderDraft()}});

function validDraft(e){return Boolean(e.date&&e.subject&&["Academy ground","Academy simulator"].includes(e.source)&&(["OFF","PUBLIC HOLIDAY"].includes(e.subject)||(e.report&&e.start&&e.end)))}
function commitDrafts(partial=false){
 if(busy||pendingFiles.length)return;
 const allRows=draft.map(normalized),conflicts=revisionConflicts(allRows.filter(validDraft));
 if(conflicts.length){message("Conflicting simulator revisions in this batch. Remove the older draft for each repeated session before saving. No rosters changed.");renderDraft();message("Conflicting simulator revisions in this batch. Remove the older draft before saving.");return;}
 const bad=allRows.map((e,i)=>validDraft(e)?-1:i).filter(i=>i>=0);
 for(const f of batchFiles){const linked=draft.filter(e=>e.fileId===f.id);if(linked.length&&linked.every(e=>validDraft(normalized(e)))&&f.error?.startsWith("Some extracted entries")){f.error="";f.status=linked.length+" reviewed entries";}}
 renderFiles();
 if(!partial&&(bad.length||batchFiles.some(f=>f.error))){
  const first=bad[0];
  for(const node of $("cv-training-draft").querySelectorAll("[data-draft-index]"))node.classList.toggle("cvt-invalid",bad.includes(Number(node.dataset.draftIndex)));
  $("cv-training-partial").hidden=!allRows.some(validDraft);
  message(bad.length?bad.length+" entries are missing a date, activity or timing. Fix the highlighted entries, or save valid entries only.":"Some files need attention. Check them, or choose Save valid entries only.");
  if(first!==undefined){const node=$("cv-training-draft").querySelector(`[data-draft-index="${first}"]`);if(node){node.open=true;node.scrollIntoView({block:"center",behavior:"smooth"});}}
  return;
 }
 const rows=allRows.filter(validDraft);if(!rows.length){message("No valid entries to save yet.");return}
 const latest=read(KEY,data),old=data;
 const result=revisionMerge(Array.isArray(latest.events)?latest.events:data.events,rows);
 const choices={...(latest.choices||{})};for(const d of result.affected)delete choices[d];
 data={...latest,events:result.events,choices};
 if(!save()){data=old;return}
 const targetMonth=rows[0].date.slice(0,7);
 draft=partial?draft.filter((e,i)=>bad.includes(i)):[];
 if(!partial||(!draft.length&&!batchFiles.some(f=>f.error))){for(const f of batchFiles)if(f.url)URL.revokeObjectURL(f.url);batchFiles=[];}
 renderFiles();$("cv-training-filename").textContent="Saved "+rows.length+" entries. Add more files whenever needed.";renderDraft();render();$("cv-training-partial").hidden=true;
 message("Saved "+rows.length+" entries to CrewView."+(result.changes.length?" "+result.changes.length+" simulator session(s) updated; old revisions replaced.":"")+(draft.length?" Unresolved drafts kept for correction.":""));
 dialog.close();window.dispatchEvent(new CustomEvent("crewview-training-updated",{detail:{month:targetMonth}}));
}
$("cv-training-commit").onclick=()=>commitDrafts(false);
$("cv-training-partial").onclick=()=>commitDrafts(true);
$("cv-training-calendar").addEventListener("click",e=>{const b=e.target.closest("[data-day]");if(b)$("cvt-day-"+b.dataset.day)?.scrollIntoView({block:"nearest",behavior:"smooth"})});
$("cv-training-list").addEventListener("change",e=>{const date=e.target.dataset.choice;if(!date)return;const signature=all().filter(x=>x.date===date).map(key).sort().join(";");if(e.target.value)data.choices[date]={key:e.target.value,signature};else delete data.choices[date];save();render();window.dispatchEvent(new CustomEvent("crewview-training-updated",{detail:{month:date.slice(0,7)}}))});
$("cv-training-clear").onclick=()=>{const month=$("cv-training-month").value;if(!month||!confirm("Clear Academy entries for "+month+"?"))return;data.events=data.events.filter(e=>!e.date.startsWith(month));for(const d of Object.keys(data.choices))if(d.startsWith(month))delete data.choices[d];save();render();window.dispatchEvent(new CustomEvent("crewview-training-updated",{detail:{month}}))};
window.addEventListener("storage",e=>{if(dialog.open&&e.key?.startsWith("crewview-roster"))render()});
})();
