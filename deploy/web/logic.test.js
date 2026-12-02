import { describe, expect, it } from 'vitest'
import { completedCount, nextMission, readLegacySave, savedByMission, statusText } from './logic.js'

const missions = [
  { id: 'a', track: 'systems', count: 3 }, { id: 'b', track: 'systems', count: 3 },
  { id: 'c', track: 'systems', count: 3 }, { id: 'x', track: 'ai', count: 3 },
]
const rows = [
  { mission: 'a', best: 3, phase: 'result' },
  { mission: 'b', best: -1, phase: 'question' },
]

describe('mission selection', () => {
  const saved = savedByMission(rows)
  it('resumes the mission in progress', () => {
    expect(nextMission(missions, rows, saved, 'systems')).toBe('b')
  })
  it('moves on to the next unfinished mission after the current one', () => {
    expect(nextMission(missions, rows, saved, 'systems', 'a')).toBe('b')
    expect(nextMission(missions, [rows[0]], savedByMission([rows[0]]), 'systems', 'a')).toBe('b')
  })
  it('wraps to the start once everything is done', () => {
    const done = missions.filter(m => m.track === 'systems').map(m => ({ mission: m.id, best: 2, phase: 'result' }))
    expect(nextMission(missions, done, savedByMission(done), 'systems', 'c')).toBe('a')
  })
  it('never offers an imported, unplayed run as a session to resume', () => {
    const imported = [{ mission: 'c', best: -1, phase: 'brief', imported: true }]
    expect(nextMission(missions, imported, savedByMission(imported), 'systems')).toBe('a')
  })
  it('returns null for a track with no missions', () => {
    expect(nextMission(missions, [], {}, 'nope')).toBeNull()
  })
})

describe('progress display', () => {
  const saved = savedByMission([...rows, { mission: 'c', best: -1, phase: 'brief', imported: true }])
  it('counts only completed missions of the track', () => {
    expect(completedCount(missions, saved, 'systems')).toBe(1)
    expect(completedCount(missions, saved, 'ai')).toBe(0)
  })
  it('describes each mission state', () => {
    expect(statusText(missions[0], saved)).toBe('Best 3/3')
    expect(statusText(missions[1], saved)).toBe('In progress')
    expect(statusText(missions[2], saved)).toBe('')
    expect(statusText(missions[3], saved)).toBe('')
  })
})

describe('legacy browser save', () => {
  const store = value => ({ getItem: () => value })
  it('reads best scores and missed questions', () => {
    const save = readLegacySave(store(JSON.stringify({ systems: { best: { a: 2 }, missed: ['q'] }, ai: { runs: {} } })))
    expect(save.systems).toEqual({ best: { a: 2 }, missed: ['q'] })
    expect(save.ai).toEqual({ best: {}, missed: [] })
  })
  it('ignores empty, absent, and corrupt saves', () => {
    expect(readLegacySave(store(null))).toBeNull()
    expect(readLegacySave(store('{not json'))).toBeNull()
    expect(readLegacySave(store(JSON.stringify({ systems: { best: {}, missed: [] } })))).toBeNull()
  })
})
