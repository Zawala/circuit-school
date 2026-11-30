'use strict';
const KEY = 'circuit-school.v1';
const app = document.querySelector('#app');
const freshTrack = () => ({active:null, runs:{}, best:{}, missed:[]});
const fresh = () => ({track:'systems', mode:0, page:'home', systems:freshTrack(), ai:freshTrack()});
let state = fresh();
let storageOK = true;
function read() {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY));
    if (saved && TRACKS[saved.track] && saved.systems?.runs && saved.ai?.runs) state = saved;
  } catch { storageOK = false; }
}
function save() {
  try { localStorage.setItem(KEY,JSON.stringify(state)); storageOK = true; }
  catch { storageOK = false; }
}
const esc = value => String(value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const missions = track => Object.values(MISSIONS).filter(m=>m.track===track);
const topicName = m => TRACKS[m.track].topics.find(t=>t[0]===m.topic)[1];
function shuffled() {
  const order=[0,1,2];
  for(let i=2;i>0;i--){const j=Math.floor(Math.random()*(i+1));[order[i],order[j]]=[order[j],order[i]];}
  return order;
}
function newRun(m) {
  return {phase:'brief',index:0,answers:[],orders:m.questions.map(shuffled)};
}
function nextMission(track) {
  const s=state[track];
  return s.active || (missions(track).find(m=>s.best[m.id]===undefined) || missions(track)[0]).id;
}
function followingMission(m) {
  const list=missions(m.track).sort((a,b)=>a.mode-b.mode), i=list.indexOf(m);
  const rest=[...list.slice(i+1),...list.slice(0,i)];
  return (rest.find(x=>state[m.track].best[x.id]===undefined) || rest[0]).id;
}
function openMission(id,replay=false) {
  const m=MISSIONS[id], s=state[m.track];
  if(replay || !s.runs[id]) s.runs[id]=newRun(m);
  s.active=id; state.track=m.track; state.page='mission';
}
function answer(m,run,value) {
  if(run.phase!=='question'||![0,1,2].includes(value)) return;
  run.answers[run.index]=value;
  run.phase='feedback';
  const s=state[m.track], q=m.questions[run.index];
  s.missed=s.missed.filter(id=>id!==q.id);
  if(value!==0) s.missed.push(q.id);
  if(run.index===2){
    const score=run.answers.filter(x=>x===0).length;
    s.best[m.id]=Math.max(score,s.best[m.id]??0);
  }
}
function card(key) {
  const t=TRACKS[key], s=state[key], n=Object.keys(s.best).length;
  const total=missions(key).length;
  const inProgress=s.active && s.runs[s.active]?.phase!=='result';
  return '<article class="track '+key+'"><canvas width="180" height="156" data-art="'+key+'" aria-hidden="true"></canvas><span class="meta"><b></b>Track '+(key==='systems'?'01':'02')+'</span><h2>'+t.name+'</h2><p>'+t.description+'</p><div class="foot"><button class="action" data-launch="'+key+'"><i class="play" aria-hidden="true"></i>'+(inProgress?'Resume mission':n===total?'Replay track':'Start mission')+'</button><div class="meter">'+n+' / '+total+' missions<span class="rail"><i style="width:'+n/total*100+'%"></i></span></div></div></article>';
}
function tabs() {
  return '<div class="switch" aria-label="Learning track">'+Object.entries(TRACKS).map(([key,t])=>'<button data-track="'+key+'" aria-pressed="'+(state.track===key)+'" class="'+(state.track===key?'on':'')+'">'+t.name+'</button>').join('')+'</div>';
}
function missionRow(m,num) {
  const s=state[m.track], best=s.best[m.id];
  const status=best!==undefined?'Best '+best+'/3':s.runs[m.id]?'In progress':'';
  return '<button class="row" data-open="'+m.id+'"><span class="tile '+(m.track==='ai'?'ai-tile':'')+'">'+String(num+1).padStart(2,'0')+'</span><span class="name"><strong>'+esc(m.title)+'</strong><small>'+esc(topicName(m))+'</small></span><span class="score">'+status+'</span><span class="chev" aria-hidden="true">›</span></button>';
}
function home() {
  const visible=missions(state.track).filter(m=>m.mode===state.mode);
  const cases=visible.filter(m=>m.readings);
  const core=visible.filter(m=>!m.readings);
  return '<h1>Mission control</h1><p class="intro">Pick a track, make engineering decisions, and learn from the outcome.</p><div class="cards">'+card('systems')+card('ai')+'</div><section class="library"><div class="heading"><h2>Mission library</h2><span class="count">'+Object.keys(MISSIONS).length+' missions</span></div><div class="tools">'+tabs()+'<label class="filter">Level <select id="mode">'+MODES.map((name,i)=>'<option value="'+i+'" '+(state.mode===i?'selected':'')+'>'+name+'</option>').join('')+'</select></label></div><h3 class="subhead">NVIDIA case study</h3><div class="list">'+cases.map(missionRow).join('')+'</div><h3 class="subhead">Core missions</h3><div class="list">'+core.map(missionRow).join('')+'</div></section>';
}
function progress() {
  const key=state.track, s=state[key], n=Object.keys(s.best).length;
  const missed=missions(key).flatMap(m=>m.questions.filter(q=>s.missed.includes(q.id)).map(q=>({m,q})));
  return '<h1>My progress</h1><p class="intro">Your mission scores and decisions to revisit, saved by track.</p>'+tabs()+'<div class="panel"><h2>'+TRACKS[key].name+'</h2><div class="resultline"><span class="bigscore">'+n+'/'+missions(key).length+'</span> missions completed</div></div><h2 class="subhead">Review missed questions</h2>'+(missed.length?'<div class="list">'+missed.map(({m,q})=>'<button class="row" data-review="'+q.id+'"><span class="name"><strong>'+esc(q.prompt)+'</strong><small>'+esc(m.title)+'</small></span><span class="chev">›</span></button>').join('')+'</div>':'<p class="panel">Your review list is clear. Any question you miss will appear here.</p>')+'<h2 class="subhead">Mission scores</h2>'+MODES.map((name,i)=>'<details class="panel" '+(i===state.mode?'open':'')+'><summary>'+name+'</summary>'+missions(key).filter(m=>m.mode===i).map(missionRow).join('')+'</details>').join('');
}
function choiceList(q,order,selected,isFeedback) {
  return order.map((v,i)=>{
    const mark=isFeedback?(v===0?'right':v===selected?'wrong':''):'';
    return '<button class="choice '+mark+'" data-answer="'+v+'" '+(isFeedback?'disabled':'')+'><b>'+'ABC'[i]+'</b>'+esc(q.options[v].label)+(isFeedback&&v===selected?' (your choice)':'')+'</button>';
  }).join('');
}
function feedback(question, selected) {
  const correct = question.options[0];
  const picked = question.options[selected];
  const alternatives = question.options.filter(option => option !== picked && option !== correct);
  const comparison = alternatives.map(option =>
    '<dt>' + esc(option.label) + '</dt><dd>' + esc(option.feedback) + '</dd>'
  ).join('');

  return '<section class="feedback" tabindex="-1" aria-labelledby="feedback-title">' +
    '<h3 id="feedback-title">' + (selected === 0 ? 'Correct decision' : 'Revisit this decision') + '</h3>' +
    '<p>' + esc(picked.feedback) + '</p>' +
    (selected === 0 ? '' : '<h4>Why the recommended choice works</h4>' +
      '<p><strong>' + esc(correct.label) + '</strong></p><p>' + esc(correct.feedback) + '</p>') +
    '<div class="everyday"><h4>Everyday example</h4><p>' + esc(question.example) + '</p></div>' +
    '<details><summary>' + (selected === 0 ? 'Why the other choices fall short' : 'Compare the remaining choice') +
    '</summary><dl>' + comparison + '</dl></details></section>';
}
function briefing(m) {
  const body='<p>'+esc(m.brief)+'</p>';
  const sources = m.readings || topicReadings[m.topic];
  if (!sources?.length) return body;
  const links = sources.map(([label,url]) =>
    '<li><a href="' + esc(url) + '" target="_blank" rel="noopener noreferrer">' + esc(label) + '</a></li>'
  ).join('');
  const heading = m.readings ? 'NVIDIA sources and exercise assumptions' : 'Further reading';
  const assumptions = m.readings ? '<p>The workload, timings and budgets in the exercise are hypothetical. Read the platform details in the linked sources.</p>' : '';
  return body + '<details class="sources"><summary>' + heading + '</summary>' + assumptions + '<ul>' + links + '</ul></details>';
}
function lesson() {
  const key=state.track,s=state[key],m=MISSIONS[s.active],run=s.runs[s.active];
  if(!m||!run){state.page='home';return home();}
  const q=m.questions[run.index];
  const start='<div class="study"><div class="detailtop"><button class="quiet" data-view="home">Mission library</button><button class="quiet" data-launch="'+(key==='systems'?'ai':'systems')+'">Switch to '+TRACKS[key==='systems'?'ai':'systems'].name+'</button></div><p class="tag">'+TRACKS[key].name+' · '+MODES[m.mode]+'</p><h1>'+esc(m.title)+'</h1><p class="topicline">'+esc(topicName(m))+'</p>';
  if(run.phase==='brief')return start+'<section class="panel"><h2>Mission briefing</h2>'+briefing(m)+'<div class="buttons"><button class="primary" data-next>Make your first decision</button><span class="kicker">3 decisions</span></div></section></div>';
  if(run.phase==='result'){
    const score=run.answers.filter(v=>v===0).length;
    return start+'<section class="panel"><h2>Mission complete</h2><div class="resultline"><strong class="bigscore">'+score+'/3</strong> correct decisions</div><p>Personal best: '+s.best[m.id]+'/3</p><div class="buttons"><button class="primary" data-following="'+followingMission(m)+'">Next mission</button><button class="quiet" data-replay="'+m.id+'">Replay mission</button><button class="quiet" data-view="progress">My progress</button></div></section></div>';
  }
  const done=run.phase==='feedback';
  return start+'<details class="panel"><summary>Mission briefing</summary>'+briefing(m)+'</details><section class="panel"><div class="steps" aria-hidden="true">'+[0,1,2].map(i=>'<i class="'+(i<=run.index?'filled':'')+'"></i>').join('')+'</div><p class="kicker">DECISION '+(run.index+1)+' OF 3</p><h2>'+esc(q.prompt)+'</h2>'+choiceList(q,run.orders[run.index],run.answers[run.index],done)+(done?feedback(q,run.answers[run.index])+'<div class="buttons"><button class="primary" data-next>'+(run.index===2?'See results':'Next decision')+'</button></div>':'')+'</section></div>';
}
function review() {
  const r=state.review,m=MISSIONS[r.mission],q=m.questions[r.index];
  return '<div class="study"><div class="detailtop"><button class="quiet" data-view="progress">Back to progress</button><span class="tag">'+TRACKS[m.track].name+'</span></div><h1>Question review</h1><section class="panel"><h2>'+esc(m.title)+'</h2>'+briefing(m)+'</section><section class="panel"><h2>'+esc(q.prompt)+'</h2>'+choiceList(q,r.order,r.selected,r.selected!==null)+(r.selected!==null?feedback(q,r.selected)+'<div class="buttons"><button class="primary" data-view="progress">Return to progress</button></div>':'')+'</section></div>';
}
function render(focus=false) {
  const status=document.querySelector('#save');
  status.textContent=storageOK?'Browser save':'Session only · storage unavailable';
  status.classList.toggle('warn',!storageOK);
  app.innerHTML=state.page==='progress'?progress():state.page==='mission'?lesson():state.page==='review'&&state.review?review():home();
  document.querySelectorAll('nav button').forEach(b=>{
    const active=b.dataset.view===(['progress','review'].includes(state.page)?'progress':'home');
    b.classList.toggle('active',active);
    if(active)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current');
  });
  app.querySelectorAll('canvas').forEach(c=>drawSprite(c,c.dataset.art));
  if(focus){const target=app.querySelector('.feedback') || app.querySelector('h1');target.tabIndex=-1;target.focus();}
}
document.addEventListener('click',event=>{
  const btn=event.target.closest('button');if(!btn || btn.disabled)return;
  const d=btn.dataset;
  let focus=true;
  if(d.view) state.page=d.view;
  else if(d.track){state.track=d.track;focus=false;}
  else if(d.launch){
    const s=state[d.launch], active=s.active;
    if(active && s.runs[active]?.phase==='result')s.active=null;
    const id=nextMission(d.launch);
    openMission(id,s.runs[id]?.phase==='result');
  } else if(d.following){
    const m=MISSIONS[d.following];
    openMission(m.id,state[m.track].runs[m.id]?.phase==='result');
  } else if(d.open||d.replay)openMission(d.open||d.replay,Boolean(d.replay));
  else if(d.review){
    const m=missions(state.track).find(m=>m.questions.some(q=>q.id===d.review));
    state.review={mission:m.id,index:m.questions.findIndex(q=>q.id===d.review),order:shuffled(),selected:null};state.page='review';
  } else if(state.page==='review' && d.answer!==undefined){
    const r=state.review;if(r.selected!==null)return;
    r.selected=Number(d.answer);
    if(r.selected===0){const s=state[state.track];s.missed=s.missed.filter(id=>id!==MISSIONS[r.mission].questions[r.index].id);}
  } else if(state.page==='mission'){
    const s=state[state.track],m=MISSIONS[s.active],run=s.runs[m.id];
    if(d.answer!==undefined)answer(m,run,Number(d.answer));
    else if('next' in d){
      if(run.phase==='brief')run.phase='question';
      else if(run.phase==='feedback' && run.index===2)run.phase='result';
      else if(run.phase==='feedback'){run.index++;run.phase='question';}
    }
  }else return;
  save();render(focus);
  if(d.track)app.querySelector('[data-track="'+d.track+'"]').focus({preventScroll:true});
});
document.addEventListener('change',event=>{
  if(event.target.id==='mode'){state.mode=Number(event.target.value);save();render();document.querySelector('#mode').focus({preventScroll:true});}
});
window.addEventListener('storage',event=>{if(event.key===KEY){read();render();}});
read();save();render();
