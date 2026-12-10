<script setup lang="ts">
import type { QuestionView } from '../types';

defineProps<{ question: QuestionView; busy: boolean }>();
defineEmits<{ answer: [choice: number] }>();
</script>

<template>
    <h2>{{ question.prompt }}</h2>
    <button
        v-for="(label, i) in question.choices"
        :key="i"
        type="button"
        class="choice"
        :class="{ right: i === question.correct, wrong: i === question.selected && i !== question.correct }"
        :disabled="busy || question.feedback != null"
        @click="$emit('answer', i)"
    >
        <b>{{ String.fromCharCode(65 + i) }}</b>{{ label }}{{ i === question.selected ? ' (your choice)' : '' }}
    </button>
    <section
        v-if="question.feedback && question.selected != null && question.correct != null"
        class="feedback"
        aria-live="polite"
    >
        <h3>{{ question.selected === question.correct ? 'Correct decision' : 'Revisit this decision' }}</h3>
        <p>{{ question.feedback[question.selected] }}</p>
        <template v-if="question.selected !== question.correct">
            <h4>Why the recommended choice works</h4>
            <p><strong>{{ question.choices[question.correct] }}</strong> {{ question.feedback[question.correct] }}</p>
        </template>
        <div class="everyday">
            <h4>Everyday example</h4>
            <p>{{ question.example }}</p>
        </div>
        <details>
            <summary>Compare the other choices</summary>
            <dl>
                <template v-for="(label, i) in question.choices" :key="i">
                    <template v-if="i !== question.correct && i !== question.selected">
                        <dt>{{ label }}</dt>
                        <dd>{{ question.feedback[i] }}</dd>
                    </template>
                </template>
            </dl>
        </details>
    </section>
</template>
