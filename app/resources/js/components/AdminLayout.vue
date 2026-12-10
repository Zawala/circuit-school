<script setup lang="ts">
import { Link } from '@inertiajs/vue3';

import Layout from './Layout.vue';

defineProps<{ tab: 'overview' | 'learners' | 'curriculum' }>();

const tabs = [
    ['overview', 'Overview', '/admin'],
    ['learners', 'Learners', '/admin/learners'],
    ['curriculum', 'Curriculum', '/admin/curriculum'],
] as const;
</script>

<template>
    <Layout section="admin">
        <h1>Administration</h1>
        <p class="intro">See how learners are doing and shape what they learn.</p>
        <nav class="switch admin-tabs" aria-label="Administration">
            <Link
                v-for="[id, label, href] in tabs"
                :key="id"
                :href="href"
                :class="{ on: tab === id }"
                :aria-current="tab === id ? 'page' : undefined"
                >{{ label }}</Link
            >
        </nav>
        <slot />
    </Layout>
</template>

<style>
.admin-tabs {
    margin-bottom: 20px;
}
.admin-tabs a {
    text-decoration: none;
    color: inherit;
    padding: 8px 13px;
    border-radius: 6px;
    font-size: 0.91rem;
    font-weight: 650;
}
.admin-tabs a.on {
    background: white;
    box-shadow: 0 1px 4px #20263822;
}
.badge {
    font: 700 0.68rem var(--mono);
    text-transform: uppercase;
    background: #e5f5ee;
    color: #255f58;
    border: 1px solid #bcdacf;
    border-radius: 4px;
    padding: 2px 6px;
    margin-left: 8px;
    vertical-align: middle;
}
.field {
    font: inherit;
    border: 1px solid var(--line);
    border-radius: 7px;
    padding: 9px 12px;
    background: white;
}
.rail.light {
    background: #e3e8ee;
    margin: 0;
}
.rail.light i {
    background: #428875;
}
</style>
