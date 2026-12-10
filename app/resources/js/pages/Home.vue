<script setup lang="ts">
defineProps<{ name: string }>();
</script>

<template>
    <main>
        <h1>{{ name }}</h1>
        <p class="intro">The Laravel Go edition is running. Missions arrive in the next steps.</p>
    </main>
</template>
