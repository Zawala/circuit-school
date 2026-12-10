<script setup lang="ts">
import { Head, usePage } from '@inertiajs/vue3';
import { computed, ref } from 'vue';

import Layout from '../components/Layout.vue';
import LegacyImport from '../components/LegacyImport.vue';
import {
    completedCount,
    customAccent,
    dotStyle,
    nextMission,
    resumable,
    savedByMission,
    statusText,
    tileStyle,
    trackStyle,
} from '../logic';
import { missionPath, openSignedIn } from '../open';
import { vSprite } from '../sprite';
import type { Catalog, Progress, SharedProps, Summary } from '../types';

const props = defineProps<{ catalog: Catalog; progress: Progress[] }>();
const page = usePage<SharedProps>();

const track = ref(props.catalog.tracks[0]?.id ?? '');
const level = ref(0);
const tracks = computed(() => props.catalog.tracks);
const saved = computed(() => savedByMission(props.progress));
const trackOf = (id: string) => tracks.value.find((t) => t.id === id);
const visible = computed(() => props.catalog.missions.filter((m) => m.track === track.value && m.mode === level.value));
const total = (id: string) => props.catalog.missions.filter((m) => m.track === id).length;
const completed = (id: string) => completedCount(props.catalog.missions, saved.value, id);
const choose = (id: string) => nextMission(props.catalog.missions, props.progress, saved.value, id);
const canResume = (id: string) => {
    const next = choose(id);
    return next !== null && resumable(saved.value[next]);
};
const topic = (m: Summary) => trackOf(m.track)?.topics.find((t) => t.id === m.topic)?.label ?? m.topic;

function open(id: string | null) {
    if (id) openSignedIn(missionPath(id), !!page.props.auth.user);
}
</script>

<template>
    <Head title="Mission control" />
    <Layout section="home">
        <LegacyImport :progress="progress" />
        <h1>Mission control</h1>
        <p class="intro">Pick a track, make engineering decisions, and learn from the outcome.</p>
        <p v-if="!tracks.length" class="panel">No tracks have been published yet.</p>
        <div class="cards">
            <article
                v-for="(t, i) in tracks"
                :key="t.id"
                :class="['track', t.id, { custom: customAccent(t) }]"
                :style="trackStyle(t)"
            >
                <canvas v-sprite="t" width="180" height="156" aria-hidden="true"></canvas>
                <span class="meta"><b></b>Track {{ String(i + 1).padStart(2, '0') }}</span>
                <h2>{{ t.name }}</h2>
                <p>{{ t.description }}</p>
                <div class="foot">
                    <button type="button" class="action" :disabled="!total(t.id)" @click="open(choose(t.id))">
                        <i class="play"></i
                        >{{
                            canResume(t.id)
                                ? 'Resume mission'
                                : total(t.id) && completed(t.id) === total(t.id)
                                  ? 'Replay track'
                                  : 'Start mission'
                        }}
                    </button>
                    <div class="meter">
                        {{ completed(t.id) }} / {{ total(t.id) }} missions<span class="rail"
                            ><i :style="{ width: (total(t.id) ? (completed(t.id) / total(t.id)) * 100 : 0) + '%' }"></i
                        ></span>
                    </div>
                </div>
            </article>
        </div>
        <section v-if="tracks.length" class="library">
            <div class="heading">
                <h2>Mission library</h2>
                <span class="count">{{ catalog.missions.length }} missions</span>
            </div>
            <div class="tools">
                <div class="switch">
                    <button
                        v-for="t in tracks"
                        :key="t.id"
                        type="button"
                        :class="{ on: track === t.id }"
                        :style="dotStyle(t)"
                        :aria-pressed="track === t.id"
                        @click="track = t.id"
                    >
                        {{ t.name }}
                    </button>
                </div>
                <label class="filter"
                    >Level
                    <select v-model.number="level">
                        <option v-for="(v, i) in catalog.modes" :key="v" :value="i">{{ v }}</option>
                    </select></label
                >
            </div>
            <p v-if="!visible.length" class="panel">No missions at this level yet.</p>
            <template v-for="cases in [true, false]" :key="String(cases)">
                <template v-if="visible.some((m) => m.caseStudy === cases)">
                    <h3 class="subhead">{{ cases ? 'Case studies' : 'Core missions' }}</h3>
                    <div class="list">
                        <button
                            v-for="(m, i) in visible.filter((m) => m.caseStudy === cases)"
                            :key="m.id"
                            type="button"
                            class="row"
                            @click="open(m.id)"
                        >
                            <span :class="['tile', { 'ai-tile': track === 'ai' }]" :style="tileStyle(trackOf(track))">{{
                                String(i + 1).padStart(2, '0')
                            }}</span>
                            <span class="name"><strong>{{ m.title }}</strong><small>{{ topic(m) }}</small></span
                            ><span class="score">{{ statusText(m, saved) }}</span><span class="chev">›</span>
                        </button>
                    </div>
                </template>
            </template>
        </section>
    </Layout>
</template>
