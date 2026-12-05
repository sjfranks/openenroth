import { Renderer } from '../engine/renderer.js';
import { InputEvent } from '../platform/inputEvents.js';

/** A full-screen state of the game, the counterpart of a top-level `GUIWindow`. */
export interface Screen {
    update(renderer: Renderer, mouse: { x: number; y: number }): void;
    handleEvent(event: InputEvent): void;
}

/** Rectangular hit area in render coordinates, the counterpart of `GUIButton`. */
export class Button {
    constructor(readonly x: number, readonly y: number, readonly w: number, readonly h: number, readonly onClick: () => void) {}

    contains(px: number, py: number): boolean {
        return px >= this.x && px < this.x + this.w && py >= this.y && py < this.y + this.h;
    }
}
