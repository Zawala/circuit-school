import { nextTick } from 'vue';

// Moves keyboard focus to the new content after each step, like the standalone edition does.
export async function focusMain() {
    await nextTick();
    const target =
        document.querySelector<HTMLElement>('main .feedback') ?? document.querySelector<HTMLElement>('main h1');
    if (target) {
        target.tabIndex = -1;
        target.focus();
    }
}
