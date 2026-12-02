// Build the server's private curriculum from the same scripts as the standalone game.
const fs = require('node:fs')
const vm = require('node:vm')
const ctx = vm.createContext({})
for (const file of ['dist/curriculum.js', 'dist/nvidia.js']) {
  vm.runInContext(fs.readFileSync(file, 'utf8'), ctx, { filename: file })
}
const curriculum = vm.runInContext('({tracks: TRACKS, modes: MODES, missions: Object.values(MISSIONS), topicReadings})', ctx)
fs.writeFileSync(process.argv[2], JSON.stringify(curriculum))
