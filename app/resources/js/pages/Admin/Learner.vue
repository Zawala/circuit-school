<script setup lang="ts">
import { Head, Link } from '@inertiajs/vue3';

import AdminLayout from '../../components/AdminLayout.vue';
import { formatTime } from '../../logic';
import type { Track, TrackProgress } from '../../types';

const props = defineProps<{
    learner: {
        id: number;
        name: string;
        email: string;
        role: string;
        created: string;
        lastActive: string | null;
        tracks: TrackProgress[];
    };
    runs: {
        mission: string;
        title: string;
        track: string;
        best: number;
        count: number;
        phase: string;
        imported: boolean;
        updated: string;
        missed: { id: string; prompt: string }[];
    }[];
    tracks: Track[];
}>();

const trackName = (id: string) => props.tracks.find((t) => t.id === id)?.name ?? id;
</script>

<template>
    <Head :title="learner.name || learner.email" />
    <AdminLayout tab="learners">
        <div class="detailtop"><Link href="/admin/learners" class="quiet">All learners</Link></div>
        <div class="panel">
            <h2>{{ learner.name || learner.email }}<span v-if="learner.role === 'admin'" class="badge">admin</span></h2>
            <p>
                {{ learner.email }} · joined {{ formatTime(learner.created) }} · last active
                {{ formatTime(learner.lastActive) }}
            </p>
            <div class="bars">
                <div v-for="t in learner.tracks" :key="t.id" class="bar-row">
                    <span>{{ t.name }}</span
                    ><span class="rail light"
                        ><i :style="{ width: (t.total ? (t.completed / t.total) * 100 : 0) + '%' }"></i></span
                    ><span class="score">{{ t.completed }}/{{ t.total }}</span>
                </div>
            </div>
        </div>
        <h2 class="subhead">Missions</h2>
        <p v-if="!runs.length" class="panel">This learner has not started any mission.</p>
        <div class="list">
            <div v-for="r in runs" :key="r.mission" class="row stack">
                <div class="line">
                    <span class="name"
                        ><strong>{{ r.title }}</strong
                        ><small
                            >{{ trackName(r.track) }} ·
                            {{ r.phase === 'result' ? 'finished' : r.imported ? 'imported' : r.phase }} ·
                            {{ formatTime(r.updated) }}</small
                        ></span
                    >
                    <span class="score">{{ r.best >= 0 ? 'Best ' + r.best + '/' + r.count : 'Not completed' }}</span>
                </div>
                <ul v-if="r.missed.length" class="missed">
                    <li v-for="m in r.missed" :key="m.id">Missed: {{ m.prompt }}</li>
                </ul>
            </div>
        </div>
    </AdminLayout>
</template>

<style scoped>
.row.stack {
    flex-direction: column;
    align-items: stretch;
    gap: 8px;
}
.row.stack .line {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 14px;
}
.missed {
    margin: 0;
    padding-left: 20px;
    color: #7a4a3a;
    font-size: 0.9rem;
    line-height: 1.5;
}
.bars {
    margin-top: 14px;
    display: grid;
    gap: 10px;
}
.bar-row {
    display: grid;
    grid-template-columns: 180px 1fr 70px;
    align-items: center;
    gap: 12px;
}
@media (max-width: 680px) {
    .bar-row {
        grid-template-columns: 1fr 1fr 60px;
    }
}
</style>
