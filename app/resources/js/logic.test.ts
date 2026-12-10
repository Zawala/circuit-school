import { describe, expect, it } from 'vite-plus/test';
import {
    changeSummary,
    completedCount,
    customAccent,
    nextMission,
    nextTrack,
    readLegacySave,
    savedByMission,
    statusText,
    tileStyle,
    trackStyle,
} from './logic';

const missions = [
    { id: 'a', track: 'systems', count: 3 },
    { id: 'b', track: 'systems', count: 3 },
    { id: 'c', track: 'systems', count: 3 },
    { id: 'x', track: 'ai', count: 3 },
];
const rows = [
    { mission: 'a', best: 3, phase: 'result' },
    { mission: 'b', best: -1, phase: 'question' },
];

describe('mission selection', () => {
    const saved = savedByMission(rows);
    it('resumes the mission in progress', () => {
        expect(nextMission(missions, rows, saved, 'systems')).toBe('b');
    });
    it('moves on to the next unfinished mission after the current one', () => {
        expect(nextMission(missions, rows, saved, 'systems', 'a')).toBe('b');
        expect(nextMission(missions, [rows[0]], savedByMission([rows[0]]), 'systems', 'a')).toBe('b');
    });
    it('wraps to the start once everything is done', () => {
        const done = missions
            .filter((m) => m.track === 'systems')
            .map((m) => ({ mission: m.id, best: 2, phase: 'result' }));
        expect(nextMission(missions, done, savedByMission(done), 'systems', 'c')).toBe('a');
    });
    it('never offers an imported, unplayed run as a session to resume', () => {
        const imported = [{ mission: 'c', best: -1, phase: 'brief', imported: true }];
        expect(nextMission(missions, imported, savedByMission(imported), 'systems')).toBe('a');
    });
    it('returns null for a track with no missions', () => {
        expect(nextMission(missions, [], {}, 'nope')).toBeNull();
    });
});

describe('progress display', () => {
    const saved = savedByMission([...rows, { mission: 'c', best: -1, phase: 'brief', imported: true }]);
    it('counts only completed missions of the track', () => {
        expect(completedCount(missions, saved, 'systems')).toBe(1);
        expect(completedCount(missions, saved, 'ai')).toBe(0);
    });
    it('describes each mission state', () => {
        expect(statusText(missions[0], saved)).toBe('Best 3/3');
        expect(statusText(missions[1], saved)).toBe('In progress');
        expect(statusText(missions[2], saved)).toBe('');
        expect(statusText(missions[3], saved)).toBe('');
    });
});

describe('legacy browser save', () => {
    const store = (value: string | null) => ({ getItem: () => value });
    it('reads best scores and missed questions', () => {
        const save = readLegacySave(
            store(JSON.stringify({ systems: { best: { a: 2 }, missed: ['q'] }, ai: { runs: {} } })),
        );
        expect(save?.systems).toEqual({ best: { a: 2 }, missed: ['q'] });
        expect(save?.ai).toEqual({ best: {}, missed: [] });
    });
    it('ignores empty, absent, and corrupt saves', () => {
        expect(readLegacySave(store(null))).toBeNull();
        expect(readLegacySave(store('{not json'))).toBeNull();
        expect(readLegacySave(store(JSON.stringify({ systems: { best: {}, missed: [] } })))).toBeNull();
    });
});

describe('admin-defined tracks', () => {
    const tracks: { id: string; accent?: string }[] = [
        { id: 'systems' },
        { id: 'ai' },
        { id: 'security', accent: '#f2b84b' },
    ];
    it('cycles to the next track and has none to offer when there is only one', () => {
        expect(nextTrack(tracks, 'systems')?.id).toBe('ai');
        expect(nextTrack(tracks, 'security')?.id).toBe('systems');
        expect(nextTrack([tracks[0]], 'systems')).toBeNull();
        expect(nextTrack([], 'x')).toBeNull();
    });
    it('only custom tracks override the stylesheet accent', () => {
        expect(trackStyle({ id: 'systems', accent: '#65d8cb' })).toEqual({});
        expect(trackStyle(tracks[2])).toEqual({ '--accent': '#f2b84b' });
        expect(trackStyle({ id: 'plain' })).toEqual({});
        expect(customAccent(undefined)).toBeNull();
        expect(tileStyle(tracks[2]).borderColor).toBe('#f2b84b80');
    });
    it('selects missions in a custom track like any other', () => {
        const all = [...missions, { id: 's1', track: 'security', count: 3 }, { id: 's2', track: 'security', count: 3 }];
        const done = [{ mission: 's1', best: 3, phase: 'result' }];
        expect(nextMission(all, done, savedByMission(done), 'security')).toBe('s2');
        expect(completedCount(all, savedByMission(done), 'security')).toBe(1);
    });
});

describe('upload summary', () => {
    const empty = () => ({ added: [], updated: [], unchanged: 0 });
    it('lists additions and updates and shortens long lists', () => {
        const plan = {
            tracks: { ...empty(), added: ['security'] },
            topics: { ...empty(), added: ['security/authn'] },
            missions: { ...empty(), added: Array.from({ length: 9 }, (_, i) => 'm' + i), updated: ['x'] },
        };
        const lines = changeSummary(plan);
        expect(lines[0]).toBe('New tracks (1): security');
        expect(lines.find((l) => l.startsWith('New missions'))).toBe(
            'New missions (9): m0, m1, m2, m3, m4, m5 and 3 more',
        );
        expect(lines).toContain('Updated missions (1): x');
    });
    it('says so when nothing would change', () => {
        expect(changeSummary({ tracks: empty(), topics: empty(), missions: { ...empty(), unchanged: 3 } })).toEqual([
            'No changes: everything in this file is already up to date.',
        ]);
    });
});
