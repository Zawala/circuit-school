// Pure helpers for the mission library, kept apart from the pages so they can be unit tested.

interface MissionRef {
    id: string;
    track: string;
    count: number;
}
interface ProgressRef {
    mission: string;
    best: number;
    phase: string;
    imported?: boolean;
}
interface TrackRef {
    id: string;
    accent?: string;
}
type Saved<P extends ProgressRef> = Record<string, P | undefined>;

export const savedByMission = <P extends ProgressRef>(rows: P[]): Saved<P> =>
    Object.fromEntries(rows.map((row) => [row.mission, row]));
export const bestOf = (saved: Saved<ProgressRef>, id: string) => saved[id]?.best ?? -1;

export function completedCount(missions: MissionRef[], saved: Saved<ProgressRef>, track: string) {
    return missions.filter((m) => m.track === track && bestOf(saved, m.id) >= 0).length;
}

// A run worth resuming: opened or part-played, and not merely created by a save import.
export const resumable = (row: ProgressRef | undefined) => !!row && row.phase !== 'result' && !row.imported;

export function statusText(mission: MissionRef, saved: Saved<ProgressRef>) {
    const row = saved[mission.id];
    if (row && row.best >= 0) return 'Best ' + row.best + '/' + mission.count;
    return resumable(row) ? 'In progress' : '';
}

// Which mission a track's "Start/Resume" button opens, or what follows `current`.
export function nextMission(
    missions: MissionRef[],
    progress: ProgressRef[],
    saved: Saved<ProgressRef>,
    track: string,
    current?: string,
): string | null {
    const list = missions.filter((m) => m.track === track);
    if (!list.length) return null;
    if (!current) {
        const active = progress.find((p) => resumable(p) && list.some((m) => m.id === p.mission));
        if (active) return active.mission;
    }
    const i = list.findIndex((m) => m.id === current);
    const ordered = [...list.slice(i + 1), ...list.slice(0, i + 1)];
    return (ordered.find((m) => bestOf(saved, m.id) < 0) ?? ordered[0]).id;
}

export interface LegacyTrack {
    best: Record<string, number>;
    missed: string[];
}
export interface LegacySave {
    systems: LegacyTrack;
    ai: LegacyTrack;
}

// Reads the old browser-only save and reports whether it holds anything worth importing.
export const LEGACY_KEY = 'circuit-school.v1';
export function readLegacySave(storage: Pick<Storage, 'getItem'>): LegacySave | null {
    try {
        const save: unknown = JSON.parse(storage.getItem(LEGACY_KEY) ?? 'null');
        if (!save || typeof save !== 'object') return null;
        const keep = (track: Partial<LegacyTrack> | undefined): LegacyTrack => ({
            best: track?.best ?? {},
            missed: track?.missed ?? [],
        });
        const raw = save as Partial<Record<'systems' | 'ai', Partial<LegacyTrack>>>;
        const out = { systems: keep(raw.systems), ai: keep(raw.ai) };
        const any = [out.systems, out.ai].some((t) => Object.keys(t.best).length || t.missed.length);
        return any ? out : null;
    } catch {
        return null;
    }
}

const BUILTIN_TRACKS = new Set(['systems', 'ai']);

// The track that follows `id`, for the "Switch to ..." button. Null when there is nothing to switch to.
export function nextTrack<T extends TrackRef>(tracks: T[], id: string | undefined): T | null {
    if (tracks.length < 2) return null;
    const i = tracks.findIndex((t) => t.id === id);
    return tracks[(i + 1) % tracks.length];
}

// The two original tracks keep their stylesheet colors; tracks added by an admin bring their own accent.
export const customAccent = (track: TrackRef | undefined) =>
    (track && !BUILTIN_TRACKS.has(track.id) && track.accent) || null;

export function trackStyle(track: TrackRef | undefined): Record<string, string> {
    const accent = customAccent(track);
    return accent ? { '--accent': accent } : {};
}
export function tileStyle(track: TrackRef | undefined): Record<string, string> {
    const accent = customAccent(track);
    return accent ? { background: accent + '26', borderColor: accent + '80', color: '#2b3340' } : {};
}

interface ChangeLists {
    unchanged?: number;
    added: string[];
    updated: string[];
}

// Plain-language lines describing what an upload adds or updates.
export function changeSummary(plan: { tracks: ChangeLists; topics: ChangeLists; missions: ChangeLists }) {
    const lines: string[] = [];
    const list = (label: string, items: string[]) => {
        if (!items.length) return;
        const shown =
            items.length > 6 ? items.slice(0, 6).join(', ') + ' and ' + (items.length - 6) + ' more' : items.join(', ');
        lines.push(label + ' (' + items.length + '): ' + shown);
    };
    list('New tracks', plan.tracks.added);
    list('Updated tracks', plan.tracks.updated);
    list('New topics', plan.topics.added);
    list('Updated topics', plan.topics.updated);
    list('New missions', plan.missions.added);
    list('Updated missions', plan.missions.updated);
    if (!lines.length) lines.push('No changes: everything in this file is already up to date.');
    return lines;
}

export const formatTime = (iso: string | null | undefined) => (iso ? new Date(iso).toLocaleString() : '—');

// The colored dot of a custom track's switch button.
export function dotStyle(track: TrackRef | undefined): Record<string, string> {
    const accent = customAccent(track);
    return accent ? { '--dot': accent } : {};
}
