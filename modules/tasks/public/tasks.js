/* Office Tasks — the page. Moved from the Hostinger app (MULLET156/TDC-Office-Tasks index.html) into the
   TDC Office suite: the header, login, "Logging as", theme and logo now come from the Dashboard (shell.js),
   and the page uses the suite's classes (DESIGN.md §8). The checklist, schedule rules, subtasks, Downtime,
   the log, import and export work as before. The schedule rules are in sched.js, shared with the server's tiles.
   No inline scripts (CONTRACT §6). */
(function(){
"use strict";
const $=s=>document.querySelector(s);
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const BASE=document.body.dataset.base||"";
const MODE=document.body.dataset.viewMode==="settings"?"settings":"main";
const LISTS=[{k:"daily",label:"Daily",title:"Daily"},{k:"weekly",label:"Weekly",title:"Weekly"},{k:"monthly",label:"Monthly",title:"Monthly"},{k:"quarterly",label:"Quarterly",title:"Quarterly"},{k:"yearly",label:"Yearly",title:"Yearly"},{k:"downtime",label:"Downtime",title:"Downtime"}];
const FREQS=TaskSched.FREQS,SOON_MAX=TaskSched.SOON_MAX;
const S={tasks:[],log:[],loaded:{t:false,l:false,s:false},canWrite:true,canEdit:false,me:null,open:null,confirm:null,tab:"today",hist:"",q:"",ff:"",
  grp:(()=>{try{return localStorage.getItem("tdc-grp")==="status"?"status":"freq"}catch(e){return "freq"}})(),
  db:null,resets:{},rulesRaw:{},clinic:null,ownClinic:null,officeDays:null,RULE:TaskSched.rulesFrom({}),clearing:false,older:[],olderDone:false,dl:null,imp:null,impRemove:false,impBusy:false};
const K=TaskSched.make(S);
const {pad,iso,parse,todayISO,DAYN,DAYF,WEEK,MONN,QN,QM,openDays,ownDays,taskDays,daysLost,hasOwnDays,daysText,ownWday,wdayLost,ownDueBy,mdParts,mdText,
  DUEBY_OK,calMonths,ownQs,QS_OK,DAYS_OK,fmt,fmtLong,lastFor,statusOf,sorted,FRANK,byDowntime,byFreq,SUB_ID,subsOf,subBase,liveChecks}=K;
const logName=e=>e.taskId?((S.tasks.find(t=>t.id===e.taskId)||{}).name||"Removed task"):`All ${e.scope} tasks`;
const allLog=()=>{const m=new Map();for(const e of [...S.older,...S.log])m.set(e.id,e);return [...m.values()]};
/* Who's logging: the person signed in to the Dashboard. */
const getMe=()=>(S.me&&S.me.initials)||"";
/* The Dashboard's office days (Settings → Office) win over this module's own clinic days. */
function applyClinic(){S.clinic=S.officeDays||S.ownClinic||null}

/* ---------- data: the ONLY code that reaches the server (POST <base>/api, lib/app.js) ----------
   The rest of the page reads and writes through S.db: doc/collection calls on tasks, log and settings,
   the same as on Hostinger. Open pages check for changes every few seconds. */
const STORE=(function(){
  const API=BASE+"/api";
  let pollT=null,refreshT=null,busy=false,pollRev=-1;
  const listeners=new Set();
  const E=(code,message)=>({code,message});
  async function call(op,payload,bg){
    let r,j;
    const headers={"Content-Type":"application/json"};
    if(bg)headers["X-TDC-Background"]="1"; /* CONTRACT §6: timed requests don't keep an idle user logged in */
    try{r=await fetch(API,{method:"POST",credentials:"same-origin",cache:"no-store",headers,body:JSON.stringify({op,...(payload||{})})})}
    catch(e){throw E("unavailable","No connection to the server.")}
    if(r.status===401){throw E("signed_out","Your Dashboard login ended. Reload the page to sign in again.")}
    try{j=await r.json()}catch(e){throw E("unavailable","The server sent an unexpected reply.")}
    if(!j||!j.ok){const err=(j&&j.error)||"unavailable";throw E(err==="invalid_argument"?"invalid_argument":err==="bad_request"?"invalid_argument":"unavailable",(j&&j.message)||"Something went wrong.")}
    return j;
  }
  const docSnap=(id,exists,data)=>({id,exists,data:()=>exists?data:undefined});
  const qSnap=docs=>({docs,size:docs.length,empty:!docs.length});
  function split(p){const x=String(p).split("/");if(x.length!==2)throw new TypeError("Document paths look like collection/id");return x}
  function readOf(L){return L.kind==="doc"?{kind:"get",col:L.col,id:L.id}:{kind:"query",col:L.col,where:L.q.where,orderBy:L.q.orderBy,limit:L.q.limit}}
  function deliver(L,res){if(!listeners.has(L))return;if(L.kind==="doc")L.next(docSnap(L.id,res.exists,res.data||{}));else L.next(qSnap(res.docs.map(d=>docSnap(d.id,true,d.data))))}
  function refreshAll(bg){
    if(busy)return refreshSoon();busy=true;
    const Ls=[...listeners];
    return call("multi",{reads:Ls.map(readOf)},bg).then(j=>{pollRev=j.rev;Ls.forEach((L,i)=>deliver(L,j.results[i]))},e=>{for(const L of Ls)if(listeners.has(L)&&L.err)L.err(e)}).finally(()=>{busy=false});
  }
  function refreshSoon(){clearTimeout(refreshT);refreshT=setTimeout(()=>refreshAll(false),60)}
  async function poll(){
    try{const j=await call("rev",null,true);if(j.rev!==pollRev)await refreshAll(true)}
    catch(e){for(const L of listeners)if(L.err&&L.kind==="query"&&L.col==="tasks")L.err(e)}
  }
  function schedule(){clearTimeout(pollT);pollT=setTimeout(async()=>{await poll();schedule()},document.visibilityState==="visible"?6000:30000)}
  document.addEventListener("visibilitychange",()=>{if(document.visibilityState==="visible"){poll();schedule()}});
  window.addEventListener("online",()=>{poll()});
  async function write(op,payload){const j=await call(op,payload);refreshSoon();return j}
  function docRef(col,id){
    return {id,path:col+"/"+id,
      get:()=>call("get",{col,id}).then(j=>docSnap(id,j.exists,j.data||{})),
      set:d=>write("set",{col,id,data:d}).then(()=>{}),
      update:d=>write("update",{col,id,data:d}).then(()=>{}),
      delete:()=>write("delete",{col,id}).then(()=>{}),
      onSnapshot(next,err){const L={kind:"doc",col,id,next,err};listeners.add(L);refreshSoon();return()=>listeners.delete(L)}};
  }
  function query(col,q){
    return {path:col,
      where:(f,op,v)=>query(col,{...q,where:[...q.where,[f,op,v]]}),
      orderBy:(f,dir)=>query(col,{...q,orderBy:[f,dir||"asc"]}),
      limit:n=>query(col,{...q,limit:n}),
      get:()=>call("query",{col,where:q.where,orderBy:q.orderBy,limit:q.limit}).then(j=>qSnap(j.docs.map(d=>docSnap(d.id,true,d.data)))),
      onSnapshot(next,err){const L={kind:"query",col,q,next,err};listeners.add(L);refreshSoon();return()=>listeners.delete(L)},
      doc:id=>docRef(col,id),
      add:d=>write("add",{col,data:d}).then(j=>docRef(col,j.id))};
  }
  const db={collection:c=>query(c,{where:[],orderBy:null,limit:1000}),doc:p=>{const [c,id]=split(p);return docRef(c,id)}};
  const downloads={async save({filename,data}){
    const blob=data instanceof Blob?data:new Blob([data],{type:/\.json$/i.test(filename)?"application/json":/\.csv$/i.test(filename)?"text/csv":"application/octet-stream"});
    const url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download=filename;document.body.appendChild(a);a.click();a.remove();
    setTimeout(()=>URL.revokeObjectURL(url),4000);return {status:"saved"}}};
  async function start(){
    for(let i=0;;i++){try{const me=await call("me");schedule();return me}catch(e){if(e.code==="signed_out"||i>=4)throw e;await new Promise(r=>setTimeout(r,1500*(i+1)))}}
  }
  async function batch(writes){for(let i=0;i<writes.length;i+=150){await call("batch",{writes:writes.slice(i,i+150)})}refreshSoon()}
  return {db,downloads,start,batch};
})();

/* ---------- toast (the suite's, from shell.js) ---------- */
function toast(msg,undo){
  if(window.TDC&&TDC.toast){TDC.toast(msg,undo?{action:"Undo",onAction:undo,ms:6000}:{ms:6000});return}
}

/* ---------- sound (on this device; the header's Sound button) ---------- */
let AC=null,lastS=-1;
function soundOn(){try{return localStorage.getItem("tdc-sound")!=="off"}catch(e){return true}}
function primeAudio(){if(!soundOn())return;try{AC=AC||new (window.AudioContext||window.webkitAudioContext)();if(AC.state==="suspended")AC.resume()}catch(e){AC=null}}
function tone(f,t0,dur,type,vol){const o=AC.createOscillator(),g=AC.createGain();o.type=type||"sine";o.frequency.setValueAtTime(f,t0);g.gain.setValueAtTime(0.0001,t0);g.gain.exponentialRampToValueAtTime(vol||.18,t0+.015);g.gain.exponentialRampToValueAtTime(0.0001,t0+dur);o.connect(g);g.connect(AC.destination);o.start(t0);o.stop(t0+dur+.05)}
const SOUNDS=[
  t=>[523.25,659.25,783.99].forEach((f,i)=>tone(f,t+i*.09,.35)),
  t=>{tone(1318.5,t,.9,"sine",.15);tone(2637,t,.6,"sine",.05)},
  t=>{tone(880,t,.12,"triangle");tone(1174.66,t+.11,.2,"triangle")},
  t=>[1567.98,2093,2637,3135.96].forEach((f,i)=>tone(f,t+i*.05,.25,"sine",.08)),
  t=>{tone(392,t,.12,"square",.05);tone(392,t+.13,.12,"square",.05);tone(523.25,t+.26,.45,"square",.06)},
  t=>{const o=AC.createOscillator(),g=AC.createGain();o.frequency.setValueAtTime(400,t);o.frequency.exponentialRampToValueAtTime(1200,t+.18);g.gain.setValueAtTime(.0001,t);g.gain.exponentialRampToValueAtTime(.15,t+.02);g.gain.exponentialRampToValueAtTime(.0001,t+.3);o.connect(g);g.connect(AC.destination);o.start(t);o.stop(t+.35)}
];
const FINISH=t=>[523.25,659.25,783.99,1046.5].forEach((f,i)=>tone(f,t+i*.11,.55,"sine",.16));
function playDone(finished){if(window.TDC&&window.TDC.sound){window.TDC.sound(finished?"finish":"chime");return}/* the suite's shared, quieter sounds (Ryan, 2026-12-14) */if(!soundOn()||!AC)return;try{const t0=AC.currentTime+.02;
  if(finished){FINISH(t0);return}
  let i;do{i=Math.floor(Math.random()*SOUNDS.length)}while(i===lastS&&SOUNDS.length>1);lastS=i;SOUNDS[i](t0)}catch(e){}}
function renderSnd(){const b=document.getElementById("snd");if(!b)return;const on=soundOn();
  const lbl=on?"Sound on":"Sound off";for(const n of [...b.childNodes])if(n.nodeType===3)n.remove();b.appendChild(document.createTextNode(lbl));b.title=lbl}

/* ---------- writes ---------- */
async function logDone(taskIds,scope,date,note){
  const initials=getMe();
  const db=S.db; if(!db)return;
  const entry={date,initials,note:note||"",at:new Date().toISOString(),taskId:scope?null:taskIds[0],scope:scope||null,...(scope?{taskIds}:{})};
  try{
    const ref=await db.collection("log").add(entry);
    const prev={};
    for(const id of taskIds){
      const t=S.tasks.find(x=>x.id===id); if(!t)continue; prev[id]=t.lastDone||null;
      if(!t.lastDone||!t.lastDone.date||date>=t.lastDone.date){
        await db.doc("tasks/"+id).update({lastDone:{date,initials,note:note||"",logId:ref.id,at:entry.at}});
      }
    }
    S.open=null; render();
    const lists=[...new Set(taskIds.map(id=>(S.tasks.find(x=>x.id===id)||{}).list).filter(Boolean))];
    const finished=date===todayISO()&&lists.some(k=>{const ts=S.tasks.filter(t=>t.list===k&&!taskIds.includes(t.id)&&!t.off&&!["opt","wait"].includes(statusOf(t).s));return ts.length>0&&ts.every(t=>statusOf(t).s==="ok")});
    playDone(finished);
    const what=scope?`All ${scope} tasks`:(S.tasks.find(x=>x.id===taskIds[0])||{}).name;
    toast(`Logged: ${what} · ${initials}`,async()=>{
      try{await ref.delete();for(const id in prev){await db.doc("tasks/"+id).update({lastDone:prev[id]})}toast("Removed from the log.")}catch(e){toast("Couldn't undo. Try removing it from the completion log.")}
    });
  }catch(e){ writeFail(e) }
}
function writeFail(e){
  if(e&&e.code==="signed_out")toast(e.message);
  else if(e&&e.code==="invalid_argument")toast(e.message&&/owners and admins/.test(e.message)?e.message:"That didn't save. Someone may have just changed or removed this item. Check it and try again.");
  else toast("That didn't save. Check your connection and try again.");
}
async function removeEntry(id){
  const e=allLog().find(x=>x.id===id); if(!e)return;
  try{
    await S.db.doc("log/"+id).delete();
    S.older=S.older.filter(x=>x.id!==id);
    const affected=S.tasks.filter(t=>t.lastDone&&t.lastDone.logId===id);
    for(const t of affected){
      const rest=S.log.filter(x=>x.id!==id&&(x.at||"")>=(S.resets[t.list]||"")&&(x.taskId===t.id||(!x.taskId&&x.scope===t.list&&(!x.taskIds||x.taskIds.includes(t.id))))).sort((a,b)=>b.date.localeCompare(a.date));
      const r=rest[0]; await S.db.doc("tasks/"+t.id).update({lastDone:r?{date:r.date,initials:r.initials,note:r.note||"",logId:r.id,at:r.at||""}:null});
    }
    S.confirm=null; toast("Entry removed.");
  }catch(err){writeFail(err)}
}
const canRemove=e=>S.canEdit||(S.me&&e.by&&e.by===S.me.user);

async function resetList(k){
  const doneNow=S.tasks.filter(t=>t.list===k&&!["new","opt"].includes(statusOf(t).s));
  if(!doneNow.length){S.confirm=null;render();toast(`No ${k} tasks are marked done right now, so there was nothing to reset.`);return}
  try{
    const now=new Date().toISOString();
    await STORE.batch([{op:"set",col:"settings",id:"resets",data:{...S.resets,[k]:now}},...S.tasks.filter(x=>x.list===k&&x.lastDone).map(t=>({op:"update",col:"tasks",id:t.id,data:{lastDone:null}}))]);
    S.confirm=null;S.open=null;toast(`Reset ${doneNow.length} ${k} task${doneNow.length===1?"":"s"} to not done. Past entries stay in the completion log.`);
  }catch(e){writeFail(e)}
}

async function loadOlder(){let oldest=null;for(const e of allLog())if(e.at&&(!oldest||e.at<oldest))oldest=e.at;if(!oldest)return;
  try{const s=await S.db.collection("log").where("at","<",oldest).orderBy("at","desc").limit(500).get();S.older=S.older.concat(s.docs.map(d=>({id:d.id,...d.data()})));if(s.size<500)S.olderDone=true;render();toast(s.size?`Loaded ${s.size} older entries.`:"No older entries.")}catch(e){toast("Couldn't load older entries. Try again.")}}
async function fetchAllLog(){let out=[],cur=null;for(let i=0;i<50;i++){let q=S.db.collection("log");if(cur)q=q.where("at","<",cur);const s=await q.orderBy("at","desc").limit(1000).get();out=out.concat(s.docs.map(d=>({id:d.id,...d.data()})));if(s.size<1000)break;cur=s.docs[s.docs.length-1].data().at}return out}
async function exportLog(q){
  try{toast("Preparing the export…");let rows=await fetchAllLog();if(q)rows=rows.filter(e=>(logName(e)+" "+e.initials+" "+(e.note||"")).toLowerCase().includes(q));if(!rows.length){toast("No entries match that search.");return}rows.sort((a,b)=>(a.date||"").localeCompare(b.date||"")||(a.at||"").localeCompare(b.at||""));
    const lines=[["Date","Task","Initials","Note","Logged at"].map(csvCell).join(",")].concat(rows.map(e=>[e.date,logName(e),e.initials,e.note||"",e.at||""].map(csvCell).join(",")));
    await S.dl.save({filename:`TDC task log${q?" - "+q.replace(/[^\w ]+/g,"").trim().slice(0,40):""} ${todayISO()}.csv`,data:lines.join("\r\n")});toast(`Exported ${rows.length} entr${rows.length===1?"y":"ies"}${q?" matching “"+q+"”":""}.`)}
  catch(e){toast("The export didn't finish. Try again.")}}
async function clearOld(months){const c=new Date();c.setMonth(c.getMonth()-months);const cut=c.toISOString();let n=0;
  try{for(let i=0;i<100;i++){const s=await S.db.collection("log").where("at","<",cut).limit(150).get();if(!s.size)break;await STORE.batch(s.docs.map(d=>({op:"delete",col:"log",id:d.id})));n+=s.size;if(s.size<150)break}
    S.older=S.older.filter(e=>(e.at||"")>=cut);S.confirm=null;render();toast(n?`Removed ${n} entries older than ${months/12} year${months>12?"s":""}.`:"There's nothing that old to remove.")}catch(e){writeFail(e)}}

/* ---------- import & export ----------
   Import takes the Hostinger app's Full backup (.json) as it is: tasks and log entries keep their ids, so
   importing the same backup again (or a newer one) only adds what's new. Team initials and the logo in it are
   not used here (the Dashboard has those). */
const ID_OK=v=>typeof v==="string"&&/^[A-Za-z0-9_\-.~:@+]{1,191}$/.test(v)&&v!=="."&&v!=="..";
const FREQ_OK=f=>FREQS.find(x=>x.toLowerCase()===String(f||"").trim().toLowerCase());
const csvCell=v=>{let t=String(v??"");if(/^[=+\-@]/.test(t))t="'"+t;return `"${t.replace(/"/g,'""')}"`};
const unq=v=>String(v??"").replace(/^'(?=[=+\-@])/,"").trim();
function parseCSV(text){const rows=[];let row=[],cell="",q=false;text=text.replace(/^﻿/,"");
  for(let i=0;i<text.length;i++){const c=text[i];
    if(q){if(c==='"'){if(text[i+1]==='"'){cell+='"';i++}else q=false}else cell+=c}
    else if(c==='"')q=true;else if(c===","){row.push(cell);cell=""}
    else if(c==="\n"||c==="\r"){if(c==="\r"&&text[i+1]==="\n")i++;row.push(cell);rows.push(row);row=[];cell=""}
    else cell+=c}
  if(cell!==""||row.length){row.push(cell);rows.push(row)}
  return rows.filter(r=>r.some(x=>x.trim()!==""))}
async function exportBackup(){
  try{toast("Preparing the backup…");const log=await fetchAllLog();
    const data={app:"TDC Office Tasks",kind:"backup",version:1,exportedAt:new Date().toISOString(),tasks:S.tasks.map(t=>({...t})),settings:{clinic:S.ownClinic,rules:S.rulesRaw,resets:S.resets},log};
    await S.dl.save({filename:`TDC tasks backup ${todayISO()}.json`,data:JSON.stringify(data,null,1)});
    toast(`Backup saved: ${data.tasks.length} tasks and ${log.length} log entr${log.length===1?"y":"ies"}.`)}
  catch(e){toast("The backup didn't finish. Try again.")}}
async function exportTasks(){
  const ts=S.tasks.slice().sort((a,b)=>{const fa=a.freq==="Optional"?(a.trackFreq||"Monthly"):a.freq,fb=b.freq==="Optional"?(b.trackFreq||"Monthly"):b.freq;return ((FRANK[fa]??9)-(FRANK[fb]??9))||((a.order??0)-(b.order??0))});
  const lines=[["Task","Frequency","Status","Days","Due by","Subtasks"].map(csvCell).join(",")].concat(ts.map(t=>[t.name,t.freq==="Optional"?(t.trackFreq||"Monthly"):t.freq,(t.off||t.freq==="Optional")?"Off":"On",hasOwnDays(t)?daysText(taskDays(t)," "):ownWday(t)!=null?DAYN[t.wday]:ownQs(t)?ownQs(t).map(q=>QN[q-1]).join(" "):"",ownDueBy(t)?mdText(t.dueBy):"",subsOf(t).map(x=>x.name).join("; ")].map(csvCell).join(",")));
  try{await S.dl.save({filename:`TDC task list ${todayISO()}.csv`,data:lines.join("\r\n")});toast(`Exported ${ts.length} tasks.`)}
  catch(e){toast("The export didn't finish. Try again.")}}
async function planImport(file){
  let text;try{text=await file.text()}catch(e){toast("Couldn't read that file.");return}
  const name=file.name||"file";
  if(/\.json$/i.test(name)||/^\s*\{/.test(text)){
    let d;try{d=JSON.parse(text)}catch(e){toast("That file isn't a valid tracker backup.");return}
    if(!d||!Array.isArray(d.tasks)){toast("That file isn't a tracker backup.");return}
    const tasks=d.tasks.filter(t=>t&&ID_OK(t.id)&&typeof t.name==="string"&&t.name.trim()&&typeof t.freq==="string");
    if(!tasks.length){toast("That backup has no tasks in it.");return}
    const have=new Set(S.tasks.map(t=>t.id)),inFile=new Set(tasks.map(t=>t.id));
    const log=(Array.isArray(d.log)?d.log:[]).filter(e=>e&&ID_OK(e.id)&&typeof e.date==="string");
    toast("Checking the log…");let haveLog;try{haveLog=new Set((await fetchAllLog()).map(e=>e.id))}catch(e){toast("Couldn't check the current log. Try again.");return}
    S.imp={kind:"backup",file:name,tasks,log,settings:(d.settings&&typeof d.settings==="object")?d.settings:{},
      newT:tasks.filter(t=>!have.has(t.id)).length,upd:tasks.filter(t=>have.has(t.id)).length,extra:S.tasks.filter(t=>!inFile.has(t.id)).length,
      newL:log.filter(e=>!haveLog.has(e.id)).length,exportedAt:typeof d.exportedAt==="string"?d.exportedAt:""};
  }else{
    const rows=parseCSV(text);if(!rows.length){toast("That file is empty.");return}
    const head=rows[0].map(h=>unq(h).toLowerCase());
    let ti=head.findIndex(h=>["task","task name","name"].includes(h)),fi=head.findIndex(h=>["frequency","freq"].includes(h)),si=head.findIndex(h=>["status","on/off","on"].includes(h)),di=head.findIndex(h=>["days","day","days of week"].includes(h)),bi=head.findIndex(h=>["due by","due date","due"].includes(h)),ui=head.findIndex(h=>["subtasks","sub-tasks","subtask"].includes(h));
    let body=rows.slice(1);if(ti<0){ti=0;fi=1;si=2;di=3;bi=4;ui=5;body=rows}
    const byName=new Map(S.tasks.map(t=>[t.name.trim().toLowerCase(),t]));const seen=new Set();
    const items=[];let skipped=0;
    for(const r of body){const nm=unq(r[ti]).replace(/\s+/g," ").slice(0,120);if(!nm||seen.has(nm.toLowerCase()))continue;seen.add(nm.toLowerCase());
      const raw=fi>=0?unq(r[fi]):"";const f=FREQ_OK(raw);if(raw&&!f){skipped++;continue}
      const st=si>=0?unq(r[si]).toLowerCase():"";const off=/^(off|no|n|false|0)$/.test(st)?true:/^(on|yes|y|true|1)$/.test(st)?false:null;
      const days=di>=0&&r.length>di?DAYS_OK(unq(r[di])):undefined;
      const qs=di>=0&&r.length>di?QS_OK(unq(r[di])):undefined;
      let dueBy=bi>=0&&r.length>bi?DUEBY_OK(unq(r[bi])):undefined;if(dueBy===undefined&&bi>=0&&r.length>bi&&!unq(r[bi]))dueBy=null;
      const subN=ui>=0&&r.length>ui?[...new Set(unq(r[ui]).split(/[;\n]/).map(x=>x.replace(/\s+/g," ").trim().slice(0,60)).filter(Boolean))].slice(0,30):undefined;
      const ex=byName.get(nm.toLowerCase());items.push({name:nm,freq:f||null,off,days,qs,dueBy,subN,ex:ex?ex.id:null})}
    if(!items.length&&!skipped){toast("No tasks found in that file. It needs a Task column.");return}
    S.imp={kind:"csv",file:name,items,newT:items.filter(i=>!i.ex).length,upd:items.filter(i=>i.ex).length,skipped};
  }
  S.impRemove=false;render();
  const box=document.querySelector(".tk-imp");if(box)box.scrollIntoView({block:"center",behavior:"smooth"})}
async function applyImport(){const p=S.imp;if(!p||S.impBusy)return;S.impBusy=true;render();
  try{
    if(p.kind==="backup"){
      await STORE.batch(p.tasks.map(t=>{const {id,...data}=t;return {op:"set",col:"tasks",id,data}}));
      let removed=0;if(S.impRemove){const keep=new Set(p.tasks.map(t=>t.id));const gone=S.tasks.filter(t=>!keep.has(t.id));if(gone.length)await STORE.batch(gone.map(t=>({op:"delete",col:"tasks",id:t.id})));removed=gone.length}
      const st=p.settings,w=[];
      if(Array.isArray(st.clinic)){const days=st.clinic.filter(d=>Number.isInteger(d)&&d>=0&&d<7);if(days.length)w.push({op:"set",col:"settings",id:"clinic",data:{days}})}
      if(st.rules&&typeof st.rules==="object"&&!Array.isArray(st.rules))w.push({op:"set",col:"settings",id:"rules",data:st.rules});
      if(st.resets&&typeof st.resets==="object"&&!Array.isArray(st.resets)){const rz={};for(const k in st.resets)if(typeof st.resets[k]==="string")rz[k]=st.resets[k];w.push({op:"set",col:"settings",id:"resets",data:rz})}
      if(w.length)await STORE.batch(w);
      const have=new Set((await fetchAllLog()).map(e=>e.id));let added=0;
      {const lw=p.log.filter(e=>!have.has(e.id)).map(e=>{const {id,...data}=e;return {op:"set",col:"log",id,data}});if(lw.length)await STORE.batch(lw);added=lw.length}
      toast(`Imported ${p.tasks.length} tasks and the schedule settings${removed?`, removed ${removed} task${removed===1?"":"s"}`:""}, and added ${added} log entr${added===1?"y":"ies"}.`);
    }else{
      let max=Math.max(0,...S.tasks.map(t=>t.order||0)),a=0,u=0;
      for(const it of p.items){
        if(it.ex){const t=S.tasks.find(x=>x.id===it.ex);if(!t)continue;const up={};
          if(it.freq&&(it.freq!==t.freq||it.freq.toLowerCase()!==t.list)){up.freq=it.freq;up.list=it.freq.toLowerCase()}
          if(it.off!==null&&!!t.off!==it.off)up.off=it.off;
          if((up.freq||t.freq)==="Quarterly"){if(it.qs!==undefined&&JSON.stringify(ownQs(t))!==JSON.stringify(it.qs))up.quarters=it.qs}
          else if(it.days!==undefined){const ef=up.freq||t.freq;
            if(ef==="Weekly"){const wd=it.days?it.days[0]:null;if((Number.isInteger(t.wday)?t.wday:null)!==wd)up.wday=wd}
            else if(JSON.stringify(t.days??null)!==JSON.stringify(it.days))up.days=it.days}
          if(it.subN!==undefined){const cur=subsOf(t);if(cur.map(x=>x.name).join("\n")!==it.subN.join("\n"))up.subs=it.subN.map(n=>cur.find(x=>x.name===n)||{id:"s"+Math.random().toString(36).slice(2,9),name:n})}
          if(it.dueBy!==undefined&&(up.freq||t.freq)==="Yearly"&&(t.dueBy??null)!==it.dueBy)up.dueBy=it.dueBy;
          if(t.freq==="Optional"&&it.off===false&&!up.freq){const f=t.trackFreq||"Monthly";up.freq=f;up.list=f.toLowerCase()}
          if(Object.keys(up).length){await S.db.doc("tasks/"+t.id).update(up);u++}}
        else{const f=it.freq||"Monthly";await S.db.collection("tasks").add({name:it.name,freq:f,list:f.toLowerCase(),order:++max,off:it.off===true,...(f==="Quarterly"?(it.qs?{quarters:it.qs}:{}):it.days?(f==="Weekly"?{wday:it.days[0]}:{days:it.days}):{}),...(it.dueBy&&f==="Yearly"?{dueBy:it.dueBy}:{}),...(it.subN&&it.subN.length?{subs:it.subN.map(n=>({id:"s"+Math.random().toString(36).slice(2,9),name:n}))}:{})});a++}}
      toast(`Added ${a} task${a===1?"":"s"} and updated ${u}.`);
    }
    S.imp=null;S.impRemove=false;
  }catch(e){writeFail(e)}finally{S.impBusy=false;render()}}

function backupHTML(){const p=S.imp;let prev="";
  if(p){const pl=(n,w)=>`${n} ${w}${n===1?"":"s"}`;
    const lines=p.kind==="backup"
      ?[`${pl(p.tasks.length,"task")}: ${p.newT} new, ${p.upd} replacing the current version`,`${pl(p.log.length,"completion log entry").replace("entrys","entries")}: ${p.newL} new to add; ones already here are skipped`,"Schedule rules and reset dates replace the current ones. Team initials and the logo in the backup aren't used here."]
      :[`${pl(p.newT,"new task")} to add`,`${pl(p.upd,"existing task")} to update (matched by name)`,...(p.skipped?[`${pl(p.skipped,"row")} skipped because the frequency wasn't Daily, Weekly, Monthly, Quarterly or Yearly`]:[])];
    prev=`<div class="tdc-callout tk-imp" data-status="info" role="region" aria-label="Import preview"><span data-icon="alert"></span><div><strong>Ready to import “${esc(p.file)}”${p.exportedAt?` (backup from ${esc(fmtLong(isNaN(new Date(p.exportedAt))?p.exportedAt.slice(0,10):iso(new Date(p.exportedAt))))})`:""}</strong><ul>${lines.map(l=>`<li>${esc(l)}</li>`).join("")}</ul>${p.kind==="backup"&&p.extra?`<label class="tdc-check"><input type="checkbox" id="imprm" ${S.impRemove?"checked":""}> Also delete the ${p.extra} current task${p.extra===1?"":"s"} that aren't in this backup</label>`:""}<div class="tdc-btn-row"><button class="tdc-btn tdc-btn-primary" type="button" data-impgo ${S.impBusy?"disabled":""}>${S.impBusy?"Importing…":"Import"}</button><button class="tdc-btn" type="button" data-impcancel ${S.impBusy?"disabled":""}>Cancel</button></div></div></div>`}
  return `<section class="tdc-card tk-sec" id="sj-io"><h2 class="tdc-section-title">Import &amp; export</h2>
    <h3 class="tk-h">Export</h3><p class="tdc-muted">A full backup saves every task, setting and completion log entry in one file you can import later. The task list is a spreadsheet you can edit in Excel or Google Sheets and import back.</p>
    <div class="tdc-btn-row"><button class="tdc-btn" type="button" data-expbackup>Full backup (.json)</button><button class="tdc-btn" type="button" data-exptasks>Task list (.csv)</button></div>
    <h3 class="tk-h">Import</h3><p class="tdc-muted">Choose a full backup (.json), from here or from the Office Tasks app on Hostinger, to bring its tasks, settings and log in. Or a task list (.csv) with Task, Frequency, Status and (optionally) Days, Due by and Subtasks columns to add or update tasks. You'll see what will change before anything is saved.</p>
    <div class="tdc-btn-row"><input type="file" id="impfile" class="tdc-sr" accept=".json,.csv,application/json,text/csv"><label class="tdc-btn" for="impfile">Choose file…</label></div>${prev}
  </section>`}
function doneCount(){return S.tasks.filter(t=>!t.off&&t.freq!=="Optional"&&!["new","opt","dt"].includes(statusOf(t).s)).length}
function resetAllHTML(){const n=doneCount();
  return `<section class="tdc-card tk-sec" id="sj-reset"><h2 class="tdc-section-title">Reset &amp; delete tasks</h2>
    <h3 class="tk-h">Mark all tasks not done</h3><p class="tdc-muted">Every task in every section goes back to not done, the same as using Reset on each section. The completion log keeps its history; past entries just stop counting toward what's due.</p>
    <div class="tdc-btn-row"><button class="tdc-btn tdc-btn-danger" type="button" data-ask="resetall" ${n?"":"disabled"}>Mark all not done…</button>${n?"":`<span class="tdc-muted">Nothing is marked done right now.</span>`}</div>
    <h3 class="tk-h">Delete all tasks</h3><p class="tdc-muted">Removes every task from every section so you can start fresh or import a different list. The completion log and schedule settings stay. Export a full backup first if you might want the tasks back.</p>
    <div class="tdc-btn-row"><button class="tdc-btn tdc-btn-danger" type="button" data-ask="clearall" ${S.tasks.length?"":"disabled"}>Delete all tasks…</button></div>
  </section>`}
function dialogHTML(id,title,text,goAttr,goLbl,busyLbl){
  return `<div class="tdc-scrim" role="presentation"><div class="tdc-dialog" role="alertdialog" aria-modal="true" aria-labelledby="${id}T" aria-describedby="${id}D"><h2 id="${id}T">${title}</h2><p id="${id}D">${text}</p><div class="tdc-btn-row"><button class="tdc-btn" type="button" data-cancel id="${id}No">Cancel</button><button class="tdc-btn tdc-btn-danger" type="button" ${goAttr} ${S.clearing?"disabled":""}>${S.clearing?busyLbl:goLbl}</button></div></div></div>`}
function resetDialogHTML(){const n=doneCount();
  return dialogHTML("rst","Mark all tasks not done?",`${n} task${n===1?" is":"s are"} marked done right now. Every task in Daily, Weekly, Monthly, Quarterly and Yearly will go back to not done and show on Today. The completion log keeps its history.`,"data-resetall","Yes, mark all not done","Updating…")}
async function resetAllTasks(){if(S.clearing)return;S.clearing=true;render();
  const now=new Date().toISOString(),rz={...S.resets};LISTS.forEach(l=>{if(l.k!=="downtime")rz[l.k]=now});
  const done=S.tasks.filter(t=>t.lastDone),n=doneCount();
  try{await STORE.batch([{op:"set",col:"settings",id:"resets",data:rz},...done.map(t=>({op:"update",col:"tasks",id:t.id,data:{lastDone:null}}))]);
    S.confirm=null;toast(`Marked ${n} task${n===1?"":"s"} not done. Past entries stay in the completion log.`)}
  catch(e){writeFail(e)}finally{S.clearing=false;render()}}
function clearDialogHTML(){const n=S.tasks.length;
  return dialogHTML("clr",`Delete all ${n} task${n===1?"":"s"}?`,"Every task in Daily, Weekly, Monthly, Quarterly, Yearly and Downtime will be removed, including tasks that are switched off. This can't be undone. The completion log and schedule settings are kept.","data-clearall","Yes, delete all tasks","Deleting…")}
async function clearAllTasks(){if(S.clearing)return;S.clearing=true;render();const ids=S.tasks.map(t=>t.id);
  try{await STORE.batch(ids.map(id=>({op:"delete",col:"tasks",id})));S.confirm=null;toast(`Deleted ${ids.length} task${ids.length===1?"":"s"}. The completion log is unchanged.`)}
  catch(e){writeFail(e)}finally{S.clearing=false;render()}}

/* ---------- render ---------- */
/* The task's status → the suite's status colours (DESIGN.md §2): overdue red, due soon amber, not started grey,
   done green; waiting for its quarter and Downtime blue (they only describe). */
const SMAP={over:"alert",soon:"warn",new:"new",ok:"ok",opt:"new",wait:"info",dt:"info"};
function actHTML(t,open){
  if(!S.canWrite)return "";
  const st=statusOf(t),nm=esc(t.name);
  if(t.freq==="Optional"||t.off)return "";
  return `<div class="tdc-row-act">${st.s==="ok"
    ?`<button class="tdc-btn" type="button" data-open="${t.id}" aria-expanded="${open}">${open?"Close":"Log again"}</button>`
    :`<button class="tdc-btn tdc-btn-primary tk-done" type="button" id="db-${t.id}" data-quick="${t.id}" aria-label="Mark ${nm} done">${ic("check")}Done</button><button class="tdc-btn tk-more" type="button" data-open="${t.id}" aria-expanded="${open}" aria-label="${open?"Close":"Add a note or pick another date for "+nm}" title="${open?"Close":"Add a note or pick another date"}">${open?"✕":"⋯"}</button>`}</div>`;
}
function rowHTML(t){
  const st=statusOf(t),open=S.open===t.id,last=st.last,s=SMAP[st.s]||"new";
  const chips=[`<span class="tdc-chip" data-status="${s}">${esc(st.label)}</span>`];
  if(t.list==="optional"&&t.freq==="Optional"&&S.canEdit)chips.push(`<label class="tk-mini">Frequency when on <select id="tf-${t.id}" data-track="${t.id}">${FREQS.filter(f=>f!=="Optional").map(f=>`<option ${f===(t.trackFreq||"Monthly")?"selected":""}>${f}</option>`).join("")}</select></label>`);
  else chips.push(`<span class="tdc-chip">${t.freq==="Optional"&&t.trackFreq?"Suggested: "+esc(t.trackFreq):esc(t.freq)}</span>`);
  if(ownDueBy(t))chips.push(`<span class="tdc-chip">Due by ${mdText(t.dueBy)}</span>`);
  if(ownQs(t))chips.push(`<span class="tdc-chip">${ownQs(t).map(q=>QN[q-1]).join(" · ")}</span>`);
  if(ownWday(t)!=null)chips.push(`<span class="tdc-chip">${DAYF[t.wday]}s</span>`);
  if(hasOwnDays(t))chips.push(`<span class="tdc-chip">${daysText(taskDays(t)," · ")}</span>`);
  const side=[];
  if(st.next)side.push(`<div class="${st.s==="over"?"tdc-urgent":""}">${st.nextLbl||(st.s==="over"?"Was due":"Next")} ${fmt(st.next)}</div>`);
  if(last)side.push(`<div>Last ${fmt(last.date)} · ${esc(last.initials||"")}</div>`);
  return `<div class="tdc-row" data-status="${s}" data-s="${st.s}">
    <div class="tdc-row-main"><p class="tdc-row-title">${esc(t.name)}</p><div class="tdc-row-chips">${chips.join("")}</div>${last&&last.note?`<div class="tdc-row-sub">“${esc(last.note)}”</div>`:""}${subsRowHTML(t,st)}</div>
    ${side.length?`<div class="tdc-row-side">${side.join("")}</div>`:""}
    ${actHTML(t,open)}
    ${open?panelHTML(t.id,null):""}
  </div>`;
}
function panelHTML(taskId,scope){
  const key=taskId||("all-"+scope);
  return `<form class="tdc-form tk-panel" data-log="${key}">
    <label>Date done<input type="date" id="d-${key}" value="${todayISO()}" max="${todayISO()}" required></label>
    <label class="tk-grow">Note (optional)<input id="n-${key}" maxlength="300" placeholder="e.g. lot #, issue found"></label>
    <div class="tk-panel-go"><button class="tdc-btn tdc-btn-primary" type="submit">Log it</button><span class="tdc-muted">As ${esc(getMe())}. Keep patient names out of notes.</span></div>
  </form>`;
}
/* ---------- search, frequency filter, group by ---------- */
const finding=()=>!!(S.q.trim()||S.ff);
function passFind(t){if(S.ff&&t.list!==S.ff)return false;const q=S.q.trim().toLowerCase();if(!q)return true;
  return (t.name+" "+subsOf(t).map(x=>x.name).join(" ")+" "+(t.freq||"")).toLowerCase().includes(q)}
function noMatchHTML(){return `<div class="tdc-empty"><p>No tasks match</p>Nothing here matches${S.q.trim()?` “${esc(S.q.trim())}”`:""}${S.ff?` in ${esc((LISTS.find(l=>l.k===S.ff)||{}).title||S.ff)}`:""}. <button type="button" class="tdc-btn" data-clearfind>Clear search</button></div>`}
const ST_LBL={over:"Overdue",soon:"Due soon",new:"Not started",ok:"Completed"};
function grpBarHTML(){return `<div class="tdc-groupby"><span class="tdc-seg-label">Group by</span><div class="tdc-seg" role="group" aria-label="Group tasks by">${[["freq","Frequency"],["status","Due status"]].map(([k,l])=>`<button type="button" data-grp="${k}" aria-pressed="${S.grp===k}">${l}</button>`).join("")}</div>${finding()?`<span class="tdc-muted tk-filtered">Filtered <button type="button" class="tdc-btn" data-clearfind>Clear search</button></span>`:""}</div>`}
function statusSections(set){
  return set.map(st=>{
    const tasks=sorted().filter(t=>!t.off&&t.freq!=="Optional"&&t.list!=="downtime"&&LISTS.some(l=>l.k===t.list)&&statusOf(t).s===st&&passFind(t));
    if(!tasks.length)return "";
    const ck=S.tab+":st-"+st;
    return `<section class="tdc-list" aria-label="${ST_LBL[st]}"><h3 class="tdc-gh" id="sec-${S.tab}-st-${st}" data-gk="${ck}" data-status="${SMAP[st]}"><span><span class="tdc-gicon">${ic(st)}</span>${ST_LBL[st]}</span><span class="tdc-gcount">${tasks.length}</span></h3>${tasks.map(rowHTML).join("")}</section>`}).join("")}
function listSection(k,filterSet){
  const meta=LISTS.find(l=>l.k===k);
  let tasks=sorted().filter(t=>t.list===k&&!t.off);
  if(filterSet)tasks=tasks.filter(t=>filterSet.includes(statusOf(t).s));
  if(finding()&&!(S.tab==="all"&&S.editTasks))tasks=tasks.filter(passFind);
  if(k==="optional")tasks.sort(byFreq);
  if(k==="downtime")tasks.sort(byDowntime);
  const groupOpen=S.open==="all-"+k;
  const canAct=S.canWrite&&!filterSet&&tasks.length&&k!=="optional"&&k!=="downtime";
  const resetBtn=!S.canEdit?"":S.confirm==="reset-"+k?`<span class="tk-confirm">Mark all ${k} tasks not done? <button class="tdc-btn tdc-btn-danger" type="button" data-reset="${k}">Reset</button><button class="tdc-btn" type="button" data-cancel>Cancel</button></span>`:`<button class="tdc-btn" type="button" data-ask="reset-${k}">Reset ${k} tasks</button>`;
  /* Log all / Reset sit at the top of the group's card (not inside the heading, which is itself a button). */
  const tools=canAct?`<div class="tk-tools">${resetBtn}<button class="tdc-btn" type="button" data-open="all-${k}" aria-expanded="${groupOpen}">${groupOpen?"Close":ic("check")+"Log all "+k+" tasks"}</button>${groupOpen?panelHTML(null,k):""}</div>`:"";
  const ck=S.tab+":"+k;
  const head=`<h3 class="tdc-gh" id="sec-${ck.replace(":","-")}" data-gk="${ck}"><span><span class="tdc-gicon">${ic(k)}</span>${esc(meta.title)}</span><span class="tdc-gcount">${tasks.length}</span></h3>`;
  const gp=tools;
  if(!tasks.length)return (filterSet||finding())?"":`<section class="tdc-list" aria-label="${esc(meta.title)}">${head}<div class="tdc-empty">${k==="downtime"?`<p>No downtime chores yet</p>${S.canEdit?"Add deep-clean and catch-up chores with Edit: things to do on a slow day or during a closure.":"An owner or admin can add deep-clean and catch-up chores for slow days and closures."} They have no due date; the ones done longest ago rise to the top.`:`<p>No ${k} tasks yet</p>${S.canEdit?"Tap Edit to add some.":"An owner or admin can add some."}`}</div></section>`;
  return `<section class="tdc-list" aria-label="${esc(meta.title)}">${head}${gp}${tasks.map(rowHTML).join("")}</section>`;
}
function viewStatus(st){const html=LISTS.map(l=>listSection(l.k,[st])).join("");
  if(html)return html;
  if(finding())return noMatchHTML();
  const E={over:["Nothing overdue","Every task is on schedule."],soon:["Nothing due soon","No task is inside its due soon window right now."],new:["Nothing waiting to start","Every task has been logged since it last came due."],ok:["Nothing completed yet","Tasks show here once they're logged and not due again yet."]}[st];
  return `<div class="tdc-empty"><p>${E[0]}</p>${E[1]}</div>`}
function viewAll(){const n=k=>S.tasks.filter(t=>t.list===k&&!t.off&&t.freq!=="Optional").length;
  const ed=S.canEdit?`<button type="button" class="tdc-btn${S.editTasks?" tdc-btn-primary":""}" data-edittasks aria-pressed="${!!S.editTasks}">${S.editTasks?ic("check")+"Done editing":ic("edit")+"Edit"}</button>`:"";
  const top=`<div class="tdc-groupby tk-intervals"><div class="tdc-seg" role="group" aria-label="Interval"><button type="button" data-alllist="" aria-pressed="${!S.allList}">All <span class="tdc-mono">${S.tasks.filter(t=>!t.off&&t.freq!=="Optional").length}</span></button>${LISTS.map(l=>`<button type="button" data-alllist="${l.k}" aria-pressed="${S.allList===l.k}">${esc(l.label)} <span class="tdc-mono">${n(l.k)}</span></button>`).join("")}</div>${ed}</div>`;
  if(S.editTasks&&S.canEdit)return top+editListsHTML(S.allList);
  if(!S.allList&&S.grp==="status"){const h=statusSections(["over","soon","new","ok"]);return top+grpBarHTML()+(h||(finding()?noMatchHTML():""))}
  const body=S.allList?listSection(S.allList,null):LISTS.map(l=>listSection(l.k,null)).join("");
  return top+(S.allList?"":grpBarHTML())+(body||(finding()?noMatchHTML():""))}
function viewToday(){
  const set=["over","soon","new"];
  const html=S.grp==="status"?statusSections(set):LISTS.map(l=>listSection(l.k,set)).join("");
  const top=grpBarHTML();
  if(finding())return top+(html||noMatchHTML());
  return top+(html||`<div class="tdc-empty"><p>All caught up</p>Nothing is overdue, due soon, or waiting for a first log.</div>`)+downtimeCard(!html);
}
function downtimeCard(free){
  const ts=sorted().filter(t=>t.list==="downtime"&&!t.off).sort(byDowntime);
  const go=`<button type="button" class="tdc-btn" data-godown>${ic("downtime")}${ts.length?"See all "+ts.length+" downtime chores":"Set up downtime chores"}</button>`;
  if(!free)return ts.length?`<div class="tdc-callout tk-dtslim" data-status="info"><span class="tdc-gicon">${ic("downtime")}</span><div><strong>Slow moment?</strong>Pick something from Downtime.</div>${go}</div>`:"";
  if(!ts.length&&!S.canEdit)return "";
  return `<section class="tdc-list" aria-label="Downtime"><h3 class="tdc-gh" data-gk="today:downtime-card" data-status="info"><span><span class="tdc-gicon">${ic("downtime")}</span>Nothing due? Try a downtime chore</span></h3>${ts.length?ts.slice(0,3).map(rowHTML).join(""):`<div class="tdc-empty">Downtime is a list of deep-clean and catch-up chores with no due date, for slow days and closures.</div>`}<div class="tk-foot">${go}</div></section>`;
}
function viewHistory(){
  const q=S.hist.trim().toLowerCase();
  let rows=allLog().sort((a,b)=>b.date.localeCompare(a.date)||(b.at||"").localeCompare(a.at||""));
  if(q)rows=rows.filter(e=>(logName(e)+" "+e.initials+" "+(e.note||"")).toLowerCase().includes(q));
  const more=(!S.olderDone&&S.log.length>=1000)?'<button class="tdc-btn" type="button" data-older>Show older entries</button>':"";
  const house=S.canEdit?`<details class="tdc-card tk-house" ${S.confirm==="clearold"?"open":""}><summary>Free up space</summary><div class="tdc-form tk-row"><label>Remove entries older than<select id="oldm"><option value="12">1 year</option><option value="24" selected>2 years</option><option value="36">3 years</option></select></label>${S.confirm==="clearold"?`<span class="tk-confirm">Remove them for good? <button class="tdc-btn tdc-btn-danger" type="button" data-clearold>Remove</button><button class="tdc-btn" type="button" data-cancel>Cancel</button></span>`:`<button class="tdc-btn" type="button" data-ask="clearold">Remove old entries</button>`}</div><p class="tdc-muted">Export the log first. Removed entries can't be brought back. Due dates aren't affected.</p></details>`:"";
  const full=S.olderDone||S.log.length<1000;
  const lbl=q?(full?`Export ${rows.length} matching entr${rows.length===1?"y":"ies"}`:"Export matching entries"):"Export CSV";
  const tool=`<div class="tdc-find tk-histfind"><input id="hq" type="search" value="${esc(S.hist)}" placeholder="Search the log: task, initials or note" aria-label="Search the log" autocomplete="off"><button class="tdc-btn" type="button" data-exportlog ${q&&full&&!rows.length?"disabled":""}>${lbl}</button>${more}</div>${house}`;
  if(!rows.length)return tool+`<div class="tdc-empty"><p>${q?"No matches":"No completions yet"}</p>${q?"Try a different word.":"When someone taps Done, it lands here with the date, initials and note."}</div>`;
  const days={};rows.forEach(e=>(days[e.date]=days[e.date]||[]).push(e));
  return tool+`<section class="tdc-list" aria-label="Log">`+Object.keys(days).map(d=>`<h3 class="tdc-gh" data-gk="log:${d}"><span>${fmtLong(d)}</span><span class="tdc-gcount">${days[d].length}</span></h3>${days[d].map(e=>`<div class="tdc-row" data-status="ok">
    <span class="tk-init" aria-label="Logged by">${esc(e.initials)}</span>
    <div class="tdc-row-main"><p class="tdc-row-title">${esc(logName(e))}</p>${e.scope&&!e.taskId?'<div class="tdc-row-chips"><span class="tdc-chip">Whole list</span></div>':""}${e.note?`<div class="tdc-row-sub">${esc(e.note)}</div>`:""}</div>
    <div class="tdc-row-act">${canRemove(e)?(S.confirm===e.id?`<span class="tk-confirm">Remove? <button class="tdc-btn tdc-btn-danger" type="button" data-del="${e.id}">Remove</button><button class="tdc-btn" type="button" data-cancel>Keep</button></span>`:`<button class="tdc-btn" type="button" data-ask="${e.id}" aria-label="Remove entry: ${esc(logName(e))}">Remove</button>`):""}</div>
  </div>`).join("")}`).join("")+`</section>`;
}
function daysRowHTML(t){const od=WEEK.filter(d=>openDays().includes(d)),sel=taskDays(t);
  return `<div class="tk-sched" role="group" aria-label="Days for ${esc(t.name)}"><span class="tk-sl">Days</span>${od.map(d=>`<label class="tdc-check tk-chk"><input type="checkbox" id="td-${t.id}-${d}" data-tday="${t.id}" value="${d}" ${sel.includes(d)?"checked":""}>${DAYN[d]}</label>`).join("")}${daysLost(t)?`<span class="tdc-muted">None of the days picked for this task are clinic days anymore, so it's due every clinic day for now. Pick its days again.</span>`:""}${subBtnHTML(t)}</div>`}
function wdayRowHTML(t){const od=WEEK.filter(d=>openDays().includes(d)),sel=ownWday(t),nm="wd-"+t.id;
  const chip=(v,lbl)=>`<label class="tdc-check tk-chk"><input type="radio" name="${nm}" id="tw-${t.id}-${v===null?"x":v}" data-twday="${t.id}" value="${v===null?"":v}" ${sel===v?"checked":""}>${lbl}</label>`;
  return `<div class="tk-sched" role="radiogroup" aria-label="Day of the week for ${esc(t.name)}"><span class="tk-sl">Day</span>${chip(null,"Any day")}${od.map(d=>chip(d,DAYN[d])).join("")}${wdayLost(t)?`<span class="tdc-muted">This task was set to ${DAYF[t.wday]}, which isn't a clinic day anymore, so it can be done any day for now. Pick its day again.</span>`:""}${subBtnHTML(t)}</div>`}
function duebyRowHTML(t){const md=ownDueBy(t),[m,d]=md?mdParts(md):[0,0],dim=m?new Date(2024,m,0).getDate():31;
  return `<div class="tk-sched"><label class="tk-sl" for="dbm-${t.id}">Due by</label><select id="dbm-${t.id}" data-dbm="${t.id}" aria-label="Due by month for ${esc(t.name)}"><option value="">No set date</option>${MONN.map((n,i)=>`<option value="${i+1}" ${m===i+1?"selected":""}>${n}</option>`).join("")}</select>${m?`<select id="dbd-${t.id}" data-dbd="${t.id}" aria-label="Due by day for ${esc(t.name)}">${Array.from({length:dim},(_,i)=>`<option ${d===i+1?"selected":""}>${i+1}</option>`).join("")}</select><span class="tdc-muted">each year</span>`:""}${subBtnHTML(t)}</div>`}
function subBtnHTML(t){const n=subsOf(t).length,open=S.subEdit===t.id;
  return `<button class="tdc-btn tk-subbtn" type="button" data-subedit="${t.id}" aria-expanded="${open}">${open?"Close subtasks":n?`Subtasks (${n})`:"+ Subtasks"}</button>`}
function subEditHTML(t){const subs=subsOf(t);
  return `<div class="tk-subed"><p class="tdc-muted">Each subtask gets its own checkbox on the task. The task is logged as done once every box is checked.</p>
    <div class="tdc-row-chips">${subs.map(x=>`<span class="tdc-chip">${esc(x.name)} <button type="button" class="tk-x" data-rmsub="${esc(t.id)}|${esc(x.id)}" aria-label="Remove ${esc(x.name)}">×</button></span>`).join("")||'<span class="tdc-muted">No subtasks yet.</span>'}</div>
    <form class="tdc-form tk-row" data-addsub="${t.id}"><label class="tk-grow">New subtask<input id="ns-${t.id}" maxlength="60" placeholder="e.g. Op 1" required></label><button class="tdc-btn tdc-btn-primary" type="submit">Add</button></form></div>`}
function qtrsRowHTML(t){const sel=ownQs(t)||[1,2,3,4];
  return `<div class="tk-sched" role="group" aria-label="Quarters for ${esc(t.name)}"><span class="tk-sl">Quarters</span>${[1,2,3,4].map(q=>`<label class="tdc-check tk-chk" title="${QM[q-1]}"><input type="checkbox" id="tq-${t.id}-${q}" data-tqtr="${t.id}" value="${q}" ${sel.includes(q)?"checked":""}>${QN[q-1]} <small class="tdc-muted">${QM[q-1]}</small></label>`).join("")}${subBtnHTML(t)}</div>`}
function schedRowHTML(t){
  const row=t.freq==="Daily"?daysRowHTML(t):t.freq==="Weekly"?wdayRowHTML(t):t.freq==="Yearly"?duebyRowHTML(t):t.freq==="Quarterly"&&calMonths(t)===3?qtrsRowHTML(t):`<div class="tk-sched">${subBtnHTML(t)}</div>`;
  return row+(S.subEdit===t.id?subEditHTML(t):"")}
function subsRowHTML(t,st){const subs=subsOf(t);if(!subs.length||st.s==="opt")return "";
  const ch=liveChecks(t),n=subs.filter(x=>ch[x.id]).length;
  if(st.s==="ok"&&!n)return `<div class="tk-subprog"><span class="tdc-meter" data-status="ok" style="--value:100%"></span><span class="tdc-meter-label">${subs.length}/${subs.length} subtasks done</span></div>`;
  return `<div class="tk-subs" role="group" aria-label="Subtasks for ${esc(t.name)}">${subs.map(x=>`<label class="tdc-check tk-chk"><input type="checkbox" id="sc-${esc(t.id)}-${esc(x.id)}" data-sub="${esc(t.id)}|${esc(x.id)}" ${ch[x.id]?"checked":""} ${S.canWrite?"":"disabled"}>${esc(x.name)}${ch[x.id]?` <small class="tdc-muted">${esc(ch[x.id])}</small>`:""}</label>`).join("")}<span class="tk-subprog"><span class="tdc-meter" data-status="${SMAP[st.s]||"new"}" style="--value:${Math.round(n/subs.length*100)}%"></span><span class="tdc-meter-label">${n}/${subs.length} done</span></span></div>`}
function clinicHTML(){const od=openDays();
  const fromDash=!!S.officeDays;
  return `<section class="tdc-card tk-sec" id="sj-clinic"><h2 class="tdc-section-title">Clinic days</h2><p class="tdc-muted">Tasks only come due on days the clinic is open. A daily task done on your last open day of the week is next due on your first open day of the next week, and anything that would fall on a closed day moves to the next open one (a yearly due-by date moves back to the open day before it instead).</p>
    ${fromDash?`<p><strong>${daysText(od,", ")}</strong></p><p class="tdc-muted">Set for the whole suite in <a href="/settings/office">Dashboard → Settings → Office</a>.</p>`
    :`<div class="tk-sched">${[1,2,3,4,5,6,0].map(d=>`<label class="tdc-check tk-chk"><input type="checkbox" id="cd-${d}" data-day="${d}" ${od.includes(d)?"checked":""}>${DAYN[d]}</label>`).join("")}</div><p class="tdc-muted">The Dashboard hasn't sent its office days, so these are used.</p>`}
  </section>`;
}
const PER_TXT={Weekly:"Due every week",Monthly:"Due by the end of each month",Quarterly:"Due by the end of each quarter",Yearly:"Due once a year"};
function rulesHTML(){
  const rows=Object.keys(SOON_MAX).map(f=>`<div class="tk-rule"><div><strong>${f}</strong><div class="tdc-muted">${PER_TXT[f]}</div></div>
    <label>Due soon window <span class="tk-pair"><input type="number" min="0" max="${SOON_MAX[f]}" step="1" id="rl-s-${f}" data-rule="${f}" value="${S.RULE[f].soon}"><span class="tdc-muted">days before it's due</span></span></label></div>`).join("");
  const changed=Object.keys(S.rulesRaw||{}).length>0;
  return `<section class="tdc-card tk-sec" id="sj-rules"><h2 class="tdc-section-title">Schedule rules</h2>
    <p class="tdc-muted">How many days ahead each frequency turns Due soon (0 means only on the day it's due). Monthly and quarterly tasks show up on the 1st of each month or quarter (Jan, Apr, Jul, Oct), turn Due soon this many days before the end of it, and are overdue if the month or quarter ends without a log. Daily tasks are due each of their days. A change applies to every task with that frequency.</p>
    <div class="tdc-form">${rows}</div>${changed?'<div class="tdc-btn-row"><button class="tdc-btn" type="button" data-ruledef>Restore defaults</button></div>':""}</section>`;
}
function viewSetup(){
  if(!S.canEdit)return `<div class="tdc-empty"><p>Only owners and admins can change these settings</p><a href="${esc(BASE)}/">Back to Office Tasks</a></div>`;
  const jump=`<nav class="tdc-row-chips tk-jump" aria-label="Jump to">${[["sj-clinic","Clinic days"],["sj-rules","Schedule rules"],["sj-tasks","Tasks"],["sj-io","Import & export"],["sj-reset","Reset & delete"]].map(([id,t])=>`<button type="button" class="tdc-btn" data-jump="${id}">${esc(t)}</button>`).join("")}</nav>`;
  const lists=`<section class="tdc-card tk-sec" id="sj-tasks"><h2 class="tdc-section-title">Tasks</h2><p class="tdc-muted">Tasks are edited on the All tasks page: rename them, change how often they're due, turn them on or off, drag to reorder, set days, quarters, due-by dates or subtasks, and add new ones.</p><div class="tdc-btn-row"><a class="tdc-btn tdc-btn-primary" href="${esc(BASE)}/#all/edit">${ic("edit")}Edit tasks</a></div></section>`;
  return jump+clinicHTML()+rulesHTML()+lists+backupHTML()+resetAllHTML()+(S.confirm==="clearall"?clearDialogHTML():"")+(S.confirm==="resetall"?resetDialogHTML():"");
}
const GRIP='<svg viewBox="0 0 14 18" aria-hidden="true" fill="currentColor"><circle cx="4" cy="3" r="1.6"/><circle cx="10" cy="3" r="1.6"/><circle cx="4" cy="9" r="1.6"/><circle cx="10" cy="9" r="1.6"/><circle cx="4" cy="15" r="1.6"/><circle cx="10" cy="15" r="1.6"/></svg>';
function swCell(t){
  const on=!t.off&&t.freq!=="Optional";
  return `<label class="tdc-check tk-sw" title="${on?"Turn off to stop tracking":"Turn on to track on a schedule"}"><input type="checkbox" id="sw-${t.id}" data-enable="${t.id}" aria-label="Track ${esc(t.name)}" ${on?"checked":""}>${on?"On":"Off"}</label>`;
}
function editListsHTML(only){
  return LISTS.filter(l=>!only||l.k===only).map(l=>{
    const ts=sorted().filter(t=>t.list===l.k); if(l.k==="optional")ts.sort(byFreq);
    {const isOff=t=>!!t.off||t.freq==="Optional";const on=ts.filter(t=>!isOff(t)),off=ts.filter(isOff);ts.length=0;ts.push(...on,...off)}
    return `<section class="tdc-list" aria-label="Edit ${esc(l.title)}">${`<h3 class="tdc-gh" data-gk="edit:${l.k}"><span><span class="tdc-gicon">${ic(l.k)}</span>${esc(l.title)}</span><span class="tdc-gcount">${ts.length}</span></h3>`}
      ${ts.map(t=>`<div class="tdc-row tk-edit${t.off?" is-off":""}" data-status="${t.off||t.freq==="Optional"?"new":"accent"}" data-row="${t.id}" data-list="${l.k}" data-grp="${t.off||t.freq==="Optional"?"off":"on"}">
        <button class="tk-grip" type="button" id="gr-${t.id}" aria-label="Drag to reorder ${esc(t.name)}. Arrow keys move it up or down." title="Drag to reorder">${GRIP}</button>
        ${swCell(t)}
        <textarea aria-label="Task name: ${esc(t.name)}" id="nm-${t.id}" data-rename="${t.id}" rows="1" class="tk-nm">${esc(t.name)}</textarea>
        <select aria-label="Frequency for ${esc(t.name)}" id="fq-${t.id}" data-freq="${t.id}">${FREQS.map(f=>`<option ${f===t.freq?"selected":""}>${f}</option>`).join("")}</select>
        ${S.confirm==="t-"+t.id?`<span class="tk-confirm"><button class="tdc-btn tdc-btn-danger" type="button" data-deltask="${t.id}">Delete</button><button class="tdc-btn" type="button" data-cancel>Keep</button></span>`:`<button class="tdc-btn" type="button" data-ask="t-${t.id}" aria-label="Delete ${esc(t.name)}">Delete</button>`}
        ${t.off||t.freq==="Optional"?"":`<div class="tk-schedwrap">${schedRowHTML(t)}</div>`}
      </div>`).join("")||'<div class="tdc-empty">No tasks in this list.</div>'}
      <form class="tdc-form tk-row tk-add" data-addtask="${l.k}"><label class="tk-grow">New ${l.label.toLowerCase()} task<input id="new-${l.k}" maxlength="120" required></label>
        <label>Frequency<select id="newf-${l.k}">${FREQS.map(f=>`<option ${f===l.label?"selected":""}>${f}</option>`).join("")}</select></label>
        <button class="tdc-btn tdc-btn-primary" type="submit">Add task</button></form>
    </section>`}).join("");
}
const IC={today:'<path d="M6 9a6 6 0 0 1 12 0c0 6.5 2.5 8.5 2.5 8.5h-17S6 15.5 6 9"/><path d="M10.2 20.5a2 2 0 0 0 3.6 0"/>',
  daily:'<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M4.6 4.6l1.4 1.4M18 18l1.4 1.4M2.5 12h2M19.5 12h2M4.6 19.4L6 18M18 6l1.4-1.4"/>',
  weekly:'<rect x="3" y="4.5" width="18" height="16" rx="2.5"/><path d="M3 9.5h18M8 2.5v4M16 2.5v4M7 14.5h10"/>',
  monthly:'<rect x="3" y="4.5" width="18" height="16" rx="2.5"/><path d="M3 9.5h18M8 2.5v4M16 2.5v4M7.5 13.5h.01M12 13.5h.01M16.5 13.5h.01M7.5 17h.01M12 17h.01"/>',
  quarterly:'<circle cx="12" cy="12" r="9"/><path d="M12 3v9h9"/>',
  downtime:'<path d="M4 9h12v6a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5z"/><path d="M16 11h1.5a2.5 2.5 0 0 1 0 5H16"/><path d="M8 3.5c0 1.2 1 1.3 1 2.5M12 3.5c0 1.2 1 1.3 1 2.5"/>',
  yearly:'<path d="M12 3.2l2.6 5.4 5.9.8-4.3 4.1 1 5.9L12 16.6l-5.2 2.8 1-5.9-4.3-4.1 5.9-.8z"/>',
  history:'<path d="M3.5 12a8.5 8.5 0 1 0 2.6-6.1L3.5 8.4"/><path d="M3.5 3.5v4.9h4.9"/><path d="M12 7.5V12l3 2"/>',
  setup:'<path d="M4 6.5h9M17 6.5h3M4 12h3M11 12h9M4 17.5h11M19 17.5h1"/><circle cx="15" cy="6.5" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="17" cy="17.5" r="2"/>',
  over:'<path d="M12 3.5L2.8 19.5h18.4z"/><path d="M12 10v4M12 17h.01"/>',
  soon:'<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
  new:'<circle cx="12" cy="12" r="8.5" stroke-dasharray="3.2 2.6"/>',
  ok:'<circle cx="12" cy="12" r="8.5"/><path d="M8 12.3l2.8 2.8L16.2 9.6"/>',
  all:'<path d="M9 6.5h11M9 12h11M9 17.5h11"/><path d="M4 6.5h.01M4 12h.01M4 17.5h.01"/>',
  check:'<path d="M4.5 12.5l5 5L19.5 7"/>',edit:'<path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16z"/><path d="M13.5 6.5l4 4"/>'};
const ic=n=>IC[n]?`<svg class="tk-ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${IC[n]}</svg>`:"";
const STATUS_PAGES=["over","soon","new","ok"];
function statusCounts(){const c={all:{over:0,soon:0,ok:0,new:0}};for(const l of LISTS)c[l.k]={over:0,soon:0,ok:0,new:0};
  for(const t of S.tasks){if(!c[t.list])continue;const s=statusOf(t).s;if(c.all[s]!=null){c.all[s]++;c[t.list][s]++}}return c}
const needN=x=>x?x.over+x.soon+x.new:0;
let phKey=null;
function pageHead(C){const h=$("#pageHead");if(!h)return;document.body.dataset.view=S.tab;
  const all=S.loaded.t,L=S.tab==="all"&&S.allList?LISTS.find(l=>l.k===S.allList):null;
  const lt=k=>S.tasks.filter(t=>t.list===k&&!t.off&&t.freq!=="Optional").length,s=n=>`${n} task${n===1?"":"s"}`;
  const SUB={daily:"Due each clinic day it's scheduled. Log each one when it's done, or log the whole list at once.",weekly:"Due once a week, or on the day of the week set for it.",monthly:"Shows up on the 1st and is due by the end of the month.",quarterly:"Shows up on the first day of each quarter it runs in and is due by the end of that quarter.",yearly:"Due once a year, or by its due-by date.",downtime:"Deep chores with no due date, for slow days and closures. Never-done and longest-ago chores are at the top."};
  const P=S.tab==="today"?["Today",all?`${needN(C.all)} need attention · ${s(S.tasks.filter(t=>!t.off&&t.freq!=="Optional").length)}`:"","Everything that needs attention today, from every list: overdue, due soon or not started yet. Tap Done to log a task, or ⋯ to add a note or another date."]
    :STATUS_PAGES.includes(S.tab)?[{over:"Overdue",soon:"Due soon",new:"Not started",ok:"Completed"}[S.tab],all?s(C.all[S.tab]):"",{over:"Past due. Log these first.",soon:"Coming due soon: inside each frequency's due soon window (Settings › Schedule rules).",new:"Not logged yet, or not done since a reset. Monthly and quarterly tasks also wait here from the 1st until they're due soon.",ok:"Done for now: logged and not due again yet."}[S.tab]]
    :S.tab==="all"&&S.editTasks?["Edit tasks",all?(()=>{const ts=S.tasks.filter(t=>L?t.list===L.k:LISTS.some(l=>l.k===t.list)),on=ts.filter(t=>!t.off&&t.freq!=="Optional").length,off=ts.length-on;return (L?L.title+" · ":"")+`${on} on`+(off?` · ${off} off`:"")})():"","Rename tasks, change how often they're due, turn them on or off, drag ⠿ to reorder, set days, quarters, due-by dates or subtasks, and add new ones. Changes save as you go."]
    :S.tab==="all"?["All tasks",all?(L?`${L.title} · ${s(lt(L.k))}`:s(S.tasks.filter(t=>!t.off&&t.freq!=="Optional").length)):"",L?SUB[L.k]||"":"Every task that's turned on, grouped by how often it's due. Tap an interval to see just that list."]
    :S.tab==="history"?["Log",S.loaded.l?(()=>{const n=allLog().length,more=!S.olderDone&&S.log.length>=1000;return `${n}${more?"+":""} entr${n===1&&!more?"y":"ies"}`})():"","Every task logged, newest first. Search it, export it, or remove a mistaken entry."]
    :S.tab==="setup"?["Settings › Office Tasks","","Clinic days, schedule rules, tasks, import and export, and resets. Owners and admins only."]
    :null;
  if(!P)return;
  const icn=S.tab==="all"&&S.editTasks?"edit":L?L.k:S.tab;
  const phI=$("#phIcon");if(phI)phI.innerHTML=ic(icn==="today"?"today":icn);
  document.body.classList.toggle("tk-editing",S.tab==="all"&&!!S.editTasks);
  $("#phTitle").textContent=P[0];
  $("#phN").textContent=P[1]||"";
  const sub=$("#phSub");if(sub){sub.textContent=P[2]||"";
    const key=S.tab+"|"+(S.allList||"")+"|"+!!S.editTasks;
    if(phKey!==null&&phKey!==key){sub.hidden=true;const inf=h.querySelector(".tdc-info");if(inf)inf.setAttribute("aria-expanded","false")}
    phKey=key}}
function renderTabs(C){
  const ready=S.loaded.t;
  for(const k of ["today",...STATUS_PAGES]){const b=document.getElementById("pt-"+k);if(!b)continue;
    const n=ready?(k==="today"?needN(C.all):C.all[k]):null;
    b.setAttribute("aria-selected",String(S.tab===k));
    const cnt=b.querySelector(".tdc-stat-count");if(cnt)cnt.textContent=n==null?"–":String(n);
    const lbl=(b.querySelector(".tdc-stat-label")||{}).textContent||k;b.setAttribute("aria-label",`${lbl}${n!=null?`, ${n} task${n===1?"":"s"}`:""}`)}
  /* Header buttons: mark the page we're on. */
  const cur=S.tab==="all"&&S.editTasks?"new":S.tab==="all"?"all":S.tab==="history"?"history":null;
  document.querySelectorAll(".tdc-hbtn[data-pagekey]").forEach(a=>{if(a.dataset.pagekey===cur)a.setAttribute("aria-current","page");else a.removeAttribute("aria-current")});
  const fb=$("#findBar");if(fb)fb.hidden=S.tab==="history"||S.tab==="setup"||(S.tab==="all"&&!!S.editTasks);
  pageHead(C);
}
function fitTa(t){t.style.height="auto";t.style.height=t.scrollHeight+"px"}
function render(){
  if(S.drag){S.dragPend=true;return}
  if(LISTS.some(l=>l.k===S.tab)){S.allList=S.tab;S.tab="all"}
  if(MODE==="settings")S.tab="setup";
  const C=statusCounts();renderTabs(C);
  if(!S.db){return}
  if(!(S.loaded.t&&S.loaded.l&&S.loaded.s))return;
  const active=document.activeElement; const fid=active&&active.id; let sel=null;try{sel=fid?active.selectionStart:null}catch(e){}
  const keep={};document.querySelectorAll("#view input[id]:not([type=file]),#view select[id]").forEach(el=>{keep[el.id]=el.value});
  const typing=active&&active.matches&&active.matches("textarea.tk-nm")?{id:active.id,v:active.value}:null;
  let h="";
  if(S.tab==="setup")h=viewSetup();
  else if(!S.tasks.length&&S.tab!=="history")h=`<div class="tdc-empty"><p>No tasks yet</p>${S.canEdit?`Add your checklist with <a href="${esc(BASE)}/#all/edit">New task</a>, or import the backup from the Office Tasks app on Hostinger in <a href="${esc(BASE)}/settings#sj-io">Settings › Office Tasks › Import &amp; export</a>.`:"An owner or admin can add the checklist."}</div>`;
  else if(S.tab==="today")h=viewToday();
  else if(STATUS_PAGES.includes(S.tab))h=viewStatus(S.tab);
  else if(S.tab==="all")h=viewAll();
  else if(S.tab==="history")h=viewHistory();
  else h=viewToday();
  $("#view").innerHTML=h;
  document.querySelectorAll("#view textarea.tk-nm").forEach(fitTa);
  for(const id in keep){const el=document.getElementById(id);if(el&&!el.dataset.rename&&!el.dataset.freq&&!el.dataset.dbm&&!el.dataset.dbd&&!el.dataset.sub&&!el.dataset.track&&id!=="hq"&&(!id.startsWith("rl-")||id===fid))el.value=keep[id]}
  if(typing){const el=document.getElementById(typing.id);if(el&&el.value!==typing.v){el.value=typing.v;fitTa(el)}}
  if(fid){const el=document.getElementById(fid);if(el){el.focus();try{if(sel!=null)el.setSelectionRange(sel,sel)}catch(e){}}}
  if(window.TDC&&TDC.hydrateIcons)TDC.hydrateIcons($("#view"));
}

/* ---------- events ---------- */
document.addEventListener("click",async ev=>{
  const b=ev.target.closest("button"); if(!b)return;
  if(b.id==="snd"){const on=!soundOn();try{localStorage.setItem("tdc-sound",on?"on":"off")}catch(e){}renderSnd();if(on){primeAudio();playDone()}return}
  if("expbackup" in b.dataset){exportBackup();return}
  if(b.dataset.grp){S.grp=b.dataset.grp;try{localStorage.setItem("tdc-grp",S.grp)}catch(e){}render();return}
  if("clearfind" in b.dataset){S.q="";S.ff="";const q=$("#tq"),f=$("#tfreq");if(q)q.value="";if(f)f.value="";render();return}
  if("exptasks" in b.dataset){exportTasks();return}
  if("impgo" in b.dataset){applyImport();return}
  if("impcancel" in b.dataset){S.imp=null;S.impRemove=false;render();return}
  if(b.dataset.tab&&b.classList.contains("tdc-stat")){if(MODE==="settings"){location.href=BASE+"/#"+b.dataset.tab;return}S.tab=b.dataset.tab;S.open=null;S.confirm=null;S.editTasks=false;saveHash();render();return}
  if(b.dataset.alllist!==undefined){S.tab="all";S.allList=b.dataset.alllist||null;S.open=null;S.confirm=null;saveHash();render();return}
  if(b.dataset.jump){const el=document.getElementById(b.dataset.jump);if(el)el.scrollIntoView({behavior:matchMedia("(prefers-reduced-motion: reduce)").matches?"auto":"smooth",block:"start"});return}
  if(b.dataset.edittasks!==undefined){S.editTasks=!S.editTasks;S.confirm=null;saveHash();render();return}
  if("godown" in b.dataset){const none=!S.tasks.some(t=>t.list==="downtime"&&!t.off);S.tab="all";S.allList="downtime";S.editTasks=none&&S.canEdit;S.open=null;S.confirm=null;saveHash();render();scrollTo(0,0);return}
  if(b.dataset.quick){const id=b.dataset.quick;
    if(b.classList.contains("tk-ticking"))return;primeAudio();b.classList.add("tk-ticking");b.disabled=true;
    await logDone([id],null,todayISO(),"");return}
  if(b.dataset.open){S.open=S.open===b.dataset.open?null:b.dataset.open;render();const f=document.querySelector(`[data-log="${S.open}"] .tk-grow input`);if(f)f.focus();return}
  if("clearall" in b.dataset){clearAllTasks();return}
  if("resetall" in b.dataset){resetAllTasks();return}
  if(b.dataset.ask){S.confirm=b.dataset.ask;render();{const n=document.getElementById(b.dataset.ask==="clearall"?"clrNo":"rstNo");if(n&&(b.dataset.ask==="clearall"||b.dataset.ask==="resetall"))n.focus()}return}
  if("cancel" in b.dataset){S.confirm=null;render();return}
  if("ruledef" in b.dataset){try{await S.db.doc("settings/rules").set({});toast("Default schedule rules restored.")}catch(e){writeFail(e)}return}
  if("exportlog" in b.dataset){exportLog(S.hist.trim().toLowerCase());return}
  if("older" in b.dataset){loadOlder();return}
  if("clearold" in b.dataset){clearOld(+$("#oldm").value);return}
  if(b.dataset.reset){resetList(b.dataset.reset);return}
  if(b.dataset.del){removeEntry(b.dataset.del);return}
  if(b.dataset.deltask){try{await S.db.doc("tasks/"+b.dataset.deltask).delete();S.confirm=null;toast("Task deleted. Its past log entries stay in the history.")}catch(e){writeFail(e)}return}
  if(b.dataset.subedit){S.subEdit=S.subEdit===b.dataset.subedit?null:b.dataset.subedit;render();if(S.subEdit){const i=document.getElementById("ns-"+S.subEdit);if(i)i.focus()}return}
  if(b.dataset.rmsub){const [tid,sid]=b.dataset.rmsub.split("|"),t=S.tasks.find(x=>x.id===tid);if(!t)return;
    try{await S.db.doc("tasks/"+tid).update({subs:subsOf(t).filter(x=>x.id!==sid)});toast("Subtask removed.")}catch(e){writeFail(e)}return}
});
document.addEventListener("submit",async ev=>{
  const f=ev.target; if(!f.closest||!f.closest("#view"))return; ev.preventDefault();
  if(f.dataset.log){
    primeAudio();
    const key=f.dataset.log; const date=f.querySelector("#d-"+CSS.escape(key)).value||todayISO();
    const note=f.querySelector("#n-"+CSS.escape(key)).value.trim();
    f.querySelector("button[type=submit]").disabled=true;
    if(key.startsWith("all-")){const scope=key.slice(4);await logDone(S.tasks.filter(t=>t.list===scope&&t.freq!=="Optional"&&!t.off).map(t=>t.id),scope,date,note)}
    else await logDone([key],null,date,note);
    return;
  }
  if(f.dataset.addsub){const tid=f.dataset.addsub,t=S.tasks.find(x=>x.id===tid),i=document.getElementById("ns-"+tid);if(!t||!i)return;
    const name=i.value.replace(/\s+/g," ").trim().slice(0,60);if(!name)return;const subs=subsOf(t);
    if(subs.length>=30){toast("A task can have up to 30 subtasks.");return}
    if(subs.some(x=>x.name.toLowerCase()===name.toLowerCase())){toast("That subtask is already on the list.");return}
    i.value="";try{await S.db.doc("tasks/"+tid).update({subs:[...subs,{id:"s"+Math.random().toString(36).slice(2,9),name}]});toast("Subtask added.");const n=document.getElementById("ns-"+tid);if(n)n.focus()}catch(e){i.value=name;writeFail(e)}return}
  if(f.dataset.addtask){const k=f.dataset.addtask;const name=$("#new-"+k).value.trim();if(!name)return;const freq=$("#newf-"+k).value;$("#new-"+k).value="";
    const max=Math.max(0,...S.tasks.map(t=>t.order||0));
    try{await S.db.collection("tasks").add({name,list:freq==="Optional"?"optional":freq.toLowerCase(),freq,order:max+1});toast(`Task added to ${freq}.`)}catch(e){const i=$("#new-"+k);if(i)i.value=name;writeFail(e)}}
});
document.addEventListener("change",async ev=>{
  const el=ev.target;
  if(el.id==="impfile"){const f=el.files&&el.files[0];el.value="";if(f)planImport(f);return}
  if(el.id==="imprm"){S.impRemove=el.checked;return}
  if(el.id==="tfreq"){S.ff=el.value;render();return}
  if(el.dataset.rename){const v=el.value.replace(/\s+/g," ").trim();if(!v)return;try{await S.db.doc("tasks/"+el.dataset.rename).update({name:v});toast("Renamed.")}catch(e){writeFail(e)}}
  if(el.dataset.sub){const [tid,sid]=el.dataset.sub.split("|"),t=S.tasks.find(x=>x.id===tid);if(!t||!SUB_ID.test(sid||""))return;
    const me=getMe();
    primeAudio();const k="ck_"+sid,v=el.checked?{by:me,base:subBase(t),day:todayISO()}:null;t[k]=v;
    const done=liveChecks(t),subs=subsOf(t),all=subs.every(x=>done[x.id]);
    try{await S.db.doc("tasks/"+tid).update({[k]:v});
      if(all){await logDone([tid],null,todayISO(),"");const clr={};subs.forEach(x=>{clr["ck_"+x.id]=null;t["ck_"+x.id]=null});await S.db.doc("tasks/"+tid).update(clr);render()}else render()}
    catch(e){writeFail(e);render()}return}
  if(el.dataset.dbm||el.dataset.dbd){const id=el.dataset.dbm||el.dataset.dbd,t=S.tasks.find(x=>x.id===id);if(!t)return;
    const m=+(document.getElementById("dbm-"+id)||{}).value||0;let v=null;
    if(m){const dEl=document.getElementById("dbd-"+id),dim=new Date(2024,m,0).getDate();const cur=ownDueBy(t);const d=Math.min(el.dataset.dbd?+dEl.value:(cur?mdParts(cur)[1]:new Date(2023,m,0).getDate()),dim);v=pad(m)+"-"+pad(d)}
    try{await S.db.doc("tasks/"+id).update({dueBy:v});toast(v?`${t.name}: due by ${mdText(v)} each year.`:`${t.name}: no set date.`)}catch(e){writeFail(e)}render();return}
  if(el.dataset.twday){const t=S.tasks.find(x=>x.id===el.dataset.twday);if(!t)return;const v=el.value===""?null:+el.value;
    try{await S.db.doc("tasks/"+t.id).update({wday:v});toast(v===null?`${t.name}: any day of the week.`:`${t.name}: due ${DAYF[v]}s.`)}catch(e){writeFail(e);render()}return}
  if(el.dataset.tqtr){const t=S.tasks.find(x=>x.id===el.dataset.tqtr);if(!t)return;
    const qs=[...document.querySelectorAll(`[data-tqtr="${t.id}"]`)].filter(b=>b.checked).map(b=>+b.value);
    if(!qs.length){el.checked=true;toast("Keep at least one quarter.");return}
    const all=qs.length===4;
    try{await S.db.doc("tasks/"+t.id).update({quarters:all?null:qs});toast(all?`${t.name}: every quarter.`:`${t.name}: ${qs.map(q=>QN[q-1]).join(", ")} only.`)}catch(e){el.checked=!el.checked;writeFail(e)}return}
  if(el.dataset.tday){const t=S.tasks.find(x=>x.id===el.dataset.tday);if(!t)return;
    const days=[...document.querySelectorAll(`[data-tday="${t.id}"]`)].filter(b=>b.checked).map(b=>+b.value);
    if(!days.length){el.checked=true;toast("Keep at least one day.");return}
    const all=openDays().every(d=>days.includes(d));
    try{await S.db.doc("tasks/"+t.id).update({days:all?null:days});toast(all?`${t.name}: every clinic day.`:`${t.name}: ${daysText(days,", ")} only.`)}catch(e){el.checked=!el.checked;writeFail(e)}return}
  if(el.dataset.day!==undefined){const days=[...document.querySelectorAll("[data-day]")].filter(i=>i.checked).map(i=>+i.dataset.day);if(!days.length){el.checked=true;toast("Keep at least one clinic day.");return}try{await S.db.doc("settings/clinic").set({days});toast("Clinic days saved.")}catch(e){writeFail(e)}return}
  if(el.dataset.rule){const f=el.dataset.rule,mx=SOON_MAX[f],raw=$("#rl-s-"+f).value,soon=+raw;
    if(raw===""||!Number.isInteger(soon)||soon<0||soon>mx){toast(`Use a whole number from 0 to ${mx} for ${f.toLowerCase()} tasks.`);return}
    try{await S.db.doc("settings/rules").set({...S.rulesRaw,[f]:{soon}});toast(`${f} due soon window saved.`)}catch(e){writeFail(e)}return}
  if(el.dataset.track){try{await S.db.doc("tasks/"+el.dataset.track).update({trackFreq:el.value});toast(`Will start as ${el.value} when turned on.`)}catch(e){writeFail(e)}return}
  if(el.dataset.enable){const t=S.tasks.find(x=>x.id===el.dataset.enable);if(!t)return;try{if(el.checked){const f=t.freq==="Optional"?(t.trackFreq||"Monthly"):t.freq;await S.db.doc("tasks/"+t.id).update({off:false,freq:f,list:f.toLowerCase()});toast(`${t.name} is on.`)}else{await S.db.doc("tasks/"+t.id).update({off:true});toast(`${t.name} is off.`)}}catch(e){writeFail(e)}return}
  if(el.dataset.freq){const t=S.tasks.find(x=>x.id===el.dataset.freq);if(!t)return;
    try{if(el.value==="Optional"){await S.db.doc("tasks/"+t.id).update({freq:"Optional",trackFreq:t.freq,list:"optional"});toast("Moved to Optional.")}
    else{const nl=el.value.toLowerCase();await S.db.doc("tasks/"+t.id).update({freq:el.value,list:nl,...(t.list==="optional"?{fromOptional:true}:{})});toast(nl!==t.list?`Moved to ${el.value}.`:"Frequency saved.")}}catch(e){writeFail(e)}}
});
document.addEventListener("keydown",ev=>{if(ev.key==="Enter"&&ev.target.matches&&ev.target.matches("textarea.tk-nm")){ev.preventDefault();ev.target.blur()}});
/* ---------- drag to reorder tasks while editing ---------- */
function grpRows(row){return [...row.parentElement.querySelectorAll(`.tk-edit[data-grp="${row.dataset.grp}"]`)]}
function placeRow(row,y){const rows=grpRows(row).filter(r=>r!==row);if(!rows.length)return;
  const tgt=rows.find(r=>{const b=r.getBoundingClientRect();return y<b.top+b.height/2});
  if(tgt){if(row.nextElementSibling!==tgt)tgt.before(row)}else{const last=rows[rows.length-1];if(last.nextElementSibling!==row)last.after(row)}}
async function saveOrder(row){
  const ids=[...row.parentElement.querySelectorAll(".tk-edit[data-row]")].map(r=>r.dataset.row);
  const ts=ids.map(id=>S.tasks.find(t=>t.id===id)).filter(Boolean);
  let vals=ts.map(t=>t.order??0).sort((a,b)=>a-b);if(new Set(vals).size!==vals.length)vals=ts.map((t,i)=>i+1);
  const prev=new Map(ts.map(t=>[t.id,t.order])),ch=[];
  ts.forEach((t,i)=>{if(t.order!==vals[i]){t.order=vals[i];ch.push(t)}});
  render();if(!ch.length)return;
  try{await STORE.batch(ch.map(t=>({op:"update",col:"tasks",id:t.id,data:{order:t.order}})));toast("New order saved.")}
  catch(e){ts.forEach(t=>{t.order=prev.get(t.id)});render();writeFail(e)}}
function endDrag(ev){const d=S.drag;if(!d||(ev&&ev.pointerId!==d.pid))return;
  clearInterval(d.scroll);d.row.classList.remove("tk-dragging");document.body.classList.remove("tk-is-dragging");S.drag=null;S.dragPend=false;
  const now=grpRows(d.row).map(r=>r.dataset.row).join();if(now!==d.before)saveOrder(d.row);else render()}
document.addEventListener("pointerdown",ev=>{const g=ev.target.closest&&ev.target.closest(".tk-grip");if(!g||ev.button>0||S.drag)return;
  const row=g.closest(".tk-edit");if(!row)return;ev.preventDefault();
  if(document.activeElement&&document.activeElement.blur)document.activeElement.blur();
  const d=S.drag={row,pid:ev.pointerId,y:ev.clientY,before:grpRows(row).map(r=>r.dataset.row).join()};
  row.classList.add("tk-dragging");document.body.classList.add("tk-is-dragging");try{g.setPointerCapture(ev.pointerId)}catch(e){}
  d.scroll=setInterval(()=>{const e=72,v=d.y<e?-(e-d.y)/3:d.y>innerHeight-e?(d.y-(innerHeight-e))/3:0;if(v){scrollBy(0,v);placeRow(row,d.y)}},16)});
document.addEventListener("pointermove",ev=>{const d=S.drag;if(!d||ev.pointerId!==d.pid)return;ev.preventDefault();d.y=ev.clientY;placeRow(d.row,ev.clientY)},{passive:false});
document.addEventListener("pointerup",endDrag);document.addEventListener("pointercancel",endDrag);
document.addEventListener("keydown",ev=>{const g=ev.target.closest&&ev.target.closest(".tk-grip");if(!g||S.drag||(ev.key!=="ArrowUp"&&ev.key!=="ArrowDown"))return;ev.preventDefault();
  const row=g.closest(".tk-edit"),rows=grpRows(row),i=rows.indexOf(row),j=ev.key==="ArrowUp"?i-1:i+1;if(j<0||j>=rows.length)return;
  if(j<i)rows[j].before(row);else rows[j].after(row);g.focus();saveOrder(row)});
document.addEventListener("keydown",ev=>{if(ev.key!=="Tab")return;const d=document.querySelector("#view .tdc-scrim .tdc-dialog");if(!d)return;
  const f=[...d.querySelectorAll("button:not([disabled]),input,select,textarea,[tabindex]:not([tabindex='-1'])")];if(!f.length)return;
  const i=f.indexOf(document.activeElement);if(ev.shiftKey&&i<=0){ev.preventDefault();f[f.length-1].focus()}else if(!ev.shiftKey&&(i<0||i===f.length-1)){ev.preventDefault();f[0].focus()}});
document.addEventListener("keydown",ev=>{if(ev.key==="Escape"&&(S.confirm==="clearall"||S.confirm==="resetall")&&!S.clearing){S.confirm=null;render()}});
document.addEventListener("input",ev=>{if(ev.target.matches&&ev.target.matches("textarea.tk-nm"))fitTa(ev.target);if(ev.target.id==="hq"){S.hist=ev.target.value;render()}if(ev.target.id==="tq"){S.q=ev.target.value;render()}});
{const tf=$("#tfreq");if(tf)tf.insertAdjacentHTML("beforeend",LISTS.filter(l=>l.k!=="downtime").map(l=>`<option value="${l.k}">${esc(l.title)}</option>`).join(""))}

/* ---------- boot ---------- */
/* Pages are #today, #over, #soon, #new, #ok, #all, #all/<list>, #all/edit, #history (the same as on Hostinger,
   so old bookmarks and the Dashboard tiles' links work). */
function saveHash(){try{history.replaceState(null,"","#"+S.tab+(S.tab==="all"&&S.allList?"/"+S.allList:"")+(S.tab==="all"&&S.editTasks?"/edit":""))}catch(e){}}
function readHash(){if(MODE==="settings"){S.tab="setup";return}
  try{const parts=decodeURIComponent(location.hash.slice(1)).split("/"),[h,sub]=parts;S.editTasks=h==="all"&&parts.includes("edit")&&S.canEdit;S.allList=null;S.open=null;S.confirm=null;
    const okTab=["today","over","soon","new","ok","all","history"];
    if(okTab.includes(h)){S.tab=h;if(h==="all"&&LISTS.some(l=>l.k===sub))S.allList=sub}else if(LISTS.some(l=>l.k===h)){S.tab="all";S.allList=h}else S.tab="today"}catch(e){S.tab="today"}}
window.addEventListener("hashchange",()=>{readHash();render();scrollTo(0,0);
  if(S.editTasks){const f=document.getElementById("new-"+(S.allList||"daily"));if(f&&location.hash.indexOf("edit")>0){f.scrollIntoView({block:"center"});f.focus()}}});
readHash();renderSnd();render();
(async()=>{
  let me;
  try{me=await STORE.start()}catch(e){$("#view").innerHTML=`<div class="tdc-empty"><p>Can't load the checklist</p>${esc(e.message||"Try again in a moment.")} <button type="button" class="tdc-btn" id="tk-reload">Reload</button></div>`;
    const r=$("#tk-reload");if(r)r.addEventListener("click",()=>location.reload());return}
  S.me={user:me.user,name:me.name,initials:me.initials};S.canEdit=!!me.canEdit;S.officeDays=me.office&&Array.isArray(me.office.days)?me.office.days:null;applyClinic();
  readHash();
  const db=STORE.db;S.db=db;S.dl=STORE.downloads;
  db.collection("tasks").onSnapshot(s=>{S.tasks=s.docs.map(d=>({id:d.id,...d.data()}));S.loaded.t=true;render()},e=>{S.loaded.t=true;if(e&&e.code==="signed_out")toast(e.message);render()});
  db.collection("log").orderBy("at","desc").limit(1000).onSnapshot(s=>{S.log=s.docs.map(d=>({id:d.id,...d.data()}));S.loaded.l=true;render()},()=>{S.loaded.l=true;render()});
  db.doc("settings/resets").onSnapshot(s=>{S.resets=(s.exists&&s.data())||{};S.loaded.s=true;render()},()=>{S.loaded.s=true;render()});
  db.doc("settings/clinic").onSnapshot(s=>{S.ownClinic=(s.exists&&s.data().days)||null;applyClinic();render()},()=>{});
  db.doc("settings/rules").onSnapshot(s=>{const o=(s.exists&&s.data())||{};S.rulesRaw=o;S.RULE=TaskSched.rulesFrom(o);render()},()=>{});
  if(MODE==="settings"&&location.hash){const el=document.getElementById(location.hash.slice(1));if(el)setTimeout(()=>el.scrollIntoView({block:"start"}),400)}
})();
/* refresh statuses when the day rolls over */
let lastDay=todayISO();setInterval(()=>{if(todayISO()!==lastDay){lastDay=todayISO();document.querySelectorAll("#view input[type=date]").forEach(i=>{i.value=lastDay;i.max=lastDay});render()}},60000);
})();
