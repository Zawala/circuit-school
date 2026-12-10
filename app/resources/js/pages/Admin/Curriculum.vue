<script setup lang="ts">
import { Head, router, usePage } from '@inertiajs/vue3';
import { computed, ref, watch } from 'vue';

import AdminLayout from '../../components/AdminLayout.vue';
import { changeSummary, formatTime } from '../../logic';
import type { Plan } from '../../types';

interface Upload {
    id: number;
    by: string;
    at: string;
    changes: Record<'tracks' | 'topics' | 'missions', { added: number; updated: number } | undefined> | null;
}
interface Outcome {
    applied: boolean;
    plan?: Plan;
    errors: string[];
}

defineProps<{ version: string; modes: string[]; history: Upload[] }>();
const page = usePage();

const text = ref('');
const busy = ref(false);
const outcome = ref<Outcome | null>(null);
const rejected = ref<string[]>([]);
// The exact text that passed validation, and the curriculum version it was checked against.
const checked = ref<{ text: string; base: string } | null>(null);
const canApply = computed(() => checked.value !== null && checked.value.text === text.value);
watch(text, () => {
    if (checked.value && checked.value.text !== text.value) checked.value = null;
});

async function pick(event: Event) {
    const file = (event.target as HTMLInputElement).files?.[0];
    if (!file) return;
    outcome.value = null;
    checked.value = null;
    if (file.size > 5 * 1024 * 1024) {
        rejected.value = ['That file is larger than 5 MB.'];
        return;
    }
    rejected.value = [];
    text.value = await file.text();
}

function submit(apply: boolean) {
    rejected.value = [];
    outcome.value = null;
    if (!text.value.trim()) {
        rejected.value = ['Choose a JSON file or paste JSON first.'];
        return;
    }
    const sent = text.value;
    router.post(
        '/admin/curriculum',
        { json: sent, apply, base: apply ? (checked.value?.base ?? '') : '' },
        {
            preserveState: true,
            preserveScroll: true,
            onStart: () => (busy.value = true),
            onFinish: () => (busy.value = false),
            onSuccess: () => {
                const result = page.flash.upload as Outcome | undefined;
                if (!result) return;
                if (result.errors.length) {
                    rejected.value = result.errors;
                    checked.value = null;
                    return;
                }
                outcome.value = result;
                if (result.applied) {
                    text.value = '';
                    checked.value = null;
                } else {
                    checked.value = { text: sent, base: result.plan?.version ?? '' };
                }
            },
        },
    );
}
</script>

<template>
    <Head title="Curriculum" />
    <AdminLayout tab="curriculum">
        <div class="panel">
            <h2>Add or update learning content</h2>
            <p>
                Upload a JSON file to add a new track, add topics to a track, or add missions to a topic. Nothing is
                ever deleted, and learners' progress is kept. You can validate first; nothing changes until you apply.
            </p>
            <p class="hint">
                <strong>The first option of every question is the correct answer.</strong> The player shuffles the order
                for learners.
            </p>
            <pre class="format">
{
  "tracks": [{ "id": "security", "name": "Security", "description": "…", "accent": "#f2b84b",
               "topics": [{ "id": "authn", "label": "Authentication" }] }],
  "missions": [{ "track": "security", "topic": "authn", "mode": 0, "title": "…", "brief": "…",
                 "questions": [{ "prompt": "…", "example": "…",
                                "options": [{ "label": "correct", "feedback": "…" }, { "label": "…", "feedback": "…" }] }] }]
}</pre>
            <p>
                To add to an existing track or topic, name it by its id. Levels:
                {{ modes.map((m, i) => i + ' = ' + m).join(', ') }}.
            </p>
            <div class="buttons">
                <a class="quiet linkbutton" href="/admin/curriculum/example" download>Download an example</a>
                <a class="quiet linkbutton" href="/admin/curriculum/export" download>Download the current curriculum</a>
            </div>
        </div>
        <div class="panel">
            <label class="filter">JSON file <input type="file" accept=".json,application/json" @change="pick" /></label>
            <label class="stacked"
                >…or paste JSON
                <textarea
                    v-model="text"
                    rows="12"
                    spellcheck="false"
                    class="field code"
                    aria-label="Curriculum JSON"
                ></textarea>
            </label>
            <div class="buttons">
                <button type="button" class="quiet" :disabled="busy" @click="submit(false)">Validate</button>
                <button
                    type="button"
                    class="primary"
                    :disabled="busy || !canApply"
                    :title="canApply ? '' : 'Validate this exact JSON first'"
                    @click="submit(true)"
                >
                    Apply
                </button>
            </div>
            <div v-if="rejected.length" class="rejected" role="alert">
                <strong>This upload was rejected, nothing was changed.</strong>
                <ul>
                    <li v-for="(e, i) in rejected" :key="i">{{ e }}</li>
                </ul>
            </div>
            <div v-if="outcome?.plan" class="accepted" role="status">
                <strong>{{
                    outcome.applied
                        ? 'Applied. Learners see the new content now.'
                        : 'Looks good. Nothing has been changed yet.'
                }}</strong>
                <ul>
                    <li v-for="line in changeSummary(outcome.plan)" :key="line">{{ line }}</li>
                </ul>
                <ul v-if="outcome.plan.warnings?.length" class="warnings">
                    <li v-for="w in outcome.plan.warnings" :key="w">{{ w }}</li>
                </ul>
            </div>
        </div>
        <h2 class="subhead">Upload history</h2>
        <p v-if="!history.length" class="panel">No uploads yet.</p>
        <div class="list">
            <div v-for="h in history" :key="h.id" class="row">
                <span class="name"
                    ><strong>{{ h.by || 'Bundled curriculum' }}</strong><small>{{ formatTime(h.at) }}</small></span
                >
                <span class="score"
                    >{{ h.changes?.tracks?.added ?? 0 }} tracks · {{ h.changes?.topics?.added ?? 0 }} topics ·
                    {{ h.changes?.missions?.added ?? 0 }} new / {{ h.changes?.missions?.updated ?? 0 }} updated
                    missions</span
                >
            </div>
        </div>
    </AdminLayout>
</template>

<style scoped>
.code {
    width: 100%;
    font: 0.82rem/1.5 var(--mono);
    margin-top: 8px;
}
.stacked {
    display: block;
    margin-top: 16px;
    color: var(--muted);
    font-size: 0.9rem;
}
.format {
    background: #f0f3f8;
    border-radius: 8px;
    padding: 14px;
    overflow: auto;
    font: 0.78rem/1.5 var(--mono);
    margin: 12px 0;
}
.hint {
    margin-bottom: 6px;
}
.linkbutton {
    text-decoration: none;
    color: inherit;
    display: inline-block;
}
.rejected,
.accepted {
    margin-top: 16px;
    padding: 14px 16px;
    border-radius: 8px;
    line-height: 1.5;
}
.rejected {
    background: #fff0eb;
    border: 1px solid #b46a53;
}
.accepted {
    background: #e5f5ee;
    border: 1px solid #438773;
}
.rejected ul,
.accepted ul {
    margin: 8px 0 0;
    padding-left: 20px;
}
.warnings {
    color: #7a5a1a;
}
</style>
