<script setup lang="ts">
import { Head, Link, router } from '@inertiajs/vue3';
import { ref, watch } from 'vue';

import AdminLayout from '../../components/AdminLayout.vue';
import { formatTime } from '../../logic';
import type { TrackProgress } from '../../types';

interface Learner {
    id: number;
    name: string;
    email: string;
    role: string;
    started: number;
    tracks: TrackProgress[];
    lastActive: string | null;
}

const props = defineProps<{
    q: string;
    learners: { data: Learner[]; total: number; prev_page_url: string | null; next_page_url: string | null };
}>();

const query = ref(props.q);
let timer: ReturnType<typeof setTimeout> | undefined;
watch(query, (value) => {
    clearTimeout(timer);
    timer = setTimeout(() => {
        router.get('/admin/learners', value ? { q: value } : {}, { preserveState: true, replace: true });
    }, 300);
});
</script>

<template>
    <Head title="Learners" />
    <AdminLayout tab="learners">
        <div class="tools">
            <label class="filter" style="flex: 1"
                >Search <input v-model="query" type="search" placeholder="Name or email" class="field"
            /></label>
            <span class="count">{{ learners.total }} learner{{ learners.total === 1 ? '' : 's' }}</span>
        </div>
        <p v-if="!learners.data.length" class="panel">No learners match.</p>
        <div class="list">
            <Link v-for="u in learners.data" :key="u.id" :href="'/admin/learners/' + u.id" class="row">
                <span class="name"
                    ><strong>{{ u.name || u.email }}<span v-if="u.role === 'admin'" class="badge">admin</span></strong
                    ><small>{{ u.email }} · last active {{ formatTime(u.lastActive) }}</small></span
                >
                <span class="progress"
                    ><span v-for="t in u.tracks" :key="t.id" class="score"
                        >{{ t.name }} {{ t.completed }}/{{ t.total }}</span
                    ></span
                ><span class="chev">›</span>
            </Link>
        </div>
        <div v-if="learners.prev_page_url || learners.next_page_url" class="buttons">
            <Link v-if="learners.prev_page_url" :href="learners.prev_page_url" class="quiet" preserve-scroll
                >Previous</Link
            >
            <Link v-if="learners.next_page_url" :href="learners.next_page_url" class="quiet" preserve-scroll>Next</Link>
        </div>
    </AdminLayout>
</template>

<style scoped>
.progress {
    display: flex;
    gap: 14px;
    flex-wrap: wrap;
    justify-content: flex-end;
}
@media (max-width: 680px) {
    .progress {
        display: none;
    }
}
</style>
