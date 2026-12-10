<script setup lang="ts">
import { Head } from '@inertiajs/vue3';

import AdminLayout from '../../components/AdminLayout.vue';
import { formatTime } from '../../logic';

defineProps<{
    users: number;
    totalMissions: number;
    missions: { id: string; title: string; completed: number; average: number }[];
    recent: { email: string; mission: string; phase: string; best: number; updated: string }[];
}>();
</script>

<template>
    <Head title="Admin" />
    <AdminLayout tab="overview">
        <div class="panel">
            <div class="resultline"><span class="bigscore">{{ users }}</span> learners registered</div>
        </div>
        <h2 class="subhead">Mission completion</h2>
        <p v-if="!missions.length" class="panel">No mission has been completed yet.</p>
        <div class="list">
            <div v-for="m in missions" :key="m.id" class="row">
                <span class="name"
                    ><strong>{{ m.title }}</strong
                    ><small>{{ m.completed }} completed · average best {{ m.average.toFixed(1) }}</small></span
                >
            </div>
        </div>
        <h2 class="subhead">Recent activity</h2>
        <p v-if="!recent.length" class="panel">Nothing yet.</p>
        <div class="list">
            <div v-for="(r, i) in recent" :key="i" class="row">
                <span class="name"
                    ><strong>{{ r.email || 'Unknown learner' }}</strong
                    ><small>{{ r.mission }} · {{ r.phase }} · {{ formatTime(r.updated) }}</small></span
                ><span class="score">{{ r.best >= 0 ? 'Best ' + r.best : '' }}</span>
            </div>
        </div>
    </AdminLayout>
</template>
