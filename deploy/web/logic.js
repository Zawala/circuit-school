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

const BUILTIN_TRACKS = new Set(['systems', 'ai'])

// The track that follows `id`, for the "Switch to ..." button. Null when there is nothing to switch to.
export function nextTrack(tracks, id) {
  if (tracks.length < 2) return null
  const i = tracks.findIndex(t => t.id === id)
  return tracks[(i + 1) % tracks.length]
}

// The two original tracks keep their stylesheet colors; tracks added by an admin bring their own accent.
export const customAccent = track => (track && !BUILTIN_TRACKS.has(track.id) && track.accent) || null

export function trackStyle(track) {
  const accent = customAccent(track)
  return accent ? { '--accent': accent } : {}
}
export function tileStyle(track) {
  const accent = customAccent(track)
  return accent ? { background: accent + '26', borderColor: accent + '80', color: '#2b3340' } : {}
}

// Plain-language lines describing what an upload adds or updates.
export function changeSummary(plan) {
  const lines = []
  const list = (label, items) => {
    if (!items.length) return
    const shown = items.length > 6 ? items.slice(0, 6).join(', ') + ' and ' + (items.length - 6) + ' more' : items.join(', ')
    lines.push(label + ' (' + items.length + '): ' + shown)
  }
  list('New tracks', plan.tracks.added)
  list('Updated tracks', plan.tracks.updated)
  list('New topics', plan.topics.added)
  list('Updated topics', plan.topics.updated)
  list('New missions', plan.missions.added)
  list('Updated missions', plan.missions.updated)
  if (!lines.length) lines.push('No changes: everything in this file is already up to date.')
  return lines
}
