<script setup lang="ts">
defineProps<{ error: { status: number; message: string } }>();
</script>

<template>
    <main>
        <p class="tag">Error {{ error.status }}</p>
        <h1>{{ error.message }}</h1>
        <p class="intro"><a href="/">Back to mission control</a></p>
    </main>
</template>
