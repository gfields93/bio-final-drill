// Bio Final Drill: adaptive drill app.
// Everything you answer is written to progress.txt (the "memory file"), one line per answer.
(() => {
'use strict';

// ---------------------------------------------------------------- config
const CH={20:'Genes Within Populations',21:'Evidence for Evolution',22:'Origin of Species',23:'Systematics & Phylogeny',24:'Genome Evolution',25:'Origin of Life',26:'Viruses',27:'Prokaryotes',28:'Protists',29:'Seedless Plants',30:'Seed Plants',31:'Fungi',32:'Animal Diversity',33:'Protostomes',34:'Deuterostomes',48:'Circulatory System',53:'Behavioral Biology',54:'Populations',55:'Community Ecology',56:'Ecosystems',57:'Biosphere & Human Impacts'};
const TEST_WEAK=[25,28,31,33,34,57];   // chapters you lost the most points on in Tests 1, 2 and 4
const EXAM=new Date(2026,11,7,16,0);    // Mon Dec 7, 4:00 PM
const SET=10, L='ABCDEFGHIJ';
const WEAK_BELOW=0.65, CLEARED_AT=0.85, EASE_AT=0.80;
const SESSION_GAP=45*60e3;              // a break this long starts a new study session
const RETRY_AFTER=3;                    // a missed question comes back after this many others

const Q=(window.QUESTIONS||[]).filter(q=>q&&q.id&&q.ch);
const QBY=new Map(Q.map(q=>[q.id,q]));
const CHS=[...new Set(Q.map(q=>q.ch))].sort((a,b)=>a-b);
const QPERCH={}; for(const q of Q) QPERCH[q.ch]=(QPERCH[q.ch]||0)+1;
const TOTALQ=Q.length;

const $=id=>document.getElementById(id);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function fmt(s){let t=esc(s).replace(/\*\*(.+?)\*\*/g,'<b>$1</b>').replace(/\^\{([^}]+)\}/g,'<sup>$1</sup>').replace(/\^([−\-+]?\d+(?:\.\d+)?)/g,'<sup>$1</sup>');return t.split(/\n{2,}/).map(p=>'<p>'+p.replace(/\n/g,'<br>')+'</p>').join('')}
const pct=x=>Math.round(x*100);
const chName=c=>`Ch ${c} ${CH[c]||''}`;
function signed(d,unit=''){const n=Math.round(d*100);if(!n)return '';return `<span class="${n>0?'up':'down'}">${n>0?'▲':'▼'} ${Math.abs(n)}${unit}</span>`}
function dayStart(t=Date.now()){const d=new Date(t);d.setHours(0,0,0,0);return d.getTime()}
function toast(msg){const t=$('toast');t.textContent=msg;t.classList.add('on');clearTimeout(toast.h);toast.h=setTimeout(()=>t.classList.remove('on'),3200)}

// ---------------------------------------------------------------- memory file
const LS_TEXT='bfd.text', LS_PEND='bfd.pending';
const HEADER=`# Bio Final Drill: memory file
# The app reads this file to know what you've answered, and adds a line every time you answer.
# Answer lines:  <time, UTC>  <question id>  <right|miss>  <mode>
# Note lines:    @note <question id> <your note>
# Setting lines: @skip <chapter numbers you turned off in Weak chapters>, @endless on|off
# Lines starting with # are ignored. Safe to edit by hand and to commit to git.

`;
let TEXT='', PENDING=[], backend='local', fileHandle=null, needReconnect=false, saveState='idle';

function parse(text){
  const attempts=[], notes={}, seen=new Set(); let skip=new Set(), endless=true;
  for(const raw of text.split(/\r?\n/)){
    const line=raw.trim(); if(!line||line[0]==='#') continue;
    if(line.startsWith('@note')){const m=line.match(/^@note\s+(\S+)\s*(.*)$/);if(m){if(m[2])notes[m[1]]=m[2];else delete notes[m[1]]}continue}
    if(line.startsWith('@endless')){endless=!/off/.test(line);continue}
    if(line.startsWith('@skip')){skip=new Set(line.slice(5).split(/[\s,]+/).filter(Boolean).map(Number));continue}
    const m=line.match(/^(\S+)\s+(\S+)\s+(right|miss)\b\s*(\S*)/); if(!m) continue;
    const t=Date.parse(m[1]); if(isNaN(t)) continue;
    const k=m[1]+'|'+m[2]; if(seen.has(k)) continue; seen.add(k);
    attempts.push({t,qid:m[2],ok:m[3]==='right',mode:m[4]||''});
  }
  attempts.sort((a,b)=>a.t-b.t);
  return {attempts,notes,skip,endless};
}
const answerLine=(t,qid,ok,mode)=>`${new Date(t).toISOString()}  ${qid}  ${ok?'right':'miss'}  ${mode||''}`.trimEnd();
const withNL=t=>t&&!t.endsWith('\n')?t+'\n':t;
const mergeText=(base,pend)=>withNL(base||HEADER)+(pend.length?pend.join('\n')+'\n':'');

function saveLocal(){try{localStorage.setItem(LS_TEXT,TEXT);localStorage.setItem(LS_PEND,JSON.stringify(PENDING))}catch(e){}}
function addLines(lines){TEXT=withNL(TEXT||HEADER)+lines.join('\n')+'\n';PENDING.push(...lines);saveLocal();flush()}

let flushP=Promise.resolve();
function flush(){flushP=flushP.then(doFlush,doFlush);return flushP}
async function doFlush(){
  if(!PENDING.length){saveState='idle';renderStatus();return}
  const batch=PENDING.slice(), body=batch.join('\n')+'\n';
  try{
    if(backend==='server'){const r=await fetch('api/append',{method:'POST',headers:{'Content-Type':'text/plain;charset=utf-8'},body});if(!r.ok)throw new Error(r.status)}
    else if(backend==='file'&&fileHandle&&!needReconnect){await appendToFile(body)}
    else{saveState='idle';renderStatus();return}
    PENDING.splice(0,batch.length);saveLocal();saveState='saved';
  }catch(e){saveState='error'}
  renderStatus();
}
async function appendToFile(s){
  const f=await fileHandle.getFile(); let pre='';
  if(f.size){const last=await f.slice(f.size-1).text();if(last!=='\n')pre='\n'}
  const w=await fileHandle.createWritable({keepExistingData:true});await w.seek(f.size);await w.write(pre+s);await w.close();
}

// file handle kept in IndexedDB so the browser remembers which file to reconnect to
function idb(){return new Promise((res,rej)=>{const r=indexedDB.open('bfd',1);r.onupgradeneeded=()=>r.result.createObjectStore('kv');r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error)})}
async function idbGet(k){try{const d=await idb();return await new Promise(res=>{const r=d.transaction('kv').objectStore('kv').get(k);r.onsuccess=()=>res(r.result);r.onerror=()=>res(null)})}catch(e){return null}}
async function idbSet(k,v){try{const d=await idb();await new Promise(res=>{const t=d.transaction('kv','readwrite');t.objectStore('kv').put(v,k);t.oncomplete=res;t.onerror=res})}catch(e){}}
async function loadFromHandle(){const t=await (await fileHandle.getFile()).text();TEXT=mergeText(t,PENDING);saveLocal()}

async function connectFile(){
  try{
    const [h]=await window.showOpenFilePicker({types:[{description:'progress.txt',accept:{'text/plain':['.txt']}}]});
    if((await h.requestPermission({mode:'readwrite'}))!=='granted'){toast('The browser needs permission to save to that file.');return}
    fileHandle=h;backend='file';needReconnect=false;await idbSet('handle',h);await loadFromHandle();
    rebuild();await flush();renderAll();toast(`Connected to ${h.name}`);
  }catch(e){if(e&&e.name!=='AbortError')toast('Could not open that file.')}
}
async function reconnect(){
  try{if((await fileHandle.requestPermission({mode:'readwrite'}))!=='granted')return;needReconnect=false;await loadFromHandle();rebuild();await flush();renderAll()}
  catch(e){toast('Could not reopen the file. Connect it again.');backend='local';fileHandle=null;renderAll()}
}
function download(){
  const blob=new Blob([TEXT||HEADER],{type:'text/plain'}), a=document.createElement('a');
  a.href=URL.createObjectURL(blob);a.download='progress.txt';document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),2000);
  if(backend==='local'){PENDING=[];saveLocal();renderStatus()}
}
async function loadPicked(file){
  const t=await file.text();
  if(!/^\s*#|right|miss/.test(t)){toast('That file does not look like progress.txt.');return}
  TEXT=mergeText(t,PENDING);saveLocal();rebuild();renderAll();toast(`Loaded ${M.attempts.length} answers from ${file.name}`);
}

function renderStatus(){
  const el=$('status'), tx=$('statusText'), bt=$('statusBtns'), hasFS='showOpenFilePicker' in window;
  let cls='', msg='', btns='';
  const n=PENDING.length;
  if(backend==='server'){
    cls=saveState==='error'?'err':'ok';
    msg=saveState==='error'?`Could not reach the app server. ${n} answer${n===1?'':'s'} waiting; they'll save when it's back.`:`Saving to <b>progress.txt</b> in the app folder after every answer.`;
    if(saveState==='error')btns=`<button class="btn small" data-act="retry">Try again</button>`;
  }else if(backend==='file'){
    if(needReconnect){cls='warn';msg=`Click to keep saving to <b>${esc(fileHandle.name)}</b>.`;btns=`<button class="btn small primary" data-act="reconnect">Reconnect ${esc(fileHandle.name)}</button>`}
    else{cls=saveState==='error'?'err':'ok';msg=saveState==='error'?`Could not write to ${esc(fileHandle.name)}. ${n} waiting.`:`Saving to <b>${esc(fileHandle.name)}</b> after every answer.`;if(saveState==='error')btns=`<button class="btn small" data-act="retry">Try again</button>`}
  }else{
    cls=n?'warn':'';
    msg=n?`Saved in this browser only. <b>${n} answer${n===1?'':'s'}</b> not in progress.txt yet.`:`Saved in this browser.`;
    btns=(hasFS?`<button class="btn small primary" data-act="connect">Connect progress.txt</button>`:'')+`<button class="btn small" data-act="download">Download progress.txt</button>`;
  }
  el.className='status '+cls;tx.innerHTML=`<span class="dot"></span>${msg}`;bt.innerHTML=btns;
  renderData();
}
function renderData(){
  const hasFS='showOpenFilePicker' in window;
  $('dataHelp').innerHTML=`Your history lives in <b>progress.txt</b>: plain text, one line per answer, plus your notes. ${
    backend==='server'?'You started the app with <code>serve.py</code>, so every answer is added to the file in the app folder automatically. Commit it whenever you like.'
    :backend==='file'?'This browser writes straight to the file you connected. Commit it whenever you like.'
    :hasFS?'Connect the file once and this browser writes every answer to it. Or run <code>python3 serve.py</code> in the app folder, which works in any browser.'
    :'This browser cannot write files directly. Run <code>python3 serve.py</code> in the app folder to save automatically, or download progress.txt when you finish and replace the copy in the folder.'
  } The browser also keeps a backup copy.`;
  $('dataBtns').innerHTML=(backend!=='server'&&hasFS?`<button class="btn small" data-act="connect">${backend==='file'?'Connect a different file':'Connect progress.txt'}</button>`:'')+
    (backend==='local'?`<button class="btn small" data-act="load">Open progress.txt (read only)</button>`:'')+
    `<button class="btn small" data-act="download">Download a copy</button>`;
}
document.addEventListener('click',e=>{
  const b=e.target.closest('[data-act]');if(!b)return;
  const a=b.dataset.act;
  if(a==='connect')connectFile();else if(a==='reconnect')reconnect();else if(a==='download')download();
  else if(a==='retry')flush();else if(a==='load')$('fileIn').click();
});
$('fileIn').addEventListener('change',e=>{const f=e.target.files[0];if(f)loadPicked(f);e.target.value=''});

// ---------------------------------------------------------------- model
let M={attempts:[],notes:{},skip:new Set(),endless:true}, ST={}, CHSC={}, HIST=null;

function qstats(att){
  const st={};
  for(const a of att){if(!QBY.has(a.qid))continue;
    const s=st[a.qid]||(st[a.qid]={n:0,ok:0,bad:0,streak:0,last:0,lastOk:null,recent:[]});
    s.n++;if(a.ok){s.ok++;s.streak++}else{s.bad++;s.streak=0}s.last=a.t;s.lastOk=a.ok;s.recent.push(a.ok);if(s.recent.length>3)s.recent.shift()}
  return st;
}
// How well you know one question right now: last 3 tries, newest counts most.
const RW=[0.6,0.3,0.1];
function strength(recent){let w=0,v=0;for(let i=0;i<recent.length;i++){const x=RW[i];w+=x;v+=x*(recent[recent.length-1-i]?1:0)}return w?v/w:0}
// Chapter score: average strength of the questions you've seen, pulled toward 50% while you've seen only a few.
const PRIOR=0.5, PRIOR_K=2;
const chScore=(sum,seen)=>(sum+PRIOR*PRIOR_K)/(seen+PRIOR_K);
function chapterScores(st){
  const o={};for(const c of CHS)o[c]={sum:0,seen:0,n:0,ok:0,flags:0};
  for(const q of Q){const s=st[q.id];if(!s)continue;const c=o[q.ch];c.seen++;c.sum+=strength(s.recent);c.n+=s.n;c.ok+=s.ok;if(s.bad>=2)c.flags++}
  for(const c of CHS)o[c].score=chScore(o[c].sum,o[c].seen);
  return o;
}
function readinessOf(sc){let w=0,v=0;for(const c of CHS){w+=QPERCH[c];v+=QPERCH[c]*sc[c].score}return w?v/w:0}
const isFlag=s=>s&&s.bad>=2;

// Replays every answer in order to get the score history (per answer and per session).
function history(){
  if(HIST)return HIST;
  const rec={}, sum={}, seen={}, sc={};
  for(const c of CHS){sum[c]=0;seen[c]=0;sc[c]=chScore(0,0)}
  let wsum=0,vsum=0;for(const c of CHS){wsum+=QPERCH[c];vsum+=QPERCH[c]*sc[c]}
  const steps=[], sessions=[]; let cur=null;
  for(const a of M.attempts){
    const q=QBY.get(a.qid);if(!q)continue;
    const r=rec[a.qid]||(rec[a.qid]=[]), c=q.ch;
    if(r.length)sum[c]-=strength(r);else seen[c]++;
    r.push(a.ok);if(r.length>3)r.shift();sum[c]+=strength(r);
    vsum-=QPERCH[c]*sc[c];sc[c]=chScore(sum[c],seen[c]);vsum+=QPERCH[c]*sc[c];
    const ready=vsum/wsum;
    steps.push({t:a.t,ready,ch:c,chs:sc[c]});
    if(!cur||a.t-cur.end>SESSION_GAP){cur={start:a.t,end:a.t,n:0,ok:0,ch:{},startReady:steps.length>1?steps[steps.length-2].ready:chScore(0,0)};sessions.push(cur)}
    cur.end=a.t;cur.n++;if(a.ok)cur.ok++;cur.ready=ready;cur.sc={...sc};
  }
  return HIST={steps,sessions};
}
// Score values as they were at the start of today (for "since this morning" arrows).
function morning(){
  const h=history(), t0=dayStart();
  let s=null;for(const x of h.sessions){if(x.end<t0)s=x;else break}
  if(s)return{ready:s.ready,sc:s.sc};
  const sc={};for(const c of CHS)sc[c]=chScore(0,0);return{ready:readinessOf(Object.fromEntries(CHS.map(c=>[c,{score:sc[c]}]))),sc};
}
function rebuild(){M=parse(TEXT);ST=qstats(M.attempts);CHSC=chapterScores(ST);HIST=null}

// ---------------------------------------------------------------- weak chapters
function weakInfo(){
  const out=[];
  for(const c of CHS){const s=CHSC[c], test=TEST_WEAK.includes(c), low=s.n>=5&&s.score<WEAK_BELOW;
    if(!test&&!low)continue;
    const cleared=!low&&test&&s.score>=CLEARED_AT&&s.seen>=Math.min(8,QPERCH[c]);
    out.push({ch:c,...s,test,low,cleared})}
  return out.sort((a,b)=>a.cleared-b.cleared||a.score-b.score||a.ch-b.ch);
}
function weakChosen(){
  const w=weakInfo(), open=w.filter(x=>!x.cleared), on=open.filter(x=>!M.skip.has(x.ch));
  return (on.length?on:open.length?open:w).map(x=>x.ch);
}
function renderWeak(){
  const w=weakInfo(), sec=$('weakSec');
  if(!w.length){sec.hidden=true;return}sec.hidden=false;
  const on=new Set(weakChosen()), mo=morning(), h=history();
  $('weakList').innerHTML=w.map(x=>{
    const cls=x.score<0.6?'no':x.score<0.8?'mid':'ok', d=x.score-mo.sc[x.ch];
    const tags=[x.cleared?'cleared ✓':'',x.test?'weak on a test':'',x.low?'under 65% here':''].filter(Boolean).join(' · ');
    return `<button class="wk ${x.cleared?'done':on.has(x.ch)?'on':''}" data-wk="${x.ch}" ${x.cleared?'aria-disabled="true"':`aria-pressed="${on.has(x.ch)}"`}>
      <span class="wn">${esc(chName(x.ch))}</span>${spark(h,x.ch)}<span class="wp ${x.seen?cls:''}">${x.seen?pct(x.score)+'%':'–'}<small>${signed(d)||'&nbsp;'}</small></span>
      <span class="wt">${tags} · seen ${x.seen}/${QPERCH[x.ch]} · ${x.n} answers</span></button>`}).join('');
  const n=Q.filter(q=>on.has(q.ch)).length;
  $('weakGo').textContent=`Drill ${on.size} weak chapter${on.size===1?'':'s'} (${n} questions)`;
}
$('weakSec').addEventListener('click',e=>{
  const t=e.target.closest('button');if(!t)return;
  if(t.id==='weakGo'){start('weak');return}
  const c=+t.dataset.wk;if(!c||t.classList.contains('done'))return;
  const skip=new Set(M.skip);
  if(skip.has(c))skip.delete(c);else{if(weakChosen().length<=1){toast('Keep at least one weak chapter on.');return}skip.add(c)}
  addLines([`@skip ${[...skip].sort((a,b)=>a-b).join(',')}`]);rebuild();renderWeak();if(!drill)renderDrill();
});

// ---------------------------------------------------------------- picking (adaptive, one question at a time)
function weight(q,s,now){let w;
  if(!s)w=3;
  else if(s.lastOk===false)w=(now-s.last>12*36e5)?5:1.5;
  else{const iv=[1,3,7,14,30][Math.min(s.streak-1,4)]*864e5;w=(now-s.last>=iv)?2.5:0.15}
  if(/^BSC2011 Test/.test(q.source||''))w*=2;if(isFlag(s))w*=1.5;return w}
function pickW(ws){const tot=ws.reduce((a,b)=>a+b,0);let r=Math.random()*tot;for(let i=0;i<ws.length;i++){r-=ws[i];if(r<=0)return i}return ws.length-1}
function poolFor(mode,exclude){
  if(mode==='flag')return Q.filter(q=>isFlag(ST[q.id])&&!exclude.has(q.id));
  if(mode==='new')return Q.filter(q=>!ST[q.id]&&!exclude.has(q.id));
  if(mode==='weak'){const on=new Set(weakChosen());return Q.filter(q=>on.has(q.ch)&&!exclude.has(q.id))}
  return Q.filter(q=>!exclude.has(q.id));
}
function pickNext(){
  const d=drill, n=d.asked.length;
  // 1) a question you missed earlier in this session, if it's due again
  const due=d.retry.findIndex(r=>r.due<=n);
  if(due>=0)return {id:d.retry.splice(due,1)[0].qid,retry:true};
  // 2) otherwise choose a chapter, then a question, from current scores
  const asked=new Set(d.asked), now=Date.now();
  let pool=poolFor(d.mode,asked);
  if(!pool.length&&d.retry.length)return {id:d.retry.shift().qid,retry:true};
  // Endless: once every question in the pool has come up, start reusing them, but never the last few
  if(!pool.length&&d.endless)for(const k of [20,8,3,1]){pool=poolFor(d.mode,new Set(d.asked.slice(-k)));if(pool.length)break}
  if(!pool.length)return null;
  const byCh={};for(const q of pool)(byCh[q.ch]=byCh[q.ch]||[]).push(q);
  const chs=Object.keys(byCh).map(Number), lastCh=n?QBY.get(d.asked[n-1]).ch:null;
  const cw=chs.map(c=>{
    const s=CHSC[c].score, inSess=d.chCount[c]||0;
    let w;
    if(d.mode==='weak'){w=Math.pow(1.1-s,2)+0.02;if((d.chStreak[c]||0)>=3&&s>=EASE_AT)w*=0.2}
    else if(d.mode==='mix'){const unseen=byCh[c].filter(q=>!ST[q.id]).length;w=(unseen+2)*(1.25-s)/(1+0.6*inSess)}
    else if(d.mode==='flag'){w=byCh[c].length}
    else w=byCh[c].length/(1+0.6*inSess);
    if(c===lastCh&&chs.length>1)w*=0.25;
    return w});
  const c=chs[pickW(cw)], qs=byCh[c];
  const qw=qs.map(q=>{const s=ST[q.id];let w=weight(q,s,now);
    if(d.mode==='weak'&&s&&s.lastOk===false)w*=2;
    if(d.mode==='mix'&&!s)w*=3;
    if(d.mode==='flag')w=(s.lastOk===false?3:1)*s.bad;
    return w});
  return {id:qs[pickW(qw)].id,retry:false};
}

// ---------------------------------------------------------------- drill
let drill=null;
const MODE_NAME={mix:'Final mix',flag:'Flagged review',new:'Unseen only',weak:'Weak chapters'};
function start(mode){
  if(!drill||drill.mode!==mode||drill.endless!==M.endless){
    const base={};for(const c of CHS)base[c]=CHSC[c].score;
    drill={mode,endless:M.endless,base,baseReady:readinessOf(CHSC),asked:[],res:[],retry:[],retried:{},chCount:{},chStreak:{},eased:new Set(),touched:[],set:[],cur:null,phase:'q',sel:[],last:null};
    if(mode==='weak')drill.touched=weakChosen();
  }
  drill.set=[];
  if(!advance()){toast('Nothing left for that set right now.');drill=null;renderDrill();return}
  renderDrill();$('drill').scrollIntoView({block:'start',behavior:'smooth'});
}
// Choices are shown in a fresh random order each time a question comes up. drill.order[displayPos] = original index;
// drill.sel, q.key and q.keys always use original indices, so grading and explanations don't depend on the order.
function shuffled(n){const a=[...Array(n).keys()];for(let i=n-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]]}return a}
// ---- fill-in-the-blank grading: exact match after normalizing case, punctuation, spacing and a leading article.
// Spelling counts (like the exam); a near miss gets a spelling hint but is still a miss.
const norm=t=>String(t||'').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9 ]+/g,' ').replace(/\s+/g,' ').trim().replace(/^(a|an|the) /,'');
function editDist(a,b){const m=a.length,n=b.length;let p=Array.from({length:n+1},(_,j)=>j);for(let i=1;i<=m;i++){const c=[i];for(let j=1;j<=n;j++)c[j]=Math.min(p[j]+1,c[j-1]+1,p[j-1]+(a[i-1]===b[j-1]?0:1));p=c}return p[n]}
function gradeFr(q,typed){
  const t=norm(typed), acc=(q.accept||[]).map(norm);
  if(!t)return {ok:false,blank:true};
  if(acc.includes(t))return {ok:true};
  let best=null,bd=1e9;for(const a of acc){const d=editDist(t,a);if(d<bd){bd=d;best=a}}
  return {ok:false,near:best&&bd<=Math.max(1,Math.floor(best.length/5))?best:null};
}
const canGrade=q=>q.type==='fr'&&Array.isArray(q.accept)&&q.accept.length;
function checkFr(){const q=QBY.get(drill.cur), el=$('frIn');if(!el)return;drill.typed=el.value;drill.fr=gradeFr(q,el.value);answer(drill.fr.ok)}
function advance(){const p=pickNext();if(!p)return false;const q=QBY.get(p.id);drill.cur=p.id;drill.curRetry=p.retry;drill.phase='q';drill.sel=[];drill.last=null;drill.typed='';drill.fr=null;drill.order=shuffled((q.choices||[]).length);return true}
function answer(ok){
  const d=drill, q=QBY.get(d.cur), c=q.ch;
  const before=CHSC[c].score, rBefore=readinessOf(CHSC);
  d.phase='a';d.asked.push(q.id);d.res.push(ok);d.set.push(ok);d.chCount[c]=(d.chCount[c]||0)+1;
  if(!d.touched.includes(c))d.touched.push(c);
  d.chStreak[c]=ok?(d.chStreak[c]||0)+1:0;
  if(!ok&&(d.retried[q.id]||0)<2){d.retried[q.id]=(d.retried[q.id]||0)+1;d.retry.push({qid:q.id,due:d.asked.length+RETRY_AFTER})}
  addLines([answerLine(Date.now(),q.id,ok,d.mode)]);rebuild();
  const after=CHSC[c].score;
  d.last={ch:c,d:after-before,rd:readinessOf(CHSC)-rBefore,ok};
  if(d.mode==='weak'&&!d.eased.has(c)&&d.chStreak[c]>=3&&after>=EASE_AT){d.eased.add(c);toast(`${chName(c)} is up to ${pct(after)}%. Easing off it for now.`)}
  if(TEST_WEAK.includes(c)&&before<CLEARED_AT&&after>=CLEARED_AT&&CHSC[c].seen>=Math.min(8,QPERCH[c]))toast(`${chName(c)} cleared: ${pct(after)}%!`);
  renderAll();
}

function liveHtml(){
  const d=drill, ready=readinessOf(CHSC), rd=ready-d.baseReady;
  // touched chapters first, then the lowest of the chosen weak chapters, capped so the question stays on screen
  const MAXROWS=6, hotCh=d.last&&d.last.ch;
  let chs=d.touched.filter(c=>d.chCount[c]).sort((a,b)=>(b===hotCh)-(a===hotCh)||(d.chCount[b]-d.chCount[a]));
  if(d.mode==='weak')for(const c of weakChosen().sort((a,b)=>CHSC[a].score-CHSC[b].score))if(!chs.includes(c))chs.push(c);
  const more=Math.max(0,chs.length-MAXROWS);chs=chs.slice(0,MAXROWS);
  const rows=chs.sort((a,b)=>CHSC[a].score-CHSC[b].score).map(c=>{
    const s=CHSC[c].score, b=d.base[c], diff=s-b, hot=d.last&&d.last.ch===c;
    const chip=hot&&Math.round(d.last.d*100)?`<span class="chip ${d.last.d>0?'up':'down'}">${d.last.d>0?'+':'−'}${Math.abs(Math.round(d.last.d*100))}</span>`:'';
    return `<div class="lrow ${hot?'hot flash':''}" title="${esc(chName(c))}: ${pct(b)}% at the start of this session, ${pct(s)}% now">
      <span class="nm">Ch ${c} ${esc(CH[c]||'')}</span>
      <span class="track"><span class="fill" style="width:${pct(s)}%"></span><span class="goal" style="left:${pct(EASE_AT)}%"></span><span class="base" style="left:calc(${pct(b)}% - 1px)"></span></span>
      <span class="val">${pct(s)}%${chip||(Math.round(diff*100)?' '+signed(diff):'')}</span></div>`}).join('');
  return `<div class="live"><div class="live-top"><span class="small muted">This session · ${d.res.filter(Boolean).length}/${d.res.length} right</span>
    <span>Readiness <b>${pct(ready)}%</b> ${signed(rd)}</span></div>
    ${rows||'<p class="small muted" style="margin:0">Chapter scores show up here as you answer.</p>'}
    <p class="small muted" style="margin:6px 0 0">${more?`+${more} more chapter${more>1?'s':''} in this drill · `:''}Dark tick = start of this session · dotted line = 80% target</p></div>`;
}
function renderDrill(){
  const el=$('drill');
  if(!Q.length){el.innerHTML='<p>No questions found. Make sure <code>questions.js</code> is next to <code>index.html</code>.</p>';return}
  if(!drill){
    const nf=Q.filter(q=>isFlag(ST[q.id])).length, nn=Q.filter(q=>!ST[q.id]).length, nw=weakChosen().length;
    const E=M.endless;
    el.innerHTML=`<div class="row between"><h2 style="font-size:24px">${E?'Start drilling':'Start a set'}</h2>
      <button class="toggle" data-endless aria-pressed="${E}"><span class="sw"></span>Endless</button></div>
      <p class="muted" style="margin:6px 0 0">${E?'Questions keep coming until you hit <b>Stop</b>. No set breaks.':'Sets are 10 questions, with a summary after each.'} Each question is picked from how you're doing right now, and misses come back a few questions later.</p>
      <div class="modes"><button class="btn primary" data-go="weak">Weak chapters<small>${nw} chapters, lowest scores first</small></button>
      <button class="btn" data-go="mix">Final mix<small>All chapters, unseen and shaky first</small></button>
      <button class="btn" data-go="flag" ${nf?'':'disabled'}>Flagged review<small>${nf} missed 2+ times</small></button>
      <button class="btn" data-go="new" ${nn?'':'disabled'}>Unseen only<small>${nn} never answered</small></button></div>`;
    return;
  }
  const d=drill;
  if(d.phase==='done'){
    const R=d.endless?d.res:d.set, ok=R.filter(Boolean).length, ready=readinessOf(CHSC);
    const moved=d.touched.filter(c=>d.chCount[c]).map(c=>({c,b:d.base[c],s:CHSC[c].score})).sort((a,b)=>(b.s-b.b)-(a.s-a.b));
    el.innerHTML=`${liveHtml()}<h2 style="font-size:26px">${ok} of ${R.length} right${d.endless?' this session':''}</h2><div class="dots" style="margin:10px 0">${R.slice(-60).map(r=>`<i class="${r?'ok':'no'}"></i>`).join('')}</div>
      <p style="margin:0 0 6px">Readiness this session: <b>${pct(d.baseReady)}% → ${pct(ready)}%</b> ${signed(ready-d.baseReady)}</p>
      ${moved.length?`<p class="small muted" style="margin:0 0 12px">${moved.map(m=>`Ch ${m.c}: ${pct(m.b)}→${pct(m.s)}%`).join(' · ')}</p>`:''}
      ${d.retry.length?`<p class="retry">${d.retry.length} missed question${d.retry.length>1?'s':''} still waiting for a retry. They come first when you continue.</p>`:''}
      <div class="row"><button class="btn primary" data-go="${d.mode}">${d.endless?'Keep going':'Another 10'}</button><button class="btn" data-close>Done for now</button></div>`;
    return;
  }
  const q=QBY.get(d.cur);if(!q){if(!advance()){d.phase='done'}renderDrill();return}
  const s=ST[q.id], ans=d.phase==='a', res=ans?d.res[d.res.length-1]:undefined, note=M.notes[q.id];
  let body='';
  if(q.type==='mc'||q.type==='multi'){
    const keys=q.type==='multi'?(q.keys||[]):[q.key];
    const ord=d.order&&d.order.length===(q.choices||[]).length?d.order:(q.choices||[]).map((_,i)=>i);
    body=`<div class="choices">${ord.map((i,pos)=>{const c=q.choices[i];let cls='';if(ans){if(keys.includes(i))cls='right';else if(d.sel.includes(i))cls='wrong'}else if(d.sel.includes(i))cls='sel';
      return `<button class="choice ${cls}" data-ch="${i}" ${ans?'disabled':''}><span class="L">${L[pos]}</span><span>${fmt(c)}</span></button>`}).join('')}</div>`;
    if(q.type==='multi'&&!ans)body+=`<div class="row" style="margin-top:10px"><span class="muted small">Select all that apply.</span><button class="btn primary" data-check ${d.sel.length?'':'disabled'}>Check</button></div>`;
  }else if(canGrade(q)){
    body=ans?`<input type="text" class="frbox ${res?'right':'wrong'}" value="${esc(d.typed)}" disabled aria-label="Your answer">`
      :`<div class="row" style="flex-wrap:nowrap"><input type="text" class="frbox" id="frIn" placeholder="Type your answer" aria-label="Your answer" autocomplete="off" autocapitalize="off" spellcheck="false"><button class="btn primary" data-frcheck>Check</button></div>`;
  }else{
    body=`<textarea id="scratch" placeholder="Type your answer, then check it"></textarea>`;
    if(!ans)body+=`<div class="row" style="margin-top:8px"><button class="btn primary" data-reveal>Show answer</button></div>`;
  }
  let after='';
  if(d.phase==='r'){
    after=`<div class="explain">${fmt(q.ans)}</div><div class="row"><span class="muted small">How did you do?</span><button class="btn" data-self="1" style="color:var(--good);border-color:var(--good)">I got it</button><button class="btn" data-self="0" style="color:var(--bad);border-color:var(--bad)">I missed it</button></div>`;
  }else if(ans){
    const l=d.last, a1=l?pct(CHSC[l.ch].score):0, a0=l?pct(CHSC[l.ch].score-l.d):0, chg=!l?'':a0===a1?`${chName(l.ch)} holds at ${a1}%`:`${chName(l.ch)} ${a0}% → ${a1}%`;
    after=`<div class="verdict ${res?'ok':'no'}">${res?'Correct':'Not quite'}<span class="chg">${esc(chg)}</span></div>${whyHtml(q,res)}
      ${note?`<div class="note"><b>Your note:</b> ${esc(note)}</div>`:''}
      <details class="notebox" ${!res&&!note?'':''}><summary>${note?'Edit your note':'Add a note to yourself for next time'}</summary>
        <div class="row" style="margin:6px 0 12px;flex-wrap:nowrap"><input type="text" id="noteIn" value="${esc(note||'')}" placeholder="e.g. Ascomycetes = sac fungi" aria-label="Note for this question"><button class="btn small" data-note>Save</button></div></details>
      <button class="btn primary" data-next>${d.endless||d.set.length<SET?'Next question':'Finish set'}</button>`;
  }
  const hist=s?`<span class="pill ${isFlag(s)?'flag':s.lastOk?'ok':'no'}">${isFlag(s)?'Flagged · ':''}${s.ok}/${s.n} before</span>`:'<span class="pill">new</span>';
  let prog;
  if(d.endless){
    const last=d.res.slice(-14), num=ans?d.res.length:d.res.length+1, r10=d.res.slice(-10), ok10=r10.filter(Boolean).length;
    prog=`<div class="row" style="gap:10px"><div class="dots">${last.map(r=>`<i class="${r?'ok':'no'}"></i>`).join('')}${ans?'':'<i class="cur"></i>'}</div>
      <span class="muted small">#${num}${r10.length>=5?` · last ${r10.length}: ${ok10} right`:''}</span></div><button class="btn small" data-stop>Stop</button>`;
  }else{
    const shown=ans?d.set.length:d.set.length+1;
    prog=`<div class="dots">${Array.from({length:SET},(_,i)=>`<i class="${i<d.set.length?(d.set[i]?'ok':'no'):i===d.set.length&&!ans?'cur':''}"></i>`).join('')}</div><span class="muted small">${shown} / ${SET}</span>`;
  }
  el.innerHTML=`${liveHtml()}
    <div class="row between" style="margin-bottom:10px">${prog}</div>
    <div class="qmeta">${d.curRetry?'<span class="retry">↻ Retry of a miss</span>':''}${ans||d.phase==='r'?`<span>${esc(chName(q.ch))}</span><span>${esc(q.topic||'')}</span>`:`<span>${MODE_NAME[d.mode]}</span>`}${hist}</div>
    <div class="qtext">${fmt(q.q)}</div>${body}${after}`;
  const fi=$('frIn');if(fi&&matchMedia('(pointer:fine)').matches)fi.focus({preventScroll:true});
  // after answering a fill-in, move focus off the input so Enter goes to Next
  if(ans&&canGrade(q))document.activeElement?.blur?.();
}
function whyHtml(q,res){
  if(canGrade(q)){const f=drill.fr||{};
    const hint=res?'':f.blank?'<p class="small muted" style="margin:4px 0">You left it blank.</p>':f.near?`<p class="small" style="margin:4px 0;color:var(--warn)"><b>Close: check your spelling.</b> The exam needs it exact: <b>${esc(f.near)}</b>.</p>`:'';
    return hint+`<div class="explain ${res?'ok':'no'}">${fmt(q.ans)}</div>`}
  const w=Array.isArray(q.why)?q.why:null, keys=q.type==='multi'?(q.keys||[]):[q.key];
  const ord=drill.order||[], pos=i=>ord.includes(i)?ord.indexOf(i):i;
  const picked=(q.type==='mc'||q.type==='multi')?[...drill.sel].sort((a,b)=>pos(a)-pos(b)):[];
  const lines=w?picked.filter(i=>w[i]).map(i=>{const good=keys.includes(i);return `<div class="explain ${good?'ok':'no'}"><p><b>${L[pos(i)]} is ${good?'right':'wrong'}:</b> ${fmt(w[i]).replace(/^<p>|<\/p>$/g,'')}</p></div>`}).join(''):'';
  if(lines&&res)return lines;
  return lines+(lines?'<p class="small muted" style="margin:10px 0 4px">The answer</p>':'')+`<div class="explain ${res?'ok':'no'}">${fmt(q.ans)}</div>`;
}
function next(){
  if(drill.endless&&drill.res.length&&drill.res.length%25===0){const r=readinessOf(CHSC);toast(`${drill.res.length} answered this session. Readiness ${pct(drill.baseReady)}% → ${pct(r)}%`)}
  if(!drill.endless&&drill.set.length>=SET){drill.phase='done';renderDrill();$('drill').scrollIntoView({block:'start',behavior:'smooth'});return}
  if(!advance())drill.phase='done';
  renderDrill();$('drill').scrollIntoView({block:'start',behavior:'smooth'});
}
function stop(){if(!drill)return;if(!drill.res.length){drill=null;renderAll();return}drill.phase='done';renderDrill();$('drill').scrollIntoView({block:'start',behavior:'smooth'})}
function choose(i){
  const q=QBY.get(drill.cur);if(drill.phase!=='q'||!q.choices||i>=q.choices.length)return;
  if(q.type==='mc'){drill.sel=[i];answer(i===q.key);return}
  const s=new Set(drill.sel);s.has(i)?s.delete(i):s.add(i);drill.sel=[...s];renderDrill();
}
function check(){const q=QBY.get(drill.cur);if(!drill.sel.length)return;answer([...(q.keys||[])].sort().join()===[...drill.sel].sort().join())}
function saveNote(){
  const v=($('noteIn').value||'').replace(/\s+/g,' ').trim(), id=drill.cur;
  if((M.notes[id]||'')===v)return;
  addLines([`@note ${id}${v?' '+v:''}`]);rebuild();renderDrill();renderFlags();toast(v?'Note saved':'Note removed');
}
$('drill').addEventListener('click',e=>{
  const t=e.target.closest('button');if(!t)return;
  if(t.dataset.go){start(t.dataset.go);return}
  if(t.hasAttribute('data-endless')){addLines([`@endless ${M.endless?'off':'on'}`]);rebuild();renderDrill();return}
  if(t.hasAttribute('data-close')){drill=null;renderAll();return}
  if(t.hasAttribute('data-stop')){stop();return}
  if(!drill)return;
  if(t.dataset.ch!==undefined){choose(+t.dataset.ch);return}
  if(t.hasAttribute('data-check')){check();return}
  if(t.hasAttribute('data-frcheck')){checkFr();return}
  if(t.hasAttribute('data-reveal')){drill.phase='r';renderDrill();return}
  if(t.dataset.self!==undefined){answer(t.dataset.self==='1');return}
  if(t.hasAttribute('data-note')){saveNote();return}
  if(t.hasAttribute('data-next')){next()}
});
document.addEventListener('keydown',e=>{
  if(!drill||e.metaKey||e.ctrlKey||e.altKey)return;
  const typing=/^(INPUT|TEXTAREA)$/.test(document.activeElement?.tagName||'');
  if(typing){if(e.key==='Enter'&&document.activeElement.id==='noteIn'){e.preventDefault();saveNote()}
    else if(e.key==='Enter'&&document.activeElement.id==='frIn'&&drill.phase==='q'){e.preventDefault();checkFr()}return}
  const k=e.key.toLowerCase();
  if(k==='escape'&&drill.phase!=='done'){e.preventDefault();stop();return}
  if(drill.phase==='q'){
    let i=-1;if(/^[1-9]$/.test(k))i=+k-1;else if(/^[a-j]$/.test(k))i=k.charCodeAt(0)-97;
    if(i>=0){e.preventDefault();const o=drill.order;if(o&&i<o.length)choose(o[i]);return}
    if(k==='enter'){const q=QBY.get(drill.cur);e.preventDefault();if(q.type==='multi')check();else if(q.type==='fr'){if(canGrade(q))checkFr();else{drill.phase='r';renderDrill()}}}
  }else if(drill.phase==='a'&&k==='enter'){e.preventDefault();next()}
  else if(drill.phase==='done'&&k==='enter'){e.preventDefault();start(drill.mode)}
});

// ---------------------------------------------------------------- charts
function spark(h,c){
  const pts=h.sessions.map(s=>s.sc[c]);
  const vals=[chScore(0,0),...pts].filter((v,i,a)=>i===0||v!==a[i-1]||i===a.length-1);
  if(vals.length<2)return '<span class="spark" style="width:72px"></span>';
  const W=72,H=22,lo=Math.min(...vals,0.4),hi=Math.max(...vals,1);
  const x=i=>2+i*(W-6)/(vals.length-1), y=v=>H-3-(v-lo)/(hi-lo)*(H-6);
  return `<svg class="spark" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="Chapter ${c} score trend: ${vals.map(pct).join(', ')}"><title>${vals.map(pct).join(' → ')}%</title><path d="${vals.map((v,i)=>(i?'L':'M')+x(i).toFixed(1)+' '+y(v).toFixed(1)).join('')}"/><circle cx="${x(vals.length-1)}" cy="${y(vals.at(-1))}" r="2.5"/></svg>`;
}
function renderTrend(){
  const h=history(), S=h.sessions, el=$('trend');
  if(S.length<1){el.innerHTML='<p class="muted small">Answer a few questions to start the line.</p>';$('trendSum').textContent='';return}
  const pts=S.map(s=>({t:s.end,ready:s.ready,n:s.n,ok:s.ok,start:s.start}));
  const W=700,H=220,ml=40,mr=14,mt=14,mb=30;
  const lo=Math.max(0,Math.floor((Math.min(...pts.map(p=>p.ready))-0.05)*10)/10), hi=Math.min(1,Math.ceil((Math.max(...pts.map(p=>p.ready))+0.03)*10)/10);
  const x=i=>ml+(pts.length===1?0:i*(W-ml-mr)/(pts.length-1)), y=v=>mt+(1-(v-lo)/(hi-lo||1))*(H-mt-mb);
  const ticks=[];for(let v=lo;v<=hi+1e-9;v+=0.1)ticks.push(+v.toFixed(2));
  const dfmt=t=>new Date(t).toLocaleDateString(undefined,{month:'short',day:'numeric'});
  const dayLbl=[];let prev='';pts.forEach((p,i)=>{const d=dfmt(p.t);if(d!==prev){dayLbl.push({i,d});prev=d}});
  el.innerHTML=`<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Readiness by session, from ${pct(pts[0].ready)}% to ${pct(pts.at(-1).ready)}%">
    <g class="grid">${ticks.map(v=>`<line x1="${ml}" x2="${W-mr}" y1="${y(v)}" y2="${y(v)}"/><text x="${ml-8}" y="${y(v)+4}" text-anchor="end">${pct(v)}%</text>`).join('')}</g>
    ${dayLbl.map(l=>`<text x="${x(l.i)}" y="${H-8}" text-anchor="middle">${l.d}</text>`).join('')}
    <line class="xh" id="xh" y1="${mt}" y2="${H-mb}" x1="0" x2="0" visibility="hidden"/>
    <path class="ln" d="${pts.map((p,i)=>(i?'L':'M')+x(i).toFixed(1)+' '+y(p.ready).toFixed(1)).join('')}"/>
    ${pts.map((p,i)=>`<circle class="pt" data-i="${i}" cx="${x(i)}" cy="${y(p.ready)}" r="4.5"/>`).join('')}
    <rect id="hit" x="${ml-10}" y="0" width="${W-ml-mr+20}" height="${H}" fill="transparent"/>
  </svg><div class="tip" id="tip"></div>`;
  const first=pts[0].ready,last=pts.at(-1).ready;
  $('trendSum').innerHTML=`${pct(first)}% → ${pct(last)}% ${signed(last-first)}`;
  const svg=el.querySelector('svg'), tip=$('tip'), xh=$('xh');
  const show=ev=>{const r=svg.getBoundingClientRect(), sx=(ev.clientX-r.left)*W/r.width;
    let i=Math.round((sx-ml)/((W-ml-mr)/Math.max(1,pts.length-1)));i=Math.max(0,Math.min(pts.length-1,i));
    const p=pts[i];svg.querySelectorAll('.pt').forEach(c=>c.classList.toggle('on',+c.dataset.i===i));
    xh.setAttribute('x1',x(i));xh.setAttribute('x2',x(i));xh.setAttribute('visibility','visible');
    tip.style.display='block';tip.style.left=(x(i)*r.width/W)+'px';tip.style.top=(y(p.ready)*r.height/H)+'px';
    const tm=t=>new Date(t).toLocaleTimeString(undefined,{hour:'numeric',minute:'2-digit'});
    tip.innerHTML=`${dfmt(p.t)}, ${tm(p.start)}–${tm(p.t)}<br><b>${pct(p.ready)}% ready</b> · ${p.ok}/${p.n} right`};
  const hide=()=>{tip.style.display='none';xh.setAttribute('visibility','hidden');svg.querySelectorAll('.pt.on').forEach(c=>c.classList.remove('on'))};
  $('hit').addEventListener('pointermove',show);$('hit').addEventListener('pointerdown',show);$('hit').addEventListener('pointerleave',hide);
}

// ---------------------------------------------------------------- other panels
function renderHeader(){
  const ready=readinessOf(CHSC), mo=morning(), t0=dayStart();
  const today=M.attempts.filter(a=>a.t>=t0&&QBY.has(a.qid)), tok=today.filter(a=>a.ok).length;
  const seen=Q.filter(q=>ST[q.id]).length, flags=Q.filter(q=>isFlag(ST[q.id])), fixed=flags.filter(q=>ST[q.id].streak>=2).length;
  $('tReady').textContent=M.attempts.length?pct(ready)+'%':'–';
  $('tReadyD').innerHTML=signed(ready-mo.ready)?signed(ready-mo.ready)+' today':'';
  $('tToday').textContent=today.length;$('tTodayD').textContent=today.length?`${tok} right`:'';
  $('tSeen').textContent=seen+'/'+TOTALQ;
  $('tFlag').textContent=flags.length-fixed;$('tFlagD').textContent=fixed?`${fixed} fixed`:'';
}
function renderFlags(){
  const flags=Q.filter(q=>isFlag(ST[q.id]));
  flags.sort((a,b)=>{const A=ST[a.id],B=ST[b.id];return (A.streak>=2)-(B.streak>=2)||B.bad-A.bad||a.ch-b.ch});
  const fixed=flags.filter(q=>ST[q.id].streak>=2).length;
  $('flagSum').textContent=flags.length?`${flags.length-fixed} still shaky · ${fixed} fixed`:'';
  $('flagList').innerHTML=flags.length?flags.map(q=>{const s=ST[q.id],t=q.q.replace(/\*\*/g,''),n=M.notes[q.id];
    return `<details class="flag-item ${s.streak>=2?'fixed':''}"><summary><span class="n">${s.bad}× miss</span><span class="q">${esc(t.length>140?t.slice(0,137)+'…':t)}</span><span class="c">Ch ${q.ch} · ${s.ok}/${s.n}</span></summary><div class="explain">${fmt(q.ans)}</div>${n?`<div class="note"><b>Your note:</b> ${esc(n)}</div>`:''}</details>`}).join('')
    :'<p class="muted">Nothing yet. Questions you miss twice show up here.</p>';
}
function renderTable(){
  const h=history(), mo=morning();
  $('chBody').innerHTML=CHS.map(c=>{const s=CHSC[c], d=s.score-mo.sc[c];
    return `<tr><td>${esc(chName(c))}<div class="bar"><i style="width:${Math.round(s.seen/QPERCH[c]*100)}%"></i></div></td>
      <td class="r">${s.seen?`<b>${pct(s.score)}%</b>`:'–'} ${signed(d)}</td><td class="r hide-sm">${spark(h,c)}</td>
      <td class="r">${s.seen}/${QPERCH[c]}</td><td class="r hide-sm">${s.flags||''}</td></tr>`}).join('');
}
function renderAll(){renderHeader();renderStatus();renderDrill();renderWeak();renderTrend();renderFlags();renderTable()}

// ---------------------------------------------------------------- paste import (Command Center "Copy bio data")
$('impBtn').addEventListener('click',()=>{
  const msg=$('impMsg');let data;
  try{data=JSON.parse($('impBox').value)}catch(e){msg.textContent='That doesn’t look like the copied data.';return}
  const days=data&&(data.days||{});const have=new Set(M.attempts.map(a=>a.qid+'|'+a.t));const lines=[];
  for(const k in days){const arr=Array.isArray(days[k])?days[k]:(days[k]&&days[k].attempts)||[];
    for(const a of arr){if(!a||!a.qid||!a.t||have.has(a.qid+'|'+a.t))continue;have.add(a.qid+'|'+a.t);lines.push({t:a.t,l:answerLine(a.t,a.qid,!!a.ok,'imported')})}}
  if(!lines.length){msg.textContent='Nothing new: you already have all of those answers.';return}
  lines.sort((a,b)=>a.t-b.t);addLines(lines.map(x=>x.l));rebuild();renderAll();
  msg.textContent=`Added ${lines.length} answer${lines.length===1?'':'s'}.`;$('impBox').value='';
});

// ---------------------------------------------------------------- countdown
function tick(){const ms=EXAM-new Date(), d=Math.floor(ms/864e5), h=Math.floor(ms%864e5/36e5);
  $('countdown').textContent=ms>0?`Final Monday, Dec 7 at 4:00 PM · ${d?d+' day'+(d>1?'s ':' '):''}${h} hour${h===1?'':'s'} to go`:'BSC 2011 cumulative final · Ch 20–57'}
tick();setInterval(tick,6e4);

// ---------------------------------------------------------------- boot
(async()=>{
  TEXT=localStorage.getItem(LS_TEXT)||'';
  try{PENDING=JSON.parse(localStorage.getItem(LS_PEND)||'[]');if(!Array.isArray(PENDING))PENDING=[]}catch(e){PENDING=[]}
  // 1) started with serve.py? Then progress.txt in the folder is the source of truth.
  if(location.protocol.startsWith('http')){
    try{const r=await fetch('api/ping',{cache:'no-store'});if(r.ok&&(await r.json()).ok){
      backend='server';const t=await (await fetch('progress.txt?'+Date.now(),{cache:'no-store'})).text();TEXT=mergeText(t,PENDING);saveLocal()}}catch(e){}
  }
  // 2) otherwise reconnect to a file this browser was given before
  if(backend!=='server'&&'showOpenFilePicker' in window){
    const h=await idbGet('handle');
    if(h){fileHandle=h;backend='file';
      try{if((await h.queryPermission({mode:'readwrite'}))==='granted')await loadFromHandle();else needReconnect=true}catch(e){needReconnect=true}}
  }
  rebuild();renderAll();flush();
  if(backend==='local'&&!M.attempts.length)toast('Connect or open progress.txt to bring in your history.');
})();
window.addEventListener('beforeunload',e=>{if(PENDING.length&&backend!=='local'){e.preventDefault();e.returnValue=''}});
})();
