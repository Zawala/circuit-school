export interface User {
    id: number;
    name: string;
    email: string;
    role: 'learner' | 'admin';
}

export interface SharedProps {
    name: string;
    auth: { user: User | null };
    [key: string]: unknown;
}

export interface Topic {
    id: string;
    label: string;
}

export interface Track {
    id: string;
    name: string;
    description: string;
    accent?: string;
    topics: Topic[];
}

export interface Summary {
    id: string;
    title: string;
    track: string;
    topic: string;
    mode: number;
    brief: string;
    readings: [string, string][] | null;
    caseStudy: boolean;
    count: number;
}

export interface Catalog {
    version: string;
    tracks: Track[];
    modes: string[];
    missions: Summary[];
}

/** One run as the library shows it. `missed` maps question ids to prompts. */
export interface Progress {
    mission: string;
    best: number;
    phase: string;
    missed: Record<string, string>;
    imported: boolean;
}

/** A question in its shuffled order. The answer fields arrive only after a choice was made. */
export interface QuestionView {
    id: string;
    prompt: string;
    choices: string[];
    feedback?: string[];
    selected?: number;
    correct?: number;
    example?: string;
}

export interface RunView {
    mission: Summary;
    attempt: string;
    revision: number;
    index: number;
    phase: 'brief' | 'question' | 'feedback' | 'result';
    score: number;
    best: number;
    question?: QuestionView;
}

export interface Changes {
    added: string[];
    updated: string[];
    unchanged: number;
}

export interface Plan {
    tracks: Changes;
    topics: Changes;
    missions: Changes;
    errors: string[] | null;
    warnings: string[] | null;
    version?: string;
}

export interface TrackProgress {
    id: string;
    name: string;
    completed: number;
    total: number;
}
