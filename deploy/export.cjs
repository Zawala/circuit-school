// Build the bundled curriculum from the same scripts as the standalone game, in the admin upload format.
// The API seeds MongoDB from this file on first start only.
const fs = require('node:fs')
const vm = require('node:vm')
const ctx = vm.createContext({})
for (const file of ['dist/curriculum.js', 'dist/nvidia.js', 'dist/moe.js', 'dist/mmo.js']) {
  vm.runInContext(fs.readFileSync(file, 'utf8'), ctx, { filename: file })
}
const raw = vm.runInContext('({tracks: TRACKS, modes: MODES, missions: Object.values(MISSIONS), topicReadings})', ctx)
const accents = { systems: '#65d8cb', ai: '#bb91ec' }
const curriculum = {
  modes: raw.modes,
  tracks: Object.entries(raw.tracks).map(([id, t]) => ({
    id, name: t.name, description: t.description, accent: accents[id],
    topics: t.topics.map(([topic, label]) => ({ id: topic, label, readings: raw.topicReadings[topic] })),
  })),
  missions: raw.missions.map(m => ({
    id: m.id, track: m.track, topic: m.topic, mode: m.mode, title: m.title, brief: m.brief,
    readings: m.readings, caseStudy: m.readings?.length ? true : undefined,
    questions: m.questions.map(q => ({ id: q.id, prompt: q.prompt, options: q.options, example: q.example })),
  })),
}
fs.writeFileSync(process.argv[2], JSON.stringify(curriculum))
