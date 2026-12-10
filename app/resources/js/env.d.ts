/// <reference types="vite/client" />

declare module '*.vue' {
    import type { DefineComponent } from 'vue';
    const component: DefineComponent<object, object, unknown>;
    export default component;
}

interface Window {
    /** Draws a track's isometric sprite; defined by public/art.js. */
    drawSprite?: (canvas: HTMLCanvasElement, type: string, accent: string | null) => void;
}
