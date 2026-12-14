/* Office Tasks: when each task is due. ONE copy of the schedule rules, used by the page (public/tasks.js)
   and by the server for the Dashboard tiles (lib/app.js), so both always agree. Ported unchanged from the
   Hostinger app's page script; only "today" and the page's state come from the context C:
     C.tasks, C.log, C.resets, C.clinic (clinic days, 0 = Sunday), C.RULE (from rulesFrom()), C.now() (optional).
   Loads in the browser as window.TaskSched and in Node with require(). */
(function(root,factory){if(typeof module==="object"&&module.exports)module.exports=factory();else root.TaskSched=factory()})(this,function(){
"use strict";
const FREQS=["Daily","Weekly","Monthly","Quarterly","Yearly","Downtime"];
const DEF_RULE={Daily:{d:1,soon:0},Weekly:{d:7,soon:2},Monthly:{m:1,soon:7},Quarterly:{m:3,soon:14},Yearly:{m:12,soon:30}};
const SOON_MAX={Weekly:6,Monthly:27,Quarterly:89,Yearly:364};
/* settings/rules holds only the due soon windows that were changed ({Weekly:{soon:3}}). */
function rulesFrom(o){o=o&&typeof o==="object"?o:{};const R={};for(const f in DEF_RULE){const v=o[f],mx=SOON_MAX[f]||0;R[f]={...DEF_RULE[f],soon:v&&Number.isInteger(v.soon)&&v.soon>=0?Math.min(v.soon,mx):DEF_RULE[f].soon}}return R}
function make(C){
const NOW=()=>C.now?C.now():new Date();
/* ---------- dates ---------- */
const pad=n=>String(n).padStart(2,"0");
const iso=d=>d.getFullYear()+"-"+pad(d.getMonth()+1)+"-"+pad(d.getDate());
const parse=s=>{const[y,m,d]=s.split("-").map(Number);return new Date(y,m-1,d)};
const todayISO=()=>iso(NOW());
function addRule(d,r){const x=new Date(d);if(r.d)x.setDate(x.getDate()+r.d);if(r.m){const day=x.getDate();x.setDate(1);x.setMonth(x.getMonth()+r.m);const last=new Date(x.getFullYear(),x.getMonth()+1,0).getDate();x.setDate(Math.min(day,last));}return x}
const dayDiff=(a,b)=>Math.round((parse(iso(b))-parse(iso(a)))/864e5);
const DAYN=["Sun","Mon","Tue","Wed","Thu","Fri","Sat"];
function openDays(){const d=C.clinic;return Array.isArray(d)&&d.length?d:[0,1,2,3,4,5,6]}
function isOpen(d){return openDays().includes(d.getDay())}
function nextDue(last,rule,days){const ok=days||openDays();const x=addRule(last,rule);for(let i=0;i<14&&!ok.includes(x.getDay());i++)x.setDate(x.getDate()+1);return x}
/* Daily tasks can be limited to some clinic days (task.days). No days, or every clinic day, means every clinic day. */
const WEEK=[1,2,3,4,5,6,0];
const ownDays=t=>t.freq==="Daily"&&Array.isArray(t.days)&&t.days.length?t.days:null;
function taskDays(t){const od=openDays(),d=ownDays(t);if(!d)return od;const k=od.filter(x=>d.includes(x));return k.length?k:od}
const daysLost=t=>{const d=ownDays(t);return !!d&&!openDays().some(x=>d.includes(x))};
const hasOwnDays=t=>!!ownDays(t)&&!daysLost(t)&&openDays().some(x=>!t.days.includes(x));
const daysText=(days,sep)=>WEEK.filter(d=>days.includes(d)).map(d=>DAYN[d]).join(sep);
/* Weekly tasks can be pinned to one clinic day (task.wday). A completion counts for the nearest
   pinned day (up to 3 days early or late); the next one is due on that day the following week. */
const DAYF=["Sunday","Monday","Tuesday","Wednesday","Thursday","Friday","Saturday"];
const ownWday=t=>t.freq==="Weekly"&&Number.isInteger(t.wday)&&openDays().includes(t.wday)?t.wday:null;
const wdayLost=t=>t.freq==="Weekly"&&Number.isInteger(t.wday)&&!openDays().includes(t.wday);
function nextWeekly(last,rule,D){const off=((D-last.getDay())+7)%7,c=new Date(last);c.setDate(c.getDate()+(off<=3?off:off-7));
  const x=addRule(c,rule);for(let i=0;i<7&&x.getDay()!==D;i++)x.setDate(x.getDate()+1);return x}
/* Yearly tasks can have a due-by date (task.dueBy = "MM-DD"). A completion counts for the nearest
   due-by date (before or after it); the next one is due on that date the following year. A date on a
   closed day moves back to the open day before it. */
const MONN=["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
const MD_RE=/^(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const ownDueBy=t=>t.freq==="Yearly"&&typeof t.dueBy==="string"&&MD_RE.test(t.dueBy)?t.dueBy:null;
const mdParts=md=>md.split("-").map(Number);
function mdRaw(y,md){const [m,d]=mdParts(md);return new Date(y,m-1,Math.min(d,new Date(y,m,0).getDate()))}
function mdOpen(y,md){const x=mdRaw(y,md);for(let i=0;i<7&&!isOpen(x);i++)x.setDate(x.getDate()-1);return x}
const mdText=md=>{const [m,d]=mdParts(md);return MONN[m-1]+" "+d};
function nextYearly(last,rule,md){const L=parse(iso(last));let up=null;for(let y=L.getFullYear()-1;y<=L.getFullYear()+1&&!up;y++){const c=mdRaw(y,md);if(c>=L)up=c}
  const best=dayDiff(L,up)<=120?up:mdRaw(up.getFullYear()-1,md);
  const months=rule.m||Math.round((rule.d||365)/30.4),yrs=Math.max(1,Math.round(months/12));return mdOpen(best.getFullYear()+yrs,md)}
const DUEBY_OK=v=>{const s=String(v||"").trim().toLowerCase();if(!s||/^(none|no|any|-)$/.test(s))return null;let m=0,d=0,x;
  if((x=s.match(/^([a-z]{3})[a-z]*\.?\s+(\d{1,2})$/))){m=MONN.findIndex(n=>n.toLowerCase()===x[1])+1;d=+x[2]}
  else if((x=s.match(/^(\d{1,2})\s+([a-z]{3})[a-z]*$/))){m=MONN.findIndex(n=>n.toLowerCase()===x[2])+1;d=+x[1]}
  else if((x=s.match(/^(?:\d{4}-)?(\d{1,2})[\/-](\d{1,2})(?:[\/-]\d{2,4})?$/))){m=+x[1];d=+x[2]}
  if(!(m>=1&&m<=12&&d>=1&&d<=new Date(2024,m,0).getDate()))return undefined;return pad(m)+"-"+pad(d)};
/* Monthly and quarterly tasks follow the calendar: each month (or quarter: Jan, Apr, Jul, Oct) is one
   period. A task shows up (as "Due this month/quarter") on the first day of the period, turns Due soon
   within the frequency's due soon window before the period ends, is done for the period once it's
   logged in it, and is overdue once the period ends without a log. */
function calMonths(t){const r=C.RULE[t.freq];return (t.freq==="Monthly"||t.freq==="Quarterly")&&r&&r.m&&!r.d&&12%r.m===0?r.m:0}
const perStart=(d,P)=>new Date(d.getFullYear(),Math.floor(d.getMonth()/P)*P,1);
function firstOpen(d){const x=new Date(d);for(let i=0;i<14&&!isOpen(x);i++)x.setDate(x.getDate()+1);return x}
function lastOpen(d){const x=new Date(d);for(let i=0;i<14&&!isOpen(x);i++)x.setDate(x.getDate()-1);return x}
/* Quarterly tasks can be limited to some quarters (task.quarters, 1-4). Skipped quarters don't count: the task
   is quiet through them, and "previous"/"next" mean the previous/next chosen quarter. */
const QN=["Q1","Q2","Q3","Q4"],QM=["Jan–Mar","Apr–Jun","Jul–Sep","Oct–Dec"];
const qOf=d=>Math.floor(d.getMonth()/3)+1;
function ownQs(t){if(t.freq!=="Quarterly"||!Array.isArray(t.quarters))return null;const q=[...new Set(t.quarters.filter(x=>[1,2,3,4].includes(x)))].sort();return q.length&&q.length<4?q:null}
function selPer(from,P,sel,dir){let x=new Date(from.getFullYear(),from.getMonth()+dir*P,1);for(let i=0;i<8&&sel&&!sel.includes(qOf(x));i++)x=new Date(x.getFullYear(),x.getMonth()+dir*P,1);return x}
function offQuarter(t){const sel=ownQs(t);return !!sel&&calMonths(t)===3&&!sel.includes(qOf(NOW()))}
function calStatus(t,last,P){const now=NOW(),cur=perStart(now,P),sel=P===3?ownQs(t):null,nxt=selPer(cur,P,sel,1),prev=selPer(cur,P,sel,-1);
  const endOf=x=>lastOpen(new Date(x.getFullYear(),x.getMonth()+P,0));
  const ld=parse(last.date),unit=P===1?"month":P===3?"quarter":"period";
  if(sel&&!sel.includes(qOf(cur))){
    if(ld>=prev){const n=firstOpen(nxt);return{s:"ok",label:"Next in "+QN[qOf(nxt)-1],last,next:iso(n),diff:dayDiff(now,n)}}
    const e=endOf(prev);return{s:"over",label:"Overdue",last,next:iso(e),nextLbl:"Was due",diff:dayDiff(now,e)}}
  if(ld>=cur){const n=firstOpen(nxt);return{s:"ok",label:"Done this "+unit,last,next:iso(n),diff:dayDiff(now,n)}}
  if(ld<prev){const e=endOf(prev);return{s:"over",label:"Overdue",last,next:iso(e),nextLbl:"Was due",diff:dayDiff(now,e)}}
  const e=endOf(cur),diff=dayDiff(now,e);
  if(diff<=(C.RULE[t.freq].soon||0))return{s:"soon",label:diff<=0?"Due today":"Due soon",last,next:iso(e),nextLbl:"Due by",diff};
  return{s:"new",label:"Due this "+unit,last,next:iso(e),nextLbl:"Due by",diff}}
const QS_OK=v=>{const s=String(v||"").trim().toLowerCase();if(!s||/^(every|all|any)\b/.test(s))return null;const m=[...s.matchAll(/q\s*([1-4])/g)].map(x=>+x[1]);
  if(!m.length)return undefined;const q=[...new Set(m)].sort();return q.length===4?null:q};
const DAYS_OK=v=>{const s=String(v||"").trim().toLowerCase();if(!s||/^(every|all|daily|any)\b/.test(s))return null;
  if(/^week ?days?$/.test(s))return [1,2,3,4,5];if(/^week ?ends?$/.test(s))return [0,6];
  const di=w=>w.length>=2?DAYN.findIndex(n=>n.toLowerCase().startsWith(w.slice(0,3))):-1,out=new Set();
  for(const part of s.split(/[,;/&+·]+|\s+and\s+/)){const rg=part.trim().match(/^([a-z]+)\s*(?:-|–|to|through|thru)\s*([a-z]+)$/);
    if(rg){const a=di(rg[1]),b=di(rg[2]);if(a<0||b<0)return undefined;for(let d=a;;d=(d+1)%7){out.add(d);if(d===b)break}continue}
    for(const w of part.trim().split(/\s+/))if(w){const i=di(w);if(i<0)return undefined;out.add(i)}}
  return out.size?[...out].sort((a,b)=>a-b):undefined};
const fmt=s=>{if(!s)return"";return parse(s).toLocaleDateString(undefined,{month:"short",day:"numeric"})};
const fmtLong=s=>parse(s).toLocaleDateString(undefined,{weekday:"long",month:"long",day:"numeric",year:"numeric"});

/* ---------- status ---------- */
function lastFor(t){
  let best=null;
  const rz=C.resets[t.list]||"";
  for(const e of C.log){ if((e.at||"")<rz)continue; if(e.taskId===t.id||(!e.taskId&&e.scope===t.list&&(!e.taskIds||e.taskIds.includes(t.id)))){ if(!best||e.date>best.date||(e.date===best.date&&(e.at||"")>(best.at||"")))best=e; } }
  const f=t.lastDone; if(f&&f.date&&(!rz||(f.at||"")>=rz)&&(!best||f.date>best.date))best=f;
  return best;
}
function statusOf(t){
  if(t.freq==="Downtime"&&!t.off){const last=lastFor(t);if(!last)return{s:"dt",label:"Never done",last:null};const d=dayDiff(parse(last.date),NOW());return{s:"dt",label:d<1?"Done today":d<60?d+" day"+(d===1?"":"s")+" ago":Math.round(d/30.4)+" months ago",last,ago:d}}
  if(t.off||t.freq==="Optional"||!C.RULE[t.freq])return{s:"opt",label:t.list==="optional"?"Off":"Optional"};
  const last=lastFor(t);
  if(!last&&offQuarter(t)){const n=firstOpen(selPer(perStart(NOW(),3),3,ownQs(t),1));return{s:"wait",label:"Starts in "+QN[qOf(n)-1],last:null,next:iso(n),diff:dayDiff(NOW(),n)}}
  if(!last)return{s:"new",label:C.resets[t.list]?"Not started":"Never logged",last:null};
  {const P=calMonths(t);if(P)return calStatus(t,last,P)}
  const D=ownWday(t),Y=ownDueBy(t),next=Y?nextYearly(parse(last.date),C.RULE[t.freq],Y):D!=null?nextWeekly(parse(last.date),C.RULE[t.freq],D):nextDue(parse(last.date),C.RULE[t.freq],t.freq==="Daily"?taskDays(t):null); const diff=dayDiff(NOW(),next);
  let s,label;
  if(diff<0){s="over";label="Overdue"}else if(diff<=C.RULE[t.freq].soon){s="soon";label=diff===0?"Due today":"Due soon"}else{s="ok";label="On track"}
  return{s,label,last,next:iso(next),diff};
}
const sorted=()=>C.tasks.slice().sort((a,b)=>(a.order??0)-(b.order??0));
const FRANK={Daily:0,Weekly:1,Monthly:2,Quarterly:3,Yearly:4,Downtime:5};
const byDowntime=(a,b)=>{const x=lastFor(a),y=lastFor(b);return (x?1:0)-(y?1:0)||((x&&y)?x.date.localeCompare(y.date):0)||((a.order??0)-(b.order??0))};
const byFreq=(a,b)=>((FRANK[a.trackFreq||"Monthly"]??2)-(FRANK[b.trackFreq||"Monthly"]??2))||((a.order??0)-(b.order??0));
const SUB_ID=/^[A-Za-z0-9_-]{1,40}$/;
const subsOf=t=>Array.isArray(t.subs)?t.subs.filter(x=>x&&typeof x.id==="string"&&SUB_ID.test(x.id)&&typeof x.name==="string"&&x.name.trim()):[];
const subBase=t=>{const l=lastFor(t);return l?(l.at||l.date||"x"):"r"+(C.resets[t.list]||"")};
function liveChecks(t){const base=subBase(t),o={};
  for(const x of subsOf(t)){const c=t["ck_"+x.id];if(c&&typeof c==="object"&&c.base===base&&(t.freq!=="Daily"||c.day===todayISO())&&typeof c.by==="string")o[x.id]=c.by}
  return o}
/* The day each active task turns overdue if nobody logs it (looked up to 62 days ahead), and the day
   before it (its last due day). The Dashboard tiles use this. Same as the Hostinger app's tile snapshot. */
function statusOn(t,day){const keep=C.now;C.now=()=>new Date(day.getTime());try{return statusOf(t)}finally{C.now=keep}}
function overdueDates(){
  const today=parse(todayISO()),out=[];
  for(const t of sorted()){if(t.off||!C.RULE[t.freq])continue;
    const st=statusOf(t);if(!["over","soon","ok","new"].includes(st.s))continue;
    let over=null,due=null;
    if(st.s==="over"){over=iso(today);due=st.next||iso(today)}
    else for(let d=1;d<=62;d++){const day=new Date(today.getFullYear(),today.getMonth(),today.getDate()+d);
      if(statusOn(t,day).s==="over"){over=iso(day);due=iso(new Date(day.getFullYear(),day.getMonth(),day.getDate()-1));break}}
    if(over)out.push({id:t.id,n:String(t.name||"").slice(0,120),f:t.freq,over,due})}
  return out}
return {pad,iso,parse,todayISO,addRule,dayDiff,DAYN,DAYF,WEEK,MONN,MD_RE,QN,QM,openDays,isOpen,nextDue,ownDays,taskDays,daysLost,hasOwnDays,daysText,
  ownWday,wdayLost,nextWeekly,ownDueBy,mdParts,mdRaw,mdOpen,mdText,nextYearly,DUEBY_OK,calMonths,perStart,firstOpen,lastOpen,qOf,ownQs,selPer,offQuarter,
  calStatus,QS_OK,DAYS_OK,fmt,fmtLong,lastFor,statusOf,sorted,FRANK,byDowntime,byFreq,SUB_ID,subsOf,subBase,liveChecks,statusOn,overdueDates};
}
return {make,FREQS,DEF_RULE,SOON_MAX,rulesFrom};
});
