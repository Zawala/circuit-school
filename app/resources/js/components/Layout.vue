<script setup lang="ts">
import { Link, router, usePage } from '@inertiajs/vue3';
import { computed } from 'vue';

import type { SharedProps } from '../types';

defineProps<{ section: 'home' | 'progress' | 'admin' }>();

const page = usePage<SharedProps>();
const user = computed(() => page.props.auth.user);
const notice = computed(() => {
    const value = page.flash.notice;
    return typeof value === 'string' ? value : '';
});
</script>

<template>
    <header>
        <div class="bar">
            <Link class="brand" href="/"><span class="brand-glyph" aria-hidden="true">⌁</span>Circuit School</Link>
            <nav aria-label="Main">
                <Link
                    href="/"
                    :class="{ active: section === 'home' }"
                    :aria-current="section === 'home' ? 'page' : undefined"
                >
                    Mission control
                </Link>
                <Link
                    v-if="user"
                    href="/progress"
                    :class="{ active: section === 'progress' }"
                    :aria-current="section === 'progress' ? 'page' : undefined"
                    >My progress</Link
                >
                <a v-else href="/progress">My progress</a>
                <Link
                    v-if="user?.role === 'admin'"
                    href="/admin"
                    :class="{ active: section === 'admin' }"
                    :aria-current="section === 'admin' ? 'page' : undefined"
                    >Admin</Link
                >
            </nav>
            <span id="save" role="status">
                <template v-if="user">
                    {{ user.name || user.email }} ·
                    <button type="button" @click="router.post('/logout')">Sign out</button>
                </template>
                <a v-else href="/login">Sign in with Google</a>
            </span>
        </div>
    </header>
    <main>
        <p v-if="notice" class="panel" role="status">{{ notice }}</p>
        <slot />
    </main>
</template>

<style>
/* The stylesheet came from a button-based app; links that play the same roles get the same look. */
.brand,
nav a {
    text-decoration: none;
}
nav a {
    position: relative;
    color: #c9cedc;
    font-size: 0.92rem;
    padding: 0 2px;
    display: flex;
    align-items: center;
}
nav a.active {
    color: white;
}
nav a.active:after {
    content: '';
    position: absolute;
    bottom: 9px;
    height: 2px;
    background: var(--mint);
    left: 2px;
    right: 2px;
}
a.row,
a.quiet,
a.primary,
a.action {
    color: inherit;
    text-decoration: none;
}
a.row {
    display: flex;
    box-sizing: border-box;
}
a.quiet,
a.primary {
    display: inline-block;
}
@media (max-width: 680px) {
    nav a {
        padding: 11px 0;
    }
    nav a.active:after {
        bottom: 3px;
    }
}
#save a,
#save button {
    color: inherit;
    font: inherit;
}
#save button {
    background: none;
    border: 0;
    padding: 0;
    text-decoration: underline;
    cursor: pointer;
}
/* Tracks added by an admin bring an accent color; the two original tracks keep the stylesheet colors. */
.track.custom {
    background: color-mix(in srgb, var(--accent) 14%, #1e2733);
    border-color: color-mix(in srgb, var(--accent) 30%, #1e2733);
}
.switch button[style*='--dot']:before {
    background: var(--dot) !important;
}
</style>
