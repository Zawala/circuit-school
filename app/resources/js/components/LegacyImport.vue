<script setup lang="ts">
import { router, usePage } from '@inertiajs/vue3';
import { computed, onMounted, ref } from 'vue';

import { LEGACY_KEY, readLegacySave, type LegacySave } from '../logic';
import type { Progress, SharedProps } from '../types';

const props = defineProps<{ progress: Progress[] }>();
const page = usePage<SharedProps>();

const legacy = ref<LegacySave | null>(null);
const hidden = ref(false);
const busy = ref(false);
const show = computed(() => legacy.value && !hidden.value && page.props.auth.user && !props.progress.length);

// The standalone edition kept progress in localStorage; offer it once to accounts that have none yet.
onMounted(() => {
    legacy.value = readLegacySave(localStorage);
});

function importSave() {
    if (!legacy.value) return;
    router.post(
        '/progress/import',
        { ...legacy.value },
        {
            preserveScroll: true,
            onStart: () => (busy.value = true),
            onFinish: () => (busy.value = false),
            onSuccess: () => {
                localStorage.removeItem(LEGACY_KEY);
                legacy.value = null;
            },
        },
    );
}
</script>

<template>
    <section v-if="show" class="panel" aria-labelledby="import-title">
        <h2 id="import-title">Bring your progress along</h2>
        <p>
            This browser holds progress from the standalone version of Circuit School. Import it into your account to
            keep your scores and missed questions.
        </p>
        <div class="buttons">
            <button type="button" class="primary" :disabled="busy" @click="importSave">Import progress</button>
            <button type="button" class="quiet" @click="hidden = true">Not now</button>
        </div>
    </section>
</template>
