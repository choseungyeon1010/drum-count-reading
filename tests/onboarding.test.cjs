'use strict';
const assert=require('node:assert/strict'), fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {webcrypto}=require('node:crypto');
const html=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');
const js=html.match(/<script>([\s\S]*?)<\/script>/)[1];
const defaults={},options={},checks={};
for(const [,id,body] of html.matchAll(/<select id="([^"]+)">(.*?)<\/select>/gs)){
 const opts=[...body.matchAll(/<option value="([^"]+)"([^>]*)>/g)];
 options[id]=opts.map(x=>x[1]);defaults[id]=(opts.find(x=>x[2].includes('selected'))||opts[0])[1];
}
for(const [,id,attr] of html.matchAll(/<input id="([^"]+)"[^>]*type="checkbox"([^>]*)>/g))checks[id]=attr.includes('checked');
defaults.bpm=html.match(/id="bpm"[^>]*value="([^"]+)"/)[1];
function boot(storage=new Map()){
 const elements={};const classLists={};let doc;
 const el=id=>elements[id]??=({
  value:defaults[id]??'',checked:checks[id]??false,options:(options[id]||[]).map(value=>({value})),
  classList:{add(x){(classLists[id]??=new Set()).add(x)},remove(x){classLists[id]?.delete(x)},toggle(x,on){on?this.add(x):this.remove(x)}},
  style:{setProperty(){}},getBoundingClientRect(){return {height:100,top:0,bottom:100}},
  setAttribute(k,v){this[k]=v},addEventListener(){},showModal(){this.open=true},close(){this.open=false},
  focus(){doc.activeElement=this},scrollIntoView(){},querySelectorAll(){return []}
 });
 doc={getElementById:el,querySelectorAll:()=>[],querySelector:()=>el('score'),addEventListener(){},documentElement:el('root')};
 let audioResume=null;
 const param=()=>({setValueAtTime(){},exponentialRampToValueAtTime(){},linearRampToValueAtTime(){}});
 class AudioContext {
  constructor(){this.currentTime=0;this.destination={};}
  resume(){const gate=audioResume;audioResume=null;return gate?new Promise((resolve,reject)=>{gate.resolve=resolve;gate.reject=reject}):Promise.resolve()}
  createOscillator(){return {frequency:param(),connect(){},disconnect(){},start(){},stop(){}}}
  createGain(){return {gain:param(),connect(){},disconnect(){}}}
  createBuffer(_channels,n,hz){return {duration:n/hz,getChannelData:()=>new Float32Array(n)}}
  createBufferSource(){return {playbackRate:{},connect(){},disconnect(){},start(){},stop(){}}}
 }
 const c=vm.createContext({document:doc,window:{addEventListener(){},AudioContext,scrollBy(){}},localStorage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)},clearInterval(){},setInterval(){return 1},clearTimeout(){},setTimeout(){return 1},requestAnimationFrame(){return 1},cancelAnimationFrame(){},crypto:webcrypto,performance:{now:()=>0},atob,console});
 vm.runInContext(js,c);
 return {el,c,storage,doc,classLists,run:x=>vm.runInContext(x,c),delayAudio(){const gate={};audioResume=gate;return (fail=false)=>fail?gate.reject(Error('mock resume failure')):gate.resolve()}};
}
(async()=>{
 const a=boot(),{el,run,storage,doc,classLists}=a;
 // Keep prior user-specified initial values.
 assert.equal(el('division').value,'4,2,1');assert.equal(el('level').value,'mix');assert.equal(el('bars').value,'2');
 assert.equal(el('clicks').value,'4');assert.equal(el('bpm').value,'80');assert.equal(el('restRate').value,'15');assert.equal(el('focus').value,'rests');
 assert.equal(el('tapEnabled').checked,true);
 assert.equal(el('settingsSummary').textContent,'4분 + 8분 + 16분 · 2마디');
 assert.equal(el('bpmDown').disabled,false);assert.equal(el('bpmUp').disabled,false);
 el('bpmDown').onclick();assert.equal(el('bpm').value,'75');
 el('bpmUp').onclick();assert.equal(el('bpm').value,'80');
 for(let i=0;i<20;i++)el('bpmDown').onclick();assert.equal(el('bpm').value,'35');assert.equal(el('bpmDown').disabled,true);
 for(let i=0;i<30;i++)el('bpmUp').onclick();assert.equal(el('bpm').value,'140');assert.equal(el('bpmUp').disabled,true);
 el('bpm').value='80';el('bpm').oninput();assert.equal(el('bpmDown').disabled,false);assert.equal(el('bpmUp').disabled,false);

 // No mandatory login or modal. Help is optional and routes to starter preset.
 el('helpButton').onclick();assert.equal(el('usageDialog').open,true);el('closeHelp').onclick();assert.equal(el('usageDialog').open,false);
 el('helpButton').onclick();el('helpEasyStart').onclick();
 assert.equal(el('usageDialog').open,false);assert.equal(el('division').value,'4');assert.equal(el('bars').value,'1');assert.equal(el('bpm').value,'60');
 assert.equal(el('restRate').value,'0');assert.equal(el('focus').value,'all');assert.equal(run('pattern.filter(Boolean).length'),4);
 assert.equal(run('beats.every(b=>b.length===1&&b[0].hit)'),true);assert.equal(run('currentComplexity.stars'),1);
 assert.equal(run('progressRecords.length'),0);assert.match(el('status').textContent,/쉬운 악보 준비/);
 const again=boot(storage);assert.equal(again.el('bpm').value,'60');assert.equal(again.el('division').value,'4');
 // Start locks generation and settings even during audio initialization; stop cancels delayed start.
 const release=a.delayAudio(),pending=el('practice').onclick();
 assert.equal(run('activePlayback'),'practice');assert.equal(el('bpmDown').disabled,true);assert.equal(el('bpmUp').disabled,true);el('bpmUp').onclick();assert.equal(el('bpm').value,'60'); assert.equal(el('practice').disabled,false); assert.equal(el('listen').disabled,true);
 assert.equal(el('practiceLabel').textContent,'연습 정지');assert.equal(el('practiceSymbol').textContent,'■');assert.match(el('listenHint').textContent,/사용 불가/);
 const token=run('generation');el('listen').onclick();assert.equal(run('generation'),token);assert.equal(run('activePlayback'),'practice');
 for(const id of ['new','easyStart','helpButton','modeBasic','modeReading','modeSight','division','level','bars','bpm','clicks','restRate','focus','loop','counts','cursor','tapEnabled','openProgress'])assert.equal(el(id).disabled,true,id);
 el('practice').onclick();release();await pending;
 assert.equal(run('running'),false);assert.equal(el('new').disabled,false);assert.equal(el('tapPad').hidden,true);
 assert.equal(run('activePlayback'),null);assert.equal(el('practice').disabled,false);assert.equal(el('listen').disabled,false);assert.equal(el('practiceSymbol').textContent,'▶');
 // Old audio initialization must not restart or stop the next playback session.
 const releaseOld=a.delayAudio(),oldPending=el('practice').onclick();
 el('practice').onclick();await el('listen').onclick();assert.equal(run('activePlayback'),'listen');
 releaseOld();await oldPending;assert.equal(run('activePlayback'),'listen');assert.equal(run('answerMode'),true);
 el('listen').onclick();assert.equal(run('running'),false);
 // An audio startup failure must unlock both controls rather than leaving a stuck disabled button.
 const fail=a.delayAudio(),failed=el('listen').onclick();fail(true);await failed;
 assert.equal(run('activePlayback'),null);assert.equal(el('practice').disabled,false);assert.equal(el('listen').disabled,false);assert.match(el('status').textContent,/오디오를 시작할 수 없습니다/);
 run('make()');
 // Real control state with mocked clock: pad shown, focused and scorer configuration fixed.
 await run('start(false)');assert.equal(run('running'),true);assert.equal(el('tapPad').hidden,false);assert.equal(doc.activeElement,el('tapPad'));
 assert.equal(classLists.practice.has('is-active'),true);assert.equal(el('new').disabled,true);assert.equal(el('listen').disabled,true);assert.equal(el('practice').disabled,false);
 el('listen').onclick();await run('start(true)');assert.equal(run('activePlayback'),'practice');assert.equal(run('answerMode'),false);
 run('startEasy();setMode("sight")');assert.equal(run('trainingMode'),'basic');
 run('assessmentRun.taps.set(0,pattern.flatMap((x,i)=>x?[assessmentRun.start+i*assessmentRun.dt]:[]));finalizeRounds(assessmentRun.start+assessmentRun.duration,true);');
 assert.equal(el('assessment').hidden,false);assert.equal(el('assessScore').textContent,'100.0%');assert.equal(el('assessMeter').value,100);assert.match(el('assessGuide').textContent,/새 악보/);
 assert.equal(run('progressRecords.length'),1);el('practice').onclick();
 assert.equal(el('tapPad').hidden,true);assert.equal(el('new').disabled,false);assert.equal(doc.activeElement,el('practice'));
 // No phantom XP from hearing or zero-tap/partial rounds. Sight label reports consumed exercise.
 run('setMode("sight")');assert.equal(el('counts').checked,false);assert.equal(el('loop').checked,false);
 await el('listen').onclick();assert.equal(run('assessmentRun'),null);assert.equal(classLists.listen.has('is-active'),true);
 assert.equal(el('practice').disabled,true);assert.equal(el('listen').disabled,false);assert.equal(el('listenLabel').textContent,'듣기 정지');assert.equal(el('listenSymbol').textContent,'■');assert.match(el('practiceHint').textContent,/사용 불가/);
 el('practice').onclick();await run('start(false)');assert.equal(run('activePlayback'),'listen');assert.equal(run('answerMode'),true);
 el('listen').onclick();assert.equal(run('activePlayback'),null);assert.equal(el('practice').disabled,false);assert.equal(el('listen').disabled,false);
 assert.match(el('modeDesc').textContent,/이미 재생한 악보/);assert.equal(run('progressRecords.length'),1);
 run('make()'); // identical quarter-only pattern is a known edge case, so request mixed score.
 run('$("division").value="4,2";make()');assert.equal(run('scoreFresh'),true);
 await run('start(false)');assert.equal(run('assessmentRun.firstSight'),true);run('stop()');
 assert.equal(run('progressRecords.length'),1);
 // Tap-off changes label and doesn't open pad, as claimed.
 run('setMode("basic")');el('tapEnabled').checked=false;el('tapEnabled').onchange();assert.equal(el('practiceHint').textContent,'클릭만 재생');
 await run('start(false)');assert.equal(run('assessmentRun'),null);assert.equal(el('tapPad').hidden,true);run('stop()');
 // Natural completion restores both buttons exactly like manual stop.
 el('loop').checked=false;await el('listen').onclick();run('events=[{t:-1,k:null}];animate()');
 assert.equal(run('activePlayback'),null);assert.equal(el('practice').disabled,false);assert.equal(el('listen').disabled,false);
 // Conditional rest percentage stays locked for non-mix difficulty after stop.
 el('level').value='single';el('level').onchange();assert.equal(el('restRate').disabled,true);
 await run('start(false)');run('stop()');assert.equal(el('restRate').disabled,true);
 // Exercise all 13 combinations × 4 rule levels × 3 bar choices × 3 rest ratios.
 const matrix=boot();let combinations=0;
 for(const d of options.division)for(const l of options.level)for(const b of options.bars)for(const rest of ['0','15','50']){
  for(const [id,value] of Object.entries({division:d,level:l,bars:b,restRate:rest,focus:'all'}))matrix.el(id).value=value;
  matrix.run('make()');
  assert.equal(matrix.el('tripletCount').hidden,!d.split(',').includes('3'));assert.equal(matrix.el('sextupletCount').hidden,!d.split(',').includes('6'));
  const valid=matrix.run(`beats.length===Number($('bars').value)*4&&pattern.length===beats.length*BEAT&&pattern.includes(1)&&
   beats.every((bar,i)=>bar.reduce((n,t)=>n+t.d,0)===BEAT&&bar.every((t,j)=>t.offset===bar.slice(0,j).reduce((n,x)=>n+x.d,0)&&Boolean(pattern[i*BEAT+t.offset])===t.hit))&&
   currentComplexity.stars>=1&&currentComplexity.stars<=5&&selected().every(d=>beats.flat().some(t=>t.d===d&&t.hit))`);
  assert.equal(valid,true,[d,l,b,rest].join('/'));
  if(l==='mix'&&rest==='0')assert.equal(matrix.run('beats.flat().every(t=>t.hit)'),true);
  if(d==='4,2,1,3,6')assert.notEqual(matrix.el('bars').value,'1');
  combinations++;
 }
 assert.equal(combinations,468);
 console.log('PASS: 468 notation/level/bar/rest combinations; beat sums, onset mapping, every selected duration, rest-zero mode, complexity bounds.');
 console.log('PASS: preserved defaults, optional help + starter preset, saved settings, BPM bounds and playback lock, settings summary, accuracy meter, startup cancellation, mutually exclusive playback and natural completion, controls locked while active, scoring + XP, sight state, no listening XP, tap-off and conditional settings.');
})().catch(e=>{console.error(e);process.exitCode=1});
