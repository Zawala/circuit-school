<script setup lang="ts">
import { Link, router, usePage } from '@inertiajs/vue3';
import { computed } from 'vue';

import type { SharedProps } from '../types';

const page = usePage<SharedProps>();
const user = computed(() => page.props.auth.user);
const notice = computed(() => {
    const value = page.flash.notice;
    return typeof value === 'string' ? value : '';
});
</script>

<template>
    <main>
        <h1>{{ page.props.name }}</h1>
        <p v-if="notice" class="panel" role="status">{{ notice }}</p>
        <template v-if="user">
            <p class="intro">Signed in as {{ user.name }} ({{ user.email }}). Missions arrive in the next step.</p>
            <div class="buttons">
                <Link v-if="user.role === 'admin'" href="/admin" class="action">Admin</Link>
                <button class="quiet" type="button" @click="router.post('/logout')">Sign out</button>
            </div>
        </template>
        <template v-else>
            <p class="intro">Sign in with Google to save your progress across devices.</p>
            <a href="/login" class="primary">Sign in with Google</a>
        </template>
    </main>
</template>
