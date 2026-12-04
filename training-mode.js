
(() => {
"use strict";
const KEY="crewview-training-v1", MONTHS="Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" ");
const $=id=>document.getElementById(id);
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
function read(key,fallback){try{return JSON.parse(localStorage.getItem(key)||"null")??fallback}catch{return fallback}}
let data=read(KEY,{events:[],choices:{}}), draft=[], imageUrl="";
if(!Array.isArray(data.events))data={events:[],choices:{}};
data.choices=data.choices||{};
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
 const sim=t.match(/\b(FBS|FFS|EDTO|LVO|RHS)\s*[-#]?\s*(\d+)\b/);
 return sim?sim[1]+" "+sim[2]:t;
}
function times(s){return [...String(s).matchAll(/(?<!\d)(?:[01]\d|2[0-3])[:.]?[0-5]\d(?!\d)/g)].map(x=>clock(x[0].replace(".",":")))}
function normalized(e){return {date:dateISO(e.date),subject:subject(e.subject),source:e.source,report:clock(e.report),start:clock(e.start),end:clock(e.end),detail:String(e.detail||"").trim()}}
function key(e){return [e.source,e.date,e.subject,e.report,e.start,e.end].join("|")}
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
function message(t){$("cv-training-status").textContent=t}
function row(e){return '<div class="cvt-row"><b>'+esc(e.subject)+'</b><span>'+esc(e.source)+'</span><small>'+esc([e.report?"Report "+e.report:"",e.start?"Start "+e.start:"",e.end?"End "+e.end:"",e.detail].filter(Boolean).join(" · ")||"Timing not supplied")+'</small></div>'}
function render(){
 const month=$("cv-training-month").value, events=all().filter(e=>e.date.startsWith(month));
 let out="",count=0;const groups={};events.forEach(e=>(groups[e.date]??=[]).push(e));
 for(const [date,es] of Object.entries(groups).sort(([a],[b])=>a.localeCompare(b))){
  const problem=es.some((e,i)=>es.slice(i+1).some(f=>conflict(e,f)));
  const signature=es.map(key).sort().join(";"), selected=data.choices[date], resolved=problem&&selected?.signature===signature&&es.some(e=>key(e)===selected.key);
  if(problem&&!resolved)count++;
  out+='<article class="cvt-day"><h3>'+esc(new Date(date+"T12:00:00").toLocaleDateString("en-GB",{weekday:"short",day:"numeric",month:"short"}))+(problem?' <em>'+ (resolved?"Reviewed":"Review discrepancy")+'</em>':"")+'</h3>';
  out+=es.map(e=>row(e)+(resolved&&key(e)===selected.key?'<small>✓ Preferred entry</small>':"")).join("");
  if(problem)out+='<label>Confirm preferred entry<select data-choice="'+esc(date)+'"><option value="">Unresolved</option>'+es.map(e=>'<option value="'+esc(key(e))+'" '+(resolved&&selected.key===key(e)?"selected":"")+'>'+esc(e.source+" — "+e.subject+" "+(e.report||""))+'</option>').join("")+'</select></label>';
  out+="</article>";
 }
 $("cv-training-list").innerHTML=out||'<p>No imported activities for this month. Blank dates are not off days.</p>';
 $("cv-training-summary").textContent=events.length+" source entries · "+count+" dates to review";
 const lib=read("crewview-roster-library-v2",{});
 $("cv-training-warning").textContent=Object.values(lib.rosters||{}).some(s=>s.rosterTimeBasis==="UTC"||s.rosterTimeBasis==="SLT")?"UTC/station-local iFlight snapshots are excluded until time conversion is supported. Use local-time roster for comparison.":"iFlight entries are read-only from your saved CrewView roster. Import iFlight using the normal CrewView upload.";
}
function addDraft(e={}){draft.push({date:"",subject:"",source:$("cv-training-source").value==="auto"?"Academy simulator":$("cv-training-source").value,report:"",start:"",end:"",detail:"",...e});renderDraft()}
function renderDraft(){
 $("cv-training-draft").innerHTML=draft.map((e,i)=>'<div class="cvt-edit"><div class="cvt-edit-head"><b>Entry '+(i+1)+'</b><button type="button" data-remove="'+i+'">Remove</button></div><div class="cvt-fields">'+[["date","Date","date"],["subject","Activity","text"],["report","Report","time"],["start","Session start","time"],["end","End","time"],["detail","Instructor / classroom / notes","text"]].map(([k,label,type])=>'<label>'+label+'<input type="'+type+'" data-index="'+i+'" data-field="'+k+'" value="'+esc(e[k])+'"></label>').join("")+'<label>Source<select data-index="'+i+'" data-field="source">'+["Academy ground","Academy simulator"].map(v=>'<option '+(e.source===v?"selected":"")+'>'+v+'</option>').join("")+'</select></label></div></div>').join("");
 $("cv-training-commit").disabled=!draft.length;
}
function parseText(raw,source){
 const lines=raw.split(/\r?\n/).map(s=>s.trim()).filter(Boolean);
 const out=[];let currentDate="",pending=null,month=$("cv-training-month").value,expected="";
 const chosen=source==="auto"?(/\b(?:FBS|FFS)\s*\d\b|SIM START|SIMULATOR ROSTER/i.test(raw)?"Academy simulator":"Academy ground"):source;
 if(chosen==="Academy ground"){
  
  for(const line of lines){
   const m=line.match(/^\s*(\d{1,2}[- ](?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[- ](?:20\d{2}))/i);
   if(!m)continue;
   const d=dateISO(m[1]),rest=line.slice(m[0].length);
   const a=rest.match(/\b(?:CBT|PERFORMANCE|SYSTEM EXAM|LVO\s*\/\s*EDTO|PBN\s*\/\s*RNP AR|RVSM|AVSEC|SEP|OFF DAY|PUBLIC HOLIDAY)\b/i);
   // Blank subject cells may belong to vertically merged PDF cells; require manual verification.
   const t=times(rest);
   out.push({date:d,subject:a?subject(a[0]):"",source:chosen,report:t[0]||"",start:"",end:t[1]||"",detail:""});
  }
 }else{
  for(const line of lines){
   const d=dateISO(line);if(d){currentDate=d;pending=null;expected=""}
   const sim=line.match(/\b(FBS|FFS|RHS|EDTO|LVO)\s*[-#]?\s*(\d+)\b/i);
   if(sim){expected="";const day=line.match(/^\s*(\d{1,2})\s+(?:B737|FBS|FFS)/i);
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
    if(/INSTRUCTOR\s*:/i.test(line))pending.detail=line.split(/INSTRUCTOR\s*:/i)[1].trim();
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
async function imageText(file){
 if(!window.Tesseract)await loadScript("https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js");
 const worker=await Tesseract.createWorker("eng",1,{logger:m=>{if(m.status==="recognizing text")message("Reading screenshot: "+Math.round(m.progress*100)+"%")}});
 try{return (await worker.recognize(file)).data.text}finally{await worker.terminate()}
}
const style=document.createElement("style");style.textContent=
"#cv-training{box-sizing:border-box;width:min(760px,calc(100vw - 24px));max-width:calc(100vw - 24px);max-height:88dvh;overflow-x:hidden;border:1px solid #a8b7c9;border-radius:16px;padding:16px;color:#172b45;background:#fff;overflow:auto}#cv-training::backdrop{background:#0009}[data-theme=dark] #cv-training{background:#172334;color:#eef4ff;border-color:#425670}#cv-training h2,#cv-training h3{margin:0 0 8px}#cv-training button,#cv-training input,#cv-training select,#cv-training textarea{font:inherit;color:inherit;background:transparent;border:1px solid #8294aa;border-radius:8px;padding:8px;max-width:100%;box-sizing:border-box}#cv-training button{cursor:pointer}#cv-training button:disabled{opacity:.5}#cv-training .cvt-primary{background:#0b5cab;color:white;border-color:#0b5cab}#cv-training label{display:grid;gap:4px;font-size:12px}#cv-training .cvt-fields{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}#cv-training .cvt-fields input{width:100%;min-width:0}#cv-training .cvt-edit,#cv-training .cvt-day{border:1px solid #8294aa66;border-radius:10px;padding:10px;margin:8px 0}#cv-training .cvt-edit-head,#cv-training .cvt-top{display:flex;align-items:center;justify-content:space-between;gap:8px}#cv-training .cvt-row{display:grid;grid-template-columns:1fr auto;gap:4px;padding:8px 0;border-bottom:1px solid #8294aa44}#cv-training .cvt-row small{grid-column:1/-1}#cv-training .cvt-row span{font-size:11px;color:#6281a1}#cv-training em{font-size:11px;font-style:normal;color:#b76c00}#cv-training p{font-size:13px;margin:8px 0}#cv-training .cvt-actions{display:flex;flex-wrap:wrap;gap:8px;margin:10px 0}#cv-training summary{cursor:pointer;font-weight:bold}#cv-training-preview{max-width:100%;max-height:300px;object-fit:contain}#cv-training-status{min-height:18px}#cv-training textarea{width:100%;min-height:80px}#cv-training small{font-size:12px}#cv-training .cvt-upload{display:grid;gap:8px;margin:12px 0}#cv-training .cvt-upload-buttons{display:grid;grid-template-columns:1fr 1fr;gap:8px}#cv-training .cvt-upload-buttons button{min-height:48px;font-size:16px;font-weight:600;white-space:normal}#cv-training input:not([type=file]),#cv-training textarea,#cv-training select{min-width:0;font-size:16px}#cv-training label{min-width:0}#cv-training [hidden]{display:none!important}";
document.head.append(style);
const dialog=document.createElement("dialog");dialog.id="cv-training";
dialog.innerHTML='<div class="cvt-top"><div><small>CREWVIEW • BETA</small><h2>Training Mode</h2></div><button id="cv-training-close" type="button">Close</button></div><label>Training month<input id="cv-training-month" type="month"></label><p id="cv-training-warning"></p><details open><summary>Import Academy roster</summary><p>Upload a PDF or screenshot, or paste roster text. Extracted entries are drafts; review every date, subject and time before saving. Screenshots are read in your browser; OCR downloads its engine and language data on first use. Calendar grids may need manual entry.</p><label>Roster type<select id="cv-training-source"><option value="auto">Auto-detect</option><option>Academy ground</option><option>Academy simulator</option></select></label><div class="cvt-upload"><b>Upload roster</b><div class="cvt-upload-buttons"><button class="cvt-primary" id="cv-training-photo-btn" type="button">📷 Upload Photo</button><button id="cv-training-pdf-btn" type="button">📄 Upload PDF</button></div><input id="cv-training-photo" type="file" accept="image/*" hidden><input id="cv-training-file" type="file" accept="application/pdf,.pdf" hidden><small id="cv-training-filename">Choose a screenshot from Photos or a PDF from Files.</small></div><img id="cv-training-preview" alt="Uploaded roster preview" hidden><label>Extracted / pasted text<textarea id="cv-training-text" placeholder="Paste Academy roster text here"></textarea></label><div class="cvt-actions"><button id="cv-training-parse" type="button">Extract entries</button><button id="cv-training-add" type="button">+ Manual entry</button></div><p id="cv-training-status" role="status"></p><div id="cv-training-draft"></div><button class="cvt-primary" id="cv-training-commit" type="button" disabled>Save reviewed entries</button></details><p id="cv-training-summary"></p><div id="cv-training-list"></div><details><summary>Manage Academy imports</summary><p>Remove Academy entries for selected month only. iFlight data will remain unchanged.</p><button id="cv-training-clear" type="button">Clear Academy month</button></details>';
document.body.append(dialog);
const month=new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Kuala_Lumpur",year:"numeric",month:"2-digit"}).formatToParts(new Date());
$("cv-training-month").value=month.find(p=>p.type==="year").value+"-"+month.find(p=>p.type==="month").value;
$("cv-training-open").onclick=()=>{render();dialog.showModal()};
$("cv-training-close").onclick=()=>dialog.close();
$("cv-training-month").onchange=render;
$("cv-training-add").onclick=()=>addDraft({date:$("cv-training-month").value+"-01"});
$("cv-training-parse").onclick=()=>{const source=$("cv-training-source").value;const rows=parseText($("cv-training-text").value,source);draft.push(...rows);renderDraft();message(rows.length?"Extracted "+rows.length+" draft entries. Verify against the original, especially merged cells and calendar dates.":"No entries recognized. Add manually using the source preview.")};
$("cv-training-photo-btn").onclick=()=>$("cv-training-photo").click();
$("cv-training-pdf-btn").onclick=()=>$("cv-training-file").click();
async function handleUpload(e){
 const file=e.target.files?.[0];if(!file)return;
 if(imageUrl)URL.revokeObjectURL(imageUrl);const preview=$("cv-training-preview");preview.hidden=true;
 const image=e.target.id==="cv-training-photo"||file.type.startsWith("image/");if(image){imageUrl=URL.createObjectURL(file);preview.src=imageUrl;preview.hidden=false}
 $("cv-training-filename").textContent=file.name||"Selected roster";
 $("cv-training-text").value="";
 e.target.disabled=true;$("cv-training-parse").disabled=true;$("cv-training-photo-btn").disabled=true;$("cv-training-pdf-btn").disabled=true;
 try{message("Reading roster…");$("cv-training-text").value=image?await imageText(file):await pdfText(file);message("Text ready. Select Extract entries and review. If nothing was read, enter manually.")}
 catch(err){message("Could not read file automatically. Use manual entry or paste text. "+String(err.message||err))}
 finally{e.target.disabled=false;$("cv-training-parse").disabled=false;$("cv-training-photo-btn").disabled=false;$("cv-training-pdf-btn").disabled=false;e.target.value=""}
}
$("cv-training-file").onchange=handleUpload;
$("cv-training-photo").onchange=handleUpload;
$("cv-training-draft").addEventListener("input",e=>{const el=e.target;if(el.dataset.field&&draft[+el.dataset.index])draft[+el.dataset.index][el.dataset.field]=el.value});
$("cv-training-draft").addEventListener("click",e=>{if(e.target.dataset.remove!==undefined){draft.splice(+e.target.dataset.remove,1);renderDraft()}});
$("cv-training-commit").onclick=()=>{
 const rows=draft.map(normalized);
 if(rows.some(e=>!e.date||!e.subject||!["Academy ground","Academy simulator"].includes(e.source))){message("Every entry needs a valid date, activity and source.");return}
 const combined=[...data.events];
 // Exact repeats are deduplicated; differing same-source revisions remain visible until reviewed.
 for(const e of rows){const idx=combined.findIndex(x=>key(x)===key(e));if(idx>=0)combined[idx]=e;else combined.push(e)}
 const old=data.events;data.events=combined;
 if(!save()){data.events=old;return}
 draft=[];renderDraft();render();message("Saved reviewed entries locally. Original iFlight roster unchanged.");
};
$("cv-training-list").addEventListener("change",e=>{const date=e.target.dataset.choice;if(!date)return;const signature=all().filter(x=>x.date===date).map(key).sort().join(";");if(e.target.value)data.choices[date]={key:e.target.value,signature};else delete data.choices[date];save();render()});
$("cv-training-clear").onclick=()=>{const month=$("cv-training-month").value;if(!month||!confirm("Clear Academy entries for "+month+"?"))return;data.events=data.events.filter(e=>!e.date.startsWith(month));for(const d of Object.keys(data.choices))if(d.startsWith(month))delete data.choices[d];save();render()};
window.addEventListener("storage",e=>{if(dialog.open&&e.key?.startsWith("crewview-roster"))render()});
})();
