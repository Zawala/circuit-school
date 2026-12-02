// Pure helpers for the mission library. Kept apart from App.vue so they can be unit tested.
export const savedByMission = rows => Object.fromEntries(rows.map(row => [row.mission, row]))
export const bestOf = (saved, id) => saved[id]?.best ?? -1

export function completedCount(missions, saved, track) {
  return missions.filter(m => m.track === track && bestOf(saved, m.id) >= 0).length
}

// A session worth resuming: opened or part-played, and not merely created by a save import.
export const resumable = row => !!row && row.phase !== 'result' && !row.imported

export function statusText(mission, saved) {
  const row = saved[mission.id]
  if (row && row.best >= 0) return 'Best ' + row.best + '/' + mission.count
  return resumable(row) ? 'In progress' : ''
}

// Which mission a track's "Start/Resume" button opens, or what follows `current`.
export function nextMission(missions, progress, saved, track, current) {
  const list = missions.filter(m => m.track === track)
  if (!list.length) return null
  if (!current) {
    const active = progress.find(p => resumable(p) && list.some(m => m.id === p.mission))
    if (active) return active.mission
  }
  const i = list.findIndex(m => m.id === current)
  const ordered = [...list.slice(i + 1), ...list.slice(0, i + 1)]
  return (ordered.find(m => bestOf(saved, m.id) < 0) || ordered[0]).id
}

// Reads the old browser-only save and reports whether it holds anything worth importing.
export function readLegacySave(storage) {
  try {
    const save = JSON.parse(storage.getItem('circuit-school.v1'))
    if (!save || typeof save !== 'object') return null
    const keep = track => ({ best: track?.best || {}, missed: track?.missed || [] })
    const out = { systems: keep(save.systems), ai: keep(save.ai) }
    const any = [out.systems, out.ai].some(t => Object.keys(t.best).length || t.missed.length)
    return any ? out : null
  } catch { return null }
}
