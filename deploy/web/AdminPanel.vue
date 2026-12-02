<script setup>
import { computed, onMounted, ref, watch } from 'vue'
import { api } from './api.js'
import { changeSummary } from './logic.js'

const props = defineProps({ catalog: Object })
const emit = defineEmits(['catalog-changed'])

const tab = ref('overview')
const loading = ref(false)
const problem = ref('')
const fmt = iso => (iso ? new Date(iso).toLocaleString() : '—')
const trackName = id => props.catalog.tracks.find(t => t.id === id)?.name || id

async function guarded(work) {
  problem.value = ''
  loading.value = true
  try { await work() } catch (e) { problem.value = e.message } finally { loading.value = false }
}

// ---- overview -------------------------------------------------------------
const stats = ref(null)
const loadStats = () => guarded(async () => { stats.value = await api('/api/admin/stats') })

// ---- learners -------------------------------------------------------------
const query = ref('')
const skip = ref(0)
const learners = ref(null)
const learner = ref(null)
const loadLearners = () => guarded(async () => {
  learners.value = await api('/api/admin/users?q=' + encodeURIComponent(query.value) + '&skip=' + skip.value)
})
const openLearner = id => guarded(async () => { learner.value = await api('/api/admin/users/' + encodeURIComponent(id)) })
let timer
watch(query, () => { clearTimeout(timer); timer = setTimeout(() => { skip.value = 0; loadLearners() }, 300) })
const lastPage = computed(() => learners.value && skip.value + learners.value.pageSize >= learners.value.total)

// ---- curriculum -----------------------------------------------------------
const text = ref('')
const checkedText = ref(null)
const outcome = ref(null)
const rejected = ref([])
const history = ref([])
const loadHistory = () => guarded(async () => { history.value = await api('/api/admin/uploads') })
const canApply = computed(() => checkedText.value !== null && checkedText.value === text.value)

async function pick(event) {
  const file = event.target.files[0]
  if (!file) return
  if (file.size > 5 * 1024 * 1024) { rejected.value = ['That file is larger than 5 MB.']; return }
  text.value = await file.text()
  outcome.value = null
  rejected.value = []
  checkedText.value = null
}
async function submit(dry) {
  rejected.value = []
  outcome.value = null
  if (!text.value.trim()) { rejected.value = ['Choose a JSON file or paste JSON first.']; return }
  loading.value = true
  try {
    const plan = await api('/api/admin/curriculum' + (dry ? '?dry=1' : ''), text.value)
    outcome.value = { plan, dry }
    checkedText.value = dry ? text.value : null
    if (!dry) { text.value = ''; emit('catalog-changed'); loadHistory() }
  } catch (e) {
    rejected.value = e.data?.errors || [e.message]
    checkedText.value = null
  } finally { loading.value = false }
}
watch(text, () => { if (text.value !== checkedText.value) checkedText.value = null })

function select(next) {
  tab.value = next
  if (next === 'overview') loadStats()
  if (next === 'learners') { learner.value = null; loadLearners() }
  if (next === 'curriculum') loadHistory()
}
onMounted(loadStats)
</script>

<template>
  <h1>Administration</h1>
  <p class="intro">See how learners are doing and shape what they learn.</p>
  <div class="switch" role="tablist" aria-label="Administration">
    <button v-for="[id, label] in [['overview', 'Overview'], ['learners', 'Learners'], ['curriculum', 'Curriculum']]" :key="id"
      role="tab" :aria-selected="tab === id" :class="{on: tab === id}" @click="select(id)">{{ label }}</button>
  </div>
  <p v-if="problem" class="panel" role="alert">{{ problem }}</p>

  <template v-if="tab === 'overview' && stats">
    <div class="panel"><div class="resultline"><span class="bigscore">{{ stats.users }}</span> learners registered</div></div>
    <h2 class="subhead">Mission completion</h2>
    <p v-if="!stats.missions.length" class="panel">No mission has been completed yet.</p>
    <div class="list"><div v-for="m in stats.missions" :key="m.id" class="row"><span class="name"><strong>{{ m.title }}</strong><small>{{ m.completed }} completed · average best {{ m.average.toFixed(1) }}</small></span></div></div>
    <h2 class="subhead">Recent activity</h2>
    <p v-if="!stats.recent.length" class="panel">Nothing yet.</p>
    <div class="list"><div v-for="(r, i) in stats.recent" :key="i" class="row"><span class="name"><strong>{{ r.email || 'Unknown learner' }}</strong><small>{{ r.mission }} · {{ r.phase }} · {{ fmt(r.updated) }}</small></span><span class="score">{{ r.best >= 0 ? 'Best ' + r.best : '' }}</span></div></div>
  </template>

  <template v-if="tab === 'learners' && !learner">
    <div class="tools"><label class="filter" style="flex:1">Search <input v-model="query" type="search" placeholder="Name or email" class="field"></label>
      <span v-if="learners" class="count">{{ learners.total }} learner{{ learners.total === 1 ? '' : 's' }}</span></div>
    <p v-if="learners && !learners.users.length" class="panel">No learners match.</p>
    <div v-if="learners" class="list"><button v-for="u in learners.users" :key="u.id" class="row" @click="openLearner(u.id)">
      <span class="name"><strong>{{ u.name || u.email }}<span v-if="u.role === 'admin'" class="badge">admin</span></strong><small>{{ u.email }} · last active {{ fmt(u.lastActive) }}</small></span>
      <span class="progress"><span v-for="t in u.tracks" :key="t.id" class="score">{{ t.name }} {{ t.completed }}/{{ t.total }}</span></span><span class="chev">›</span>
    </button></div>
    <div v-if="learners && learners.total > learners.pageSize" class="buttons">
      <button class="quiet" :disabled="skip === 0 || loading" @click="skip -= learners.pageSize; loadLearners()">Previous</button>
      <button class="quiet" :disabled="lastPage || loading" @click="skip += learners.pageSize; loadLearners()">Next</button>
    </div>
  </template>

  <template v-if="tab === 'learners' && learner">
    <div class="detailtop"><button class="quiet" @click="learner = null">All learners</button></div>
    <div class="panel"><h2>{{ learner.name || learner.email }}<span v-if="learner.role === 'admin'" class="badge">admin</span></h2>
      <p>{{ learner.email }}<template v-if="learner.created"> · joined {{ fmt(learner.created) }}</template> · last active {{ fmt(learner.lastActive) }}</p>
      <div class="bars"><div v-for="t in learner.tracks" :key="t.id" class="bar-row"><span>{{ t.name }}</span><span class="rail light"><i :style="{width: (t.total ? t.completed / t.total * 100 : 0) + '%'}"></i></span><span class="score">{{ t.completed }}/{{ t.total }}</span></div></div>
    </div>
    <h2 class="subhead">Missions</h2>
    <p v-if="!learner.runs.length" class="panel">This learner has not started any mission.</p>
    <div class="list"><div v-for="r in learner.runs" :key="r.mission" class="row stack">
      <div class="line"><span class="name"><strong>{{ r.title }}</strong><small>{{ trackName(r.track) }} · {{ r.phase === 'result' ? 'finished' : r.imported ? 'imported' : r.phase }} · {{ fmt(r.updated) }}</small></span>
        <span class="score">{{ r.best >= 0 ? 'Best ' + r.best + '/' + r.count : 'Not completed' }}</span></div>
      <ul v-if="r.missed.length" class="missed"><li v-for="m in r.missed" :key="m.id">Missed: {{ m.prompt }}</li></ul>
    </div></div>
  </template>

  <template v-if="tab === 'curriculum'">
    <div class="panel">
      <h2>Add or update learning content</h2>
      <p>Upload a JSON file to add a new track, add topics to a track, or add missions to a topic. Nothing is ever deleted, and learners' progress is kept. You can validate first; nothing changes until you apply.</p>
      <p class="hint"><strong>The first option of every question is the correct answer.</strong> The player shuffles the order for learners.</p>
      <pre class="format">{
  "tracks": [{ "id": "security", "name": "Security", "description": "…", "accent": "#f2b84b",
               "topics": [{ "id": "authn", "label": "Authentication" }] }],
  "missions": [{ "track": "security", "topic": "authn", "mode": 0, "title": "…", "brief": "…",
                 "questions": [{ "prompt": "…", "example": "…",
                                "options": [{ "label": "correct", "feedback": "…" }, { "label": "…", "feedback": "…" }] }] }]
}</pre>
      <p>To add to an existing track or topic, name it by its id. Levels: {{ catalog.modes.map((m, i) => i + ' = ' + m).join(', ') }}.</p>
      <div class="buttons">
        <a class="quiet linkbutton" href="/api/admin/curriculum/example" download>Download an example</a>
        <a class="quiet linkbutton" href="/api/admin/curriculum/export" download>Download the current curriculum</a>
      </div>
    </div>
    <div class="panel">
      <label class="filter">JSON file <input type="file" accept=".json,application/json" @change="pick"></label>
      <label class="stacked">…or paste JSON
        <textarea v-model="text" rows="12" spellcheck="false" class="field code" aria-label="Curriculum JSON"></textarea></label>
      <div class="buttons">
        <button class="quiet" :disabled="loading" @click="submit(true)">Validate</button>
        <button class="primary" :disabled="loading || !canApply" :title="canApply ? '' : 'Validate this exact JSON first'" @click="submit(false)">Apply</button>
      </div>
      <div v-if="rejected.length" class="rejected" role="alert"><strong>This upload was rejected, nothing was changed.</strong><ul><li v-for="(e, i) in rejected" :key="i">{{ e }}</li></ul></div>
      <div v-if="outcome" class="accepted" role="status">
        <strong>{{ outcome.dry ? 'Looks good. Nothing has been changed yet.' : 'Applied. Learners see the new content now.' }}</strong>
        <ul><li v-for="line in changeSummary(outcome.plan)" :key="line">{{ line }}</li></ul>
        <ul v-if="outcome.plan.warnings.length" class="warnings"><li v-for="w in outcome.plan.warnings" :key="w">{{ w }}</li></ul>
      </div>
    </div>
    <h2 class="subhead">Upload history</h2>
    <p v-if="!history.length" class="panel">No uploads yet.</p>
    <div class="list"><div v-for="h in history" :key="h.version" class="row"><span class="name"><strong>{{ h.by }}</strong><small>{{ fmt(h.at) }}</small></span>
      <span class="score">{{ h.tracks?.added || 0 }} tracks · {{ h.topics?.added || 0 }} topics · {{ h.missions?.added || 0 }} new / {{ h.missions?.updated || 0 }} updated missions</span></div></div>
  </template>
</template>

<style scoped>
.switch { margin-bottom: 20px; }
.switch button:before { display: none; }
.field { font: inherit; border: 1px solid var(--line); border-radius: 7px; padding: 9px 12px; background: white; }
.code { width: 100%; font: .82rem/1.5 var(--mono); margin-top: 8px; }
.stacked { display: block; margin-top: 16px; color: var(--muted); font-size: .9rem; }
.format { background: #f0f3f8; border-radius: 8px; padding: 14px; overflow: auto; font: .78rem/1.5 var(--mono); margin: 12px 0; }
.hint { margin-bottom: 6px; }
.linkbutton { text-decoration: none; color: inherit; display: inline-block; }
.badge { font: 700 .68rem var(--mono); text-transform: uppercase; background: #e5f5ee; color: #255f58; border: 1px solid #bcdacf; border-radius: 4px; padding: 2px 6px; margin-left: 8px; vertical-align: middle; }
.progress { display: flex; gap: 14px; flex-wrap: wrap; justify-content: flex-end; }
.row.stack { flex-direction: column; align-items: stretch; gap: 8px; }
.row.stack .line { display: flex; justify-content: space-between; align-items: center; gap: 14px; }
.missed { margin: 0; padding-left: 20px; color: #7a4a3a; font-size: .9rem; line-height: 1.5; }
.bars { margin-top: 14px; display: grid; gap: 10px; }
.bar-row { display: grid; grid-template-columns: 180px 1fr 70px; align-items: center; gap: 12px; }
.rail.light { background: #e3e8ee; margin: 0; }
.rail.light i { background: #428875; }
.rejected, .accepted { margin-top: 16px; padding: 14px 16px; border-radius: 8px; line-height: 1.5; }
.rejected { background: #fff0eb; border: 1px solid #b46a53; }
.accepted { background: #e5f5ee; border: 1px solid #438773; }
.rejected ul, .accepted ul { margin: 8px 0 0; padding-left: 20px; }
.warnings { color: #7a5a1a; }
@media (max-width: 680px) { .bar-row { grid-template-columns: 1fr 1fr 60px; } .progress { display: none; } }
</style>
