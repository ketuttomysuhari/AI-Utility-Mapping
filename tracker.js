(()=>{'use strict';
const el=id=>document.getElementById(id),cfg=window.AGMU_CONFIG||{},endpoint=String(cfg.endpoint||'').trim(),valid=/^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(endpoint);const COURSE='AGMU1153',LEGACY='AGMU1153-V4';let wireCourse=COURSE;let token='',student=null,state={scores:Array(8).fill(null),visited:Array(8).fill(false),completed:0,lastModule:0},busy=false,queue=Promise.resolve(),visitedLast=0,epoch=0;const keys=[[1,2,0,1],[2,0,1,2],[1,2,0,1],[2,1,0,2],[1,0,2,1],[2,1,0,2],[1,2,0,1],[2,0,1,2]];
// Guest work is not reported. Separate browser-local progress from the private server record.
function status(msg){el('trackerStatus').textContent=msg;}
function saveSession(){try{if(token)sessionStorage.setItem('agmu-v4-session',token);else sessionStorage.removeItem('agmu-v4-session')}catch{}}
function render(){el('loginForm').hidden=!!student;el('accountPanel').hidden=!student;el('who').textContent=student?student.name+' · '+student.id+' · '+student.cohort:'';el('bar').style.width=state.completed/8*100+'%';el('progressText').textContent=state.completed+' of 8 passed modules'+(student?' · synced':' · practice only');el('syncLabel').textContent=student?'Signed in':'Guest mode';el('resumeLink').href='#m'+(state.lastModule||1);el('studentProgress').replaceChildren(...state.scores.map((s,i)=>{const row=document.createElement('tr');[String(i+1),state.visited[i]?'Opened':'Not opened',s===null?'—':s+' / 4',s!==null&&s>=3?'Passed':'Not passed'].forEach(v=>{const td=document.createElement('td');td.textContent=v;row.append(td)});return row}));document.querySelectorAll('[data-quiz-status]').forEach(q=>{let m=+q.dataset.quizStatus,s=state.scores[m-1];q.textContent=s===null?'Not attempted':`Best score: ${s}/4 · ${s>=3?'Passed':'Try again'}`});}
// Always use the permanent ID; an old config.js cannot cause a version mismatch.
// Retry only when the backend explicitly rejected the ID BEFORE processing the action.
// Never retry a failed network request automatically (a quiz may already have been saved).
async function transport(method,body){
 if(!valid)throw Error('Sheet connection not configured: set the deployed /exec URL in config.js.');
 const ctl=new AbortController(),timer=setTimeout(()=>ctl.abort(),20000);
 try{
  const opts={method,redirect:'follow',credentials:'omit',signal:ctl.signal,cache:'no-store'};
  if(method==='POST'){opts.headers={'Content-Type':'text/plain;charset=UTF-8'};opts.body=JSON.stringify(body)}
  const res=await fetch(endpoint,opts);
  if(!res.ok)throw Error('HTTP '+res.status+' — check Web App deployment access.');
  let data;try{data=await res.json()}catch{throw Error('Endpoint did not return JSON. Check /exec URL, deployment access and authorization.')}
  if(!data||typeof data!=='object')throw Error('Unexpected server response.');
  return data;
 }catch(e){if(e.name==='AbortError')throw Error('Connection timed out. Check deployment and internet connection.');if(e instanceof TypeError)throw Error('Cannot reach Apps Script (network/CORS). Check /exec and deployment access.');throw e}finally{clearTimeout(timer)}
}
function isCourseMismatch(data){return data.ok===false&&(data.error==='Wrong course version'||data.error==='Course ID mismatch')}
async function request(action,payload={}){
 let data=await transport('POST',{...payload,course:wireCourse,action,token});
 if(isCourseMismatch(data)){
  const alternative=wireCourse===COURSE?LEGACY:COURSE;
  const retry=await transport('POST',{...payload,course:alternative,action,token});
  if(!isCourseMismatch(retry))wireCourse=alternative;
  data=retry;
 }
 if(!data.ok){
  if(data.auth){token='';student=null;epoch++;saveSession();guestReset();render()}
  if(isCourseMismatch(data))throw Error('Course ID mismatch: server rejected AGMU1153 and AGMU1153-V4. Deploy the updated Code.gs at the configured /exec URL.');
  throw Error(data.error||'Request failed');
 }
 return data;
}
// Public diagnostic: no credentials, student data or quiz answers are sent.
const check=el('checkConnection');
if(check)check.addEventListener('click',async()=>{
 check.disabled=true;status('Checking Apps Script connection…');
 try{
  const d=await transport('GET');
  if(!d.ok)throw Error(d.error||'Health check failed');
  const id=String(d.course||'');
  if(id!==COURSE&&id!==LEGACY)throw Error('Unexpected server course: '+(id||'(missing)')+'. Check your deployment URL.');
  wireCourse=id;
  status('Connection OK · Server course: '+id+(id===LEGACY?' · Legacy deployment supported. Update Code.gs when convenient.':' · Permanent course ID active.')+(d.release?' · Release: '+d.release:'')+' · Login is still required to verify database access.');
 }catch(e){status('Connection check failed: '+e.message)}finally{check.disabled=false}
});
function accept(d){student=d.student;state=d.state;render();}
function operation(fn){const current=epoch;const p=queue.catch(()=>{}).then(async()=>{if(current!==epoch)return;return fn(current)});queue=p;return p;}
function guestReset(){state={scores:Array(8).fill(null),visited:Array(8).fill(false),completed:0,lastModule:0};}
function reportVisit(m){if(!student||m===visitedLast)return;visitedLast=m;operation(async current=>{if(!student)return;try{const d=await request('visit',{module:m});if(epoch===current)accept(d)}catch(e){visitedLast=0;status('Visit not saved: '+e.message)}})}
el('loginForm').addEventListener('submit',async e=>{e.preventDefault();if(busy)return;busy=true;el('loginBtn').disabled=true;status('Signing in…');try{const d=await request('login',{id:el('studentId').value,code:el('accessCode').value.trim()});epoch++;token=d.token;saveSession();accept(d);visitedLast=0;status('Signed in. Your course activity and quiz results will be saved to the private class tracker.');}catch(err){status('Sign-in failed: '+err.message)}finally{el('accessCode').value='';busy=false;el('loginBtn').disabled=false;}});
el('logoutBtn').onclick=async()=>{el('logoutBtn').disabled=true;try{await operation(async()=>{if(token)await request('logout')});status('Signed out.')}catch(e){status('Local sign-out completed; remote session may remain active until expiry.')}finally{epoch++;token='';student=null;visitedLast=0;saveSession();guestReset();render();el('logoutBtn').disabled=false;}};
el('syncBtn').onclick=()=>operation(async current=>{if(!student)return;try{const d=await request('state');if(epoch===current)accept(d);status('Progress refreshed from Google Sheets.')}catch(e){status('Refresh failed: '+e.message)}});
document.querySelectorAll('form[data-module-quiz]').forEach(form=>form.addEventListener('submit',e=>{e.preventDefault();const m=+form.dataset.moduleQuiz,answers=Array.from({length:4},(_,i)=>{const v=new FormData(form).get('q'+i);return v===null?-1:Number(v)}),feedback=form.querySelector('.quiz-feedback'),btn=form.querySelector('button');if(answers.some(x=>x<0)){feedback.textContent='Answer every question.';return;}if(!student){let score=answers.reduce((n,x,i)=>n+(x===keys[m-1][i]?1:0),0);state.scores[m-1]=Math.max(state.scores[m-1]??0,score);state.visited[m-1]=true;state.lastModule=m;state.completed=state.scores.filter(x=>x!==null&&x>=3).length;render();feedback.textContent=`Practice score ${score}/4. Not sent to the lecturer. Sign in and submit again to record it.`;return;}btn.disabled=true;feedback.textContent='Submitting…';operation(async current=>{if(!student){feedback.textContent='Sign in again.';return;}try{let d=await request('quiz',{module:m,answers});if(current===epoch){accept(d);feedback.textContent=`Saved to class tracker: ${d.score}/4. ${d.score>=3?'Module passed.':'Review and retry.'}`;status('Quiz result synced.')}}catch(err){feedback.textContent='NOT saved: '+err.message+' — retry after reconnecting.'} }).finally(()=>btn.disabled=false);}));
// Report deliberate module opens and visible section changes; do not infer reading duration.
document.querySelectorAll('a[href^="#m"]').forEach(a=>{if(/^#m[1-8]$/.test(a.hash))a.addEventListener('click',()=>reportVisit(+a.hash.slice(2)))});let timeout;function scrollVisit(){clearTimeout(timeout);if(!student||document.hidden)return;timeout=setTimeout(()=>{const center=innerHeight*.35;let sec=[...document.querySelectorAll('section[id^="m"]')].find(s=>/^m[1-8]$/.test(s.id)&&s.getBoundingClientRect().top<=center&&s.getBoundingClientRect().bottom>center);if(sec)reportVisit(+sec.id.slice(1))},1500)}window.addEventListener('scroll',scrollVisit,{passive:true});
render();if(!valid)status('Demo / guest mode: lecturer must configure the Apps Script URL in config.js. No data is sent.');else{status('Sign in to record progress.');try{token=sessionStorage.getItem('agmu-v4-session')||''}catch{}if(token)request('state').then(d=>{accept(d);status('Session restored.');scrollVisit()}).catch(e=>{token='';saveSession();status('Please sign in again. '+e.message)})}
})();
