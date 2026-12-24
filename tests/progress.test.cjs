'use strict';
const assert=require('node:assert/strict'), fs=require('node:fs'),path=require('node:path'), vm=require('node:vm');
const {webcrypto}=require('node:crypto');
const html=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');
const js=html.match(/<script>([\s\S]*?)<\/script>/)[1];
const defaults={}, options={}, checked={};
for(const m of html.matchAll(/<select id="([^"]+)">(.*?)<\/select>/gs)){
 const items=[...m[2].matchAll(/<option value="([^"]+)"([^>]*)>/g)]; options[m[1]]=items.map(x=>x[1]); defaults[m[1]]=(items.find(x=>x[2].includes('selected'))||items[0])[1];
}
for(const m of html.matchAll(/<input id="([^"]+)"[^>]*type="checkbox"([^>]*)>/g))checked[m[1]]=m[2].includes('checked');
defaults.bpm=html.match(/id="bpm"[^>]*value="([^"]+)"/)[1];
function boot(storage=new Map()){
 const elements={};const el=id=>elements[id]??=({value:defaults[id]??'',checked:checked[id]??false,options:(options[id]||[]).map(value=>({value})),classList:{add(){},remove(){},toggle(){}},style:{setProperty(){}},getBoundingClientRect(){return {height:150}},setAttribute(k,v){this[k]=v},addEventListener(){},showModal(){this.open=true},close(){this.open=false}});
 const c=vm.createContext({document:{getElementById:el,querySelectorAll:()=>[],addEventListener(){},documentElement:el('root')},window:{addEventListener(){}},localStorage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)},clearInterval(){},setInterval(){},clearTimeout(){},cancelAnimationFrame(){},crypto:webcrypto,console});
 vm.runInContext(js,c);
 return {c,el,storage,run:code=>vm.runInContext(code,c)};
}
const a=boot(),{run,el,storage}=a;
assert.equal(el('bpm').value,'80');assert.equal(el('bars').value,'2');assert.equal(el('focus').value,'rests');
assert.equal(el('googleLogin').disabled,true);assert.equal(el('progressLevel').textContent,'Lv. 1');
assert.equal(el('progressDaily').textContent,'미션 0/3');
for(let i=0;i<500;i++){run('make()'); assert.equal(run('beats.length'),8);assert.equal(run('focusMatches(beats)'),true);}
const recordPerfect='beginAssessment(false,0,60/80/BEAT,false); assessmentRun.taps.set(0,pattern.flatMap((n,i)=>n?[i*assessmentRun.dt]:[])); finalizeRounds(assessmentRun.duration,true); endAssessment();';
run(recordPerfect);
assert.equal(run('progressRecords.length'),1);
const xp=run('progressSummary.xp');assert.ok(xp>0);
run(recordPerfect);assert.equal(run('progressRecords.length'),2);assert.equal(run('progressSummary.xp'),xp);
run(recordPerfect);assert.equal(run('progressSummary.xp'),xp+15); // 95% daily mission once.
run(recordPerfect);assert.equal(run('progressSummary.xp'),xp+15);
run('beginAssessment(false,0,60/80/BEAT,false);finalizeRounds(assessmentRun.duration,true);endAssessment();');
assert.equal(run('progressRecords.length'),4);
run('beginAssessment(false,0,60/80/BEAT,false);assessmentRun.taps.set(0,[0]);finalizeRounds(assessmentRun.duration/2,true);endAssessment();');
assert.equal(run('progressRecords.length'),4); // partial completion
const restored=boot(storage);assert.equal(restored.run('progressRecords.length'),4);assert.equal(restored.run('progressSummary.xp'),xp+15);
assert.equal(run('mergeRounds(progressRecords,progressRecords).length'),4);
assert.equal(run('validRound({...progressRecords[0],score:1001})'),false);
assert.equal(run('validRound({...progressRecords[0],skills:[0]})'),false);
assert.equal(run('progressDay(Date.UTC(2026,11,23,14,59))'), '2026-12-23');
assert.equal(run('progressDay(Date.UTC(2026,11,23,15,0))'), '2026-12-24');
run("setMode('sight');beginAssessment(true,0,60/80/BEAT,false);assessmentRun.taps.set(0,pattern.flatMap((n,i)=>n?[i*assessmentRun.dt]:[]));finalizeRounds(assessmentRun.duration,true);endAssessment();");
assert.equal(run('progressRecords.filter(e=>e.sight).length'),1);
assert.equal(run('progressSummary.daily[2]'),1);
run("setMode('basic');make();");
for(let i=0;i<300;i++){run('make();'+recordPerfect);assert.ok(run('progressSummary.skills.every(s=>s.rate<=100)'));assert.ok(run('progressSummary.level>=1&&progressSummary.level<=50'));}
assert.equal(run('progressRecords.length'),305);
assert.ok(run('progressRecords.every(validRound)'));
assert.equal(run('deriveProgress(progressRecords).xp'),run('deriveProgress([...progressRecords].reverse()).xp'));
const allXp=run('progressSummary.xp');const count=run('progressRecords.length');
// Mock cloud adapter: same ID repeated is safe; distinct logged-in owners get distinct local stores.
run(`
 var mockServer=new Map(), mockListeners=[];
 cloudFS={collection:(_db,...p)=>p.join('/'),doc:(c,id)=>c+'/'+id,
  onSnapshot:(col,opts,cb)=>{mockListeners.push({col,cb});return ()=>{}},
  writeBatch:()=>{const entries=[];return {set:(k,v)=>entries.push([k,v]),commit:async()=>{for(const [k,v] of entries)mockServer.set(k,v);}}}};
 cloudAuth={db:{}};cloudReady=true;attachCloudSession('accountA');
`);
assert.equal(run('progressRecords.length'),0);
run("importGuestJournal();");
assert.equal(run('progressRecords.length'),count);assert.equal(run('progressSummary.xp'),allXp);
assert.equal(run('readJournal(GUEST_OWNER).length'),0);
run("mockListeners[0].cb({docs:[],metadata:{fromCache:false}});");
(async()=>{
 for(let i=0;i<20;i++)await new Promise(resolve=>setImmediate(resolve));
 assert.equal(run('mockServer.size'),count);
 run("mockListeners[0].cb({docs:[...mockServer].map(([k,v])=>({id:v.id,data:()=>v,metadata:{hasPendingWrites:false}})),metadata:{fromCache:false}});");
 assert.equal(run('progressRecords.length'),count);
 assert.equal(el('accountState').textContent,'Google 계정 · 클라우드 동기화 완료');
 run("attachCloudSession('accountB');");
 assert.equal(run('progressRecords.length'),0);
 run("mockListeners[0].cb({docs:[],metadata:{fromCache:false}});"); // stale callback
 assert.equal(run('progressRecords.length'),0);
 run("attachCloudSession('accountA');");assert.equal(run('progressRecords.length'),count);
 // Force a cloud failure with a new attempt; data must remain local and retryable.
 run("mockListeners[2].cb({docs:[...mockServer].map(([k,v])=>({id:v.id,data:()=>v,metadata:{hasPendingWrites:false}})),metadata:{fromCache:false}});");
 run("cloudFS.writeBatch=()=>({set(){},commit:async()=>{throw Error('offline');}});make();"+recordPerfect);
 for(let i=0;i<5;i++)await new Promise(resolve=>setImmediate(resolve));
 assert.equal(run('cloudSession.failed'),true);
 assert.equal(run('progressRecords.length'),count+1);
 assert.equal(run("readJournal('accountA').length"),count+1);
 run("cloudFS.writeBatch=()=>{const entries=[];return {set:(k,v)=>entries.push([k,v]),commit:async()=>{for(const [k,v] of entries)mockServer.set(k,v);}}};attachCloudSession('accountA');mockListeners[3].cb({docs:[...mockServer].map(([k,v])=>({id:v.id,data:()=>v,metadata:{hasPendingWrites:false}})),metadata:{fromCache:false}});");
 for(let i=0;i<5;i++)await new Promise(resolve=>setImmediate(resolve));
 assert.equal(run('mockServer.size'),count+1);
 assert.equal(run('cloudSession.failed'),false);
 run("disconnectCloudSession();activateOwner(GUEST_OWNER);");assert.equal(run('progressRecords.length'),0);
 console.log('PASS: 500 default score generations, 305 completed records; duplicate IDs, repeat XP caps, mission bonuses, empty/partial rounds, KST rollover, account isolation, restore, mock cloud sync and failure retry.');
})().catch(e=>{console.error(e);process.exitCode=1});
