<script setup lang="ts">
import { Head, Link, router, usePage } from '@inertiajs/vue3';
import { computed, ref } from 'vue';

import Decision from '../components/Decision.vue';
import Layout from '../components/Layout.vue';
import { focusMain } from '../focus';
import { nextMission, nextTrack, savedByMission } from '../logic';
import { missionPath } from '../open';
import type { Catalog, Progress, QuestionView, RunView } from '../types';

const props = defineProps<{ run: RunView; review: QuestionView | null; catalog: Catalog; progress: Progress[] }>();
const page = usePage();

const busy = ref(false);
const mission = computed(() => props.run.mission);
const track = computed(() => props.catalog.tracks.find((t) => t.id === mission.value.track));
const topic = computed(
    () => track.value?.topics.find((t) => t.id === mission.value.topic)?.label ?? mission.value.topic,
);
const otherTrack = computed(() => nextTrack(props.catalog.tracks, mission.value.track));
const saved = computed(() => savedByMission(props.progress));
// A review answered on the server comes back as flash data, with its feedback.
const review = computed(() => (page.flash.review as QuestionView | undefined) ?? props.review);
const hasMissions = (id: string) => props.catalog.missions.some((m) => m.track === id);

function choose(trackID: string, current?: string) {
    return nextMission(props.catalog.missions, props.progress, saved.value, trackID, current);
}
function go(id: string | null) {
    if (id) router.visit(missionPath(id), { onSuccess: () => void focusMain() });
}

function act(kind: string, values: Record<string, unknown> = {}) {
    if (busy.value) return;
    router.post(
        missionPath(mission.value.id) + '/action',
        { kind, attempt: props.run.attempt, revision: props.run.revision, ...values },
        {
            preserveScroll: true,
            onStart: () => (busy.value = true),
            onFinish: () => (busy.value = false),
            onSuccess: () => void focusMain(),
        },
    );
}
</script>

<template>
    <Head :title="mission.title" />
    <Layout section="home">
        <div class="study">
            <div class="detailtop">
                <Link href="/" class="quiet">Mission library</Link>
                <button
                    v-if="otherTrack"
                    type="button"
                    class="quiet"
                    :disabled="busy || !hasMissions(otherTrack.id)"
                    @click="go(choose(otherTrack.id))"
                >
                    Switch to {{ otherTrack.name }}
                </button>
            </div>
            <p class="tag">{{ track?.name }} · {{ catalog.modes[mission.mode] }}</p>
            <h1>{{ mission.title }}</h1>
            <p class="topicline">{{ topic }}</p>

            <section v-if="run.phase === 'brief' && !review" class="panel">
                <h2>Mission briefing</h2>
                <p>{{ mission.brief }}</p>
                <div class="buttons">
                    <button type="button" class="primary" :disabled="busy" @click="act('next')">
                        Make your first decision
                    </button>
                    <span class="kicker">{{ mission.count }} decisions</span>
                </div>
            </section>
            <details v-if="run.phase !== 'brief' || mission.readings?.length" class="panel">
                <summary>{{ run.phase === 'brief' ? 'Further reading' : 'Mission briefing and readings' }}</summary>
                <p v-if="run.phase !== 'brief'">{{ mission.brief }}</p>
                <p v-if="mission.caseStudy">The workload, timings and budgets in the exercise are hypothetical.</p>
                <ul>
                    <li v-for="[label, url] in mission.readings ?? []" :key="url">
                        <a :href="url" target="_blank" rel="noopener noreferrer">{{ label }}</a>
                    </li>
                </ul>
            </details>

            <section v-if="review" class="panel">
                <p class="kicker">Question review</p>
                <Decision
                    :question="review"
                    :busy="busy"
                    @answer="(choice) => act('checkReview', { choice, question: review?.id })"
                />
                <div class="buttons"><Link href="/progress" class="quiet">Return to progress</Link></div>
            </section>
            <section v-else-if="run.question" class="panel">
                <p class="kicker">Decision {{ run.index + 1 }} of {{ mission.count }}</p>
                <Decision
                    :question="run.question"
                    :busy="busy"
                    @answer="(choice) => act('answer', { choice, question: run.question?.id })"
                />
                <div v-if="run.phase === 'feedback'" class="buttons">
                    <button type="button" class="primary" :disabled="busy" @click="act('next')">
                        {{ run.index + 1 === mission.count ? 'See results' : 'Next decision' }}
                    </button>
                </div>
            </section>
            <section v-else-if="run.phase === 'result'" class="panel">
                <h2>Mission complete</h2>
                <p class="resultline">
                    <strong class="bigscore">{{ run.score }}/{{ mission.count }}</strong> correct decisions
                </p>
                <p>Personal best: {{ run.best }}/{{ mission.count }}</p>
                <div class="buttons">
                    <button
                        type="button"
                        class="primary"
                        :disabled="busy"
                        @click="go(choose(mission.track, mission.id))"
                    >
                        Next mission
                    </button>
                    <button type="button" class="quiet" :disabled="busy" @click="act('replay')">Replay mission</button>
                    <Link href="/progress" class="quiet">My progress</Link>
                </div>
            </section>
        </div>
    </Layout>
</template>
