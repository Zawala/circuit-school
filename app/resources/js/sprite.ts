import type { Directive } from 'vue';

import { customAccent } from './logic';
import type { Track } from './types';

// v-sprite draws a track's sprite on a canvas. Tracks added by an admin pass their accent so the sprite is tinted.
export const vSprite: Directive<HTMLCanvasElement, Track> = {
    mounted(canvas, { value }) {
        window.drawSprite?.(canvas, value.id, customAccent(value));
    },
};
