<script setup lang="ts">
import { Head, Link } from '@inertiajs/vue3';
import { computed, ref } from 'vue';

import Layout from '../components/Layout.vue';
import LegacyImport from '../components/LegacyImport.vue';
import { completedCount, dotStyle, savedByMission, statusText } from '../logic';
import { missionPath } from '../open';
import type { Catalog, Progress } from '../types';

const props = defineProps<{ catalog: Catalog; progress: Progress[] }>();

const track = ref(props.catalog.tracks[0]?.id ?? '');
const saved = computed(() => savedByMission(props.progress));
const current = computed(() => props.catalog.tracks.find((t) => t.id === track.value));
const missions = computed(() => props.catalog.missions.filter((m) => m.track === track.value));
const missed = computed(() =>
    missions.value.flatMap((m) =>
        Object.entries(saved.value[m.id]?.missed ?? {}).map(([id, prompt]) => ({ mission: m, id, prompt })),
    ),
);
const reviewPath = (mission: string, question: string) =>
    missionPath(mission) + '?review=' + encodeURIComponent(question);
</script>

<template>
    <Head title="My progress" />
    <Layout section="progress">
        <LegacyImport :progress="progress" />
        <h1>My progress</h1>
        <p class="intro">Your mission scores and decisions to revisit, saved by track.</p>
        <div class="switch">
            <button
                v-for="t in catalog.tracks"
                :key="t.id"
                type="button"
                :class="{ on: track === t.id }"
                :aria-pressed="track === t.id"
                :style="dotStyle(t)"
                @click="track = t.id"
            >
                {{ t.name }}
            </button>
        </div>
        <template v-if="current">
            <div class="panel">
                <h2>{{ current.name }}</h2>
                <div class="resultline">
                    <span class="bigscore"
                        >{{ completedCount(catalog.missions, saved, track) }}/{{ missions.length }}</span
                    >
                    missions completed
                </div>
            </div>
            <h2 class="subhead">Review missed questions</h2>
            <p v-if="!missed.length" class="panel">Your review list is clear.</p>
            <div class="list">
                <Link
                    v-for="item in missed"
                    :key="item.mission.id + item.id"
                    :href="reviewPath(item.mission.id, item.id)"
                    class="row"
                >
                    <span class="name"><strong>{{ item.prompt }}</strong><small>{{ item.mission.title }}</small></span
                    >›
                </Link>
            </div>
            <h2 class="subhead">Mission scores</h2>
            <details v-for="(mode, i) in catalog.modes" :key="i" class="panel" :open="i === 0">
                <summary>{{ mode }}</summary>
                <Link
                    v-for="m in missions.filter((m) => m.mode === i)"
                    :key="m.id"
                    :href="missionPath(m.id)"
                    class="row"
                    >{{ m.title }}<span class="score">{{ statusText(m, saved) }}</span></Link
                >
            </details>
        </template>
    </Layout>
</template>
