<script setup>
import { computed, nextTick, onMounted, ref } from 'vue'
import Decision from './Decision.vue'
import { completedCount, nextMission, readLegacySave, resumable, savedByMission, statusText } from './logic.js'

const catalog = ref(null)
const user = ref(null)
const progress = ref([])
const page = ref('home')
const track = ref('systems')
const level = ref(0)
const run = ref(null)
const busy = ref(false)
const error = ref('')
const saveState = ref('idle')
const stats = ref(null)
const legacy = ref(null)
const legacyHidden = ref(false)
const tracks = ['systems', 'ai']
const visible = computed(() => (catalog.value?.missions || []).filter(m => m.track === track.value && m.mode === level.value))
const saved = computed(() => savedByMission(progress.value))
const otherTrack = computed(() => (mission.value?.track === 'ai' ? 'systems' : 'ai'))
const mission = computed(() => run.value?.mission)
const vSprite = { mounted(canvas, binding) { window.drawSprite(canvas, binding.value) } }

async function request(path, body) {
  const options = body === undefined ? {} : {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body)
  }
  const res = await fetch(path, options)
  if (res.status === 401) { user.value = null; progress.value = []; run.value = null; page.value = 'home' }
  if (!res.ok) throw new Error((await res.text()).trim() || 'Request failed')
  return res.status === 204 ? null : res.json()
}
// Moves keyboard focus to the new content, like the original game did after each step.
async function focusMain() {
  await nextTick()
  const target = document.querySelector('main .feedback') || document.querySelector('main h1')
  if (target) { target.tabIndex = -1; target.focus() }
}
async function perform(work, focus = false) {
  if (busy.value) return
  error.value = ''
  busy.value = true
  saveState.value = 'saving'
  try { await work(); saveState.value = 'saved'; if (focus) await focusMain() }
  catch (e) { error.value = e.message; saveState.value = 'error' }
  finally { busy.value = false }
}
const refresh = async () => { progress.value = await request('/api/progress') }
function goHome() { page.value = 'home'; location.hash = ''; run.value = null; focusMain() }
function showProgress() {
  perform(async () => {
    if (!user.value) { signIn('progress'); return }
    await refresh()
    location.hash = 'progress'
    page.value = 'progress'
  }, true)
}
function showAdmin() {
  perform(async () => { stats.value = await request('/api/admin/stats'); location.hash = 'admin'; page.value = 'admin' }, true)
}
function signIn(destination = '') {
  if (destination) sessionStorage.setItem('destination', destination)
  location.assign('/auth/login')
}
async function loadRun(id) {
  run.value = await request('/api/missions/' + encodeURIComponent(id) + '/open', {})
  track.value = run.value.mission.track
  page.value = 'mission'
  location.hash = 'mission/' + encodeURIComponent(id)
}
function open(id) {
  perform(async () => {
    if (!user.value) { signIn('mission/' + id); return }
    await loadRun(id)
  }, true)
}
const choose = (key, current) => nextMission(catalog.value.missions, progress.value, saved.value, key, current)
const completed = key => completedCount(catalog.value.missions, saved.value, key)
const total = key => catalog.value.missions.filter(m => m.track === key).length
function topic(m) { return catalog.value.tracks[m.track].topics.find(([id]) => id === m.topic)?.[1] || m.topic }
const status = m => statusText(m, saved.value)
const canResume = key => resumable(saved.value[choose(key)])
async function send(kind, values = {}) {
  const s = run.value
  run.value = await request('/api/missions/' + encodeURIComponent(s.mission.id) + '/action', {
    kind, attempt: s.attempt, revision: s.revision, ...values
  })
}
function act(kind, values) {
  perform(async () => { await send(kind, values); await refresh() }, true)
}
function review(id, question) {
  perform(async () => { await loadRun(id); await send('review', {question}) }, true)
}
function logout() {
  perform(async () => { await request('/api/logout', {}); user.value = null; progress.value = []; goHome() })
}
function importLegacy() {
  perform(async () => {
    const result = await request('/api/import', legacy.value)
    localStorage.removeItem('circuit-school.v1')
    legacy.value = null
    await refresh()
    if (!result.imported) error.value = 'This account already has progress, so the browser save was not imported.'
  })
}
async function route(destination) {
  if (destination === 'admin' && user.value?.isAdmin) { stats.value = await request('/api/admin/stats'); page.value = 'admin'; return }
  if (destination === 'progress' && user.value) { await refresh(); page.value = 'progress'; return }
  if (destination.startsWith('mission/') && user.value) {
    const id = decodeURIComponent(destination.slice(8))
    if (catalog.value.missions.some(m => m.id === id)) {
      if (page.value !== 'mission' || run.value?.mission.id !== id) await loadRun(id)
      return
    }
  }
  page.value = 'home'
}
onMounted(() => perform(async () => {
  ;[catalog.value, user.value] = await Promise.all([request('/api/catalog'), request('/api/me')])
  if (user.value) await refresh()
  if (user.value && !progress.value.length) legacy.value = readLegacySave(localStorage)
  const destination = sessionStorage.getItem('destination') || location.hash.slice(1)
  sessionStorage.removeItem('destination')
  await route(destination)
  window.addEventListener('hashchange', () => {
    if (!busy.value) perform(() => route(location.hash.slice(1)))
  })
}))
</script>

<template>
  <header><div class="bar">
    <button class="brand" :disabled="busy" @click="goHome"><span class="brand-glyph" aria-hidden="true">⌁</span>Circuit School</button>
    <nav aria-label="Main">
      <button :class="{active: page === 'home' || page === 'mission'}" :aria-current="page === 'home' || page === 'mission' ? 'page' : null" :disabled="busy" @click="goHome">Mission control</button>
      <button :class="{active: page === 'progress'}" :aria-current="page === 'progress' ? 'page' : null" :disabled="busy" @click="showProgress">My progress</button>
      <button v-if="user?.isAdmin" :class="{active: page === 'admin'}" :aria-current="page === 'admin' ? 'page' : null" :disabled="busy" @click="showAdmin">Admin</button>
    </nav>
    <span v-if="catalog" id="save" role="status" :class="{warn: saveState === 'error'}"><template v-if="user">{{ { saving: 'Saving…', error: 'Not saved', saved: 'Saved to your account', idle: 'Signed in' }[saveState] }} · {{ user.name || user.email }} · <button @click="logout" :disabled="busy">Sign out</button></template>
      <a v-else href="/auth/login">Sign in with Google</a></span>
  </div></header>
  <main>
    <p v-if="error" class="panel" role="alert">{{ error }}<a href="/">Return to mission control</a></p>
    <p v-if="!catalog && !error" role="status">Loading mission library…</p>
    <section v-if="legacy && !legacyHidden && page !== 'mission'" class="panel" aria-labelledby="import-title">
      <h2 id="import-title">Bring your progress along</h2>
      <p>This browser holds progress from the standalone version of Circuit School. Import it into your account to keep your scores and missed questions.</p>
      <div class="buttons"><button class="primary" :disabled="busy" @click="importLegacy">Import progress</button><button class="quiet" @click="legacyHidden = true">Not now</button></div>
    </section>
    <template v-if="catalog && page === 'home'">
      <h1>Mission control</h1><p class="intro">Pick a track, make engineering decisions, and learn from the outcome.</p>
      <div class="cards"><article v-for="(key, i) in tracks" :key="key" :class="['track',key]">
        <canvas width="180" height="156" v-sprite="key" aria-hidden="true"></canvas>
        <span class="meta"><b></b>Track 0{{ i + 1 }}</span><h2>{{ catalog.tracks[key].name }}</h2><p>{{ catalog.tracks[key].description }}</p>
        <div class="foot"><button class="action" :disabled="busy" @click="open(choose(key))"><i class="play"></i>{{ canResume(key) ? 'Resume mission' : completed(key) === total(key) ? 'Replay track' : 'Start mission' }}</button>
          <div class="meter">{{ completed(key) }} / {{ total(key) }} missions<span class="rail"><i :style="{width: completed(key) / total(key) * 100 + '%'}"></i></span></div></div>
      </article></div>
      <section class="library"><div class="heading"><h2>Mission library</h2><span class="count">{{ catalog.missions.length }} missions</span></div>
        <div class="tools"><div class="switch"><button v-for="key in tracks" :key="key" :class="{on:track===key}" :aria-pressed="track===key" @click="track=key">{{ catalog.tracks[key].name }}</button></div>
        <label class="filter">Level <select v-model.number="level"><option v-for="(v,i) in catalog.modes" :key="v" :value="i">{{ v }}</option></select></label></div>
        <template v-for="cases in [true,false]" :key="String(cases)"><h3 class="subhead">{{ cases ? 'NVIDIA case study' : 'Core missions' }}</h3>
          <div class="list"><button v-for="(m,i) in visible.filter(m => m.caseStudy === cases)" :key="m.id" class="row" :disabled="busy" @click="open(m.id)">
            <span :class="['tile',{'ai-tile':track==='ai'}]">{{ String(i+1).padStart(2,'0') }}</span>
            <span class="name"><strong>{{ m.title }}</strong><small>{{ topic(m) }}</small></span><span class="score">{{ status(m) }}</span><span class="chev">›</span>
          </button></div>
        </template>
      </section>
    </template>
    <template v-if="catalog && page === 'progress'">
      <h1>My progress</h1><p class="intro">Your mission scores and decisions to revisit, saved by track.</p>
      <div class="switch"><button v-for="key in tracks" :key="key" :class="{on:track===key}" @click="track=key">{{ catalog.tracks[key].name }}</button></div>
      <div class="panel"><h2>{{ catalog.tracks[track].name }}</h2><div class="resultline"><span class="bigscore">{{ completed(track) }}/{{ total(track) }}</span> missions completed</div></div>
      <h2 class="subhead">Review missed questions</h2>
      <p v-if="!catalog.missions.some(m=>m.track===track && Object.keys(saved[m.id]?.missed || {}).length)" class="panel">Your review list is clear.</p>
      <div class="list"><template v-for="m in catalog.missions.filter(m=>m.track===track)" :key="m.id">
        <button v-for="(prompt,id) in saved[m.id]?.missed" :key="id" class="row" :disabled="busy" @click="review(m.id,id)"><span class="name"><strong>{{ prompt }}</strong><small>{{ m.title }}</small></span>›</button>
      </template></div>
      <h2 class="subhead">Mission scores</h2><details v-for="(mode,i) in catalog.modes" :key="i" class="panel" :open="i===level"><summary>{{ mode }}</summary>
        <button v-for="m in catalog.missions.filter(m=>m.track===track && m.mode===i)" :key="m.id" class="row" :disabled="busy" @click="open(m.id)">{{ m.title }}<span class="score">{{ status(m) }}</span></button>
      </details>
    </template>
    <template v-if="catalog && page === 'admin' && stats">
      <h1>Administration</h1><p class="intro">Learners and mission completion across the school.</p>
      <div class="panel"><div class="resultline"><span class="bigscore">{{ stats.users }}</span> learners registered</div></div>
      <h2 class="subhead">Mission completion</h2>
      <p v-if="!stats.missions.length" class="panel">No mission has been completed yet.</p>
      <div class="list"><div v-for="m in stats.missions" :key="m.id" class="row"><span class="name"><strong>{{ m.title }}</strong><small>{{ m.completed }} completed · average best {{ m.average.toFixed(1) }}</small></span></div></div>
      <h2 class="subhead">Recent activity</h2>
      <div class="list"><div v-for="(r, i) in stats.recent" :key="i" class="row"><span class="name"><strong>{{ r.email || 'Unknown learner' }}</strong><small>{{ r.mission }} · {{ r.phase }} · {{ new Date(r.updated).toLocaleString() }}</small></span><span class="score">{{ r.best >= 0 ? 'Best ' + r.best : '' }}</span></div></div>
    </template>
    <div v-if="run && page === 'mission'" class="study">
      <div class="detailtop"><button class="quiet" :disabled="busy" @click="goHome">Mission library</button><button class="quiet" :disabled="busy" @click="open(choose(otherTrack))">Switch to {{ catalog.tracks[otherTrack].name }}</button></div>
      <p class="tag">{{ catalog.tracks[mission.track].name }} · {{ catalog.modes[mission.mode] }}</p><h1>{{ mission.title }}</h1><p class="topicline">{{ topic(mission) }}</p>
      <section v-if="run.phase === 'brief' && !run.review" class="panel"><h2>Mission briefing</h2><p>{{ mission.brief }}</p>
        <div class="buttons"><button class="primary" :disabled="busy" @click="act('next')">Make your first decision</button><span class="kicker">{{ mission.count }} decisions</span></div>
      </section>
      <details class="panel" v-if="run.phase !== 'brief' || mission.readings?.length"><summary>{{ run.phase === 'brief' ? 'Further reading' : 'Mission briefing and readings' }}</summary>
        <p v-if="run.phase !== 'brief'">{{ mission.brief }}</p><p v-if="mission.caseStudy">The workload, timings and budgets in the exercise are hypothetical.</p>
        <ul><li v-for="[label,url] in mission.readings" :key="url"><a :href="url" target="_blank" rel="noopener noreferrer">{{ label }}</a></li></ul>
      </details>
      <section v-if="run.review" class="panel"><p class="kicker">Question review</p><Decision :question="run.review" :busy="busy" @answer="choice => act('checkReview',{choice,question:run.review.id})"/>
        <div class="buttons"><button class="quiet" :disabled="busy" @click="showProgress">Return to progress</button></div></section>
      <section v-else-if="run.question" class="panel"><p class="kicker">Decision {{ run.index+1 }} of {{ mission.count }}</p>
        <Decision :question="run.question" :busy="busy" @answer="choice => act('answer',{choice,question:run.question.id})"/>
        <div class="buttons" v-if="run.phase === 'feedback'"><button class="primary" :disabled="busy" @click="act('next')">{{ run.index+1 === mission.count ? 'See results' : 'Next decision' }}</button></div>
      </section>
      <section v-else-if="run.phase === 'result'" class="panel"><h2>Mission complete</h2><p class="resultline"><strong class="bigscore">{{ run.score }}/{{ mission.count }}</strong> correct decisions</p><p>Personal best: {{ run.best }}/{{ mission.count }}</p>
        <div class="buttons"><button class="primary" :disabled="busy" @click="open(choose(track,mission.id))">Next mission</button><button class="quiet" :disabled="busy" @click="showProgress">My progress</button><button class="quiet" :disabled="busy" @click="act('replay')">Replay mission</button></div>
      </section>
    </div>
  </main>
</template>
<style scoped>
#save a, #save button { color: inherit; font: inherit; }
#save button { background: none; border: 0; padding: 0; text-decoration: underline; }
#save.warn { color: #ffb4a8; }
</style>
