import { InputAction } from '../io/inputAction.js';
import { EventType, InputEventHandler, MouseButton } from './inputEvents.js';
import { Rect, toRenderCoords } from './layout.js';

/** How long a finger has to stay down on the game surface to become a right click. */
export const LONG_PRESS_MS = 500;

/** How far a finger can move, in render pixels, before a press stops counting as a long press. */
export const LONG_PRESS_SLOP = 8;

/**
 * Translates touches on the game surface into mouse events, like `SdlEventLoop::dispatchTouchFingerEvent` does on
 * Android: a finger down is a left button press, a finger up is a release, and finger motion moves the mouse.
 *
 * Only the first finger drives the mouse, the game has a single cursor. Since a phone has no right button, a finger
 * that stays down for `LONG_PRESS_MS` without moving releases the left button and presses the right one, which brings
 * up the info popups.
 */
export class TouchMouse {
    private _pointerId: number | null = null;
    private _button = MouseButton.NONE;
    private _downAt = { x: 0, y: 0 };
    private _timer: ReturnType<typeof setTimeout> | null = null;

    constructor(private readonly _handler: InputEventHandler, private readonly _game: () => Rect) {}

    pointerDown(pointerId: number, clientX: number, clientY: number): void {
        if (this._pointerId !== null)
            return;
        this._pointerId = pointerId;
        const pos = toRenderCoords(this._game(), clientX, clientY);
        this._downAt = pos;
        this.emit(EventType.MOUSE_MOVE, pos, MouseButton.NONE);
        this.press(MouseButton.LEFT, pos);
        this._timer = setTimeout(() => this.longPress(), LONG_PRESS_MS);
    }

    pointerMove(pointerId: number, clientX: number, clientY: number): void {
        if (pointerId !== this._pointerId)
            return;
        const pos = toRenderCoords(this._game(), clientX, clientY);
        if (Math.abs(pos.x - this._downAt.x) > LONG_PRESS_SLOP || Math.abs(pos.y - this._downAt.y) > LONG_PRESS_SLOP)
            this.cancelTimer();
        this.emit(EventType.MOUSE_MOVE, pos, MouseButton.NONE);
    }

    pointerUp(pointerId: number, clientX: number, clientY: number): void {
        if (pointerId !== this._pointerId)
            return;
        this.cancelTimer();
        this.release(toRenderCoords(this._game(), clientX, clientY));
        this._pointerId = null;
    }

    private longPress(): void {
        this._timer = null;
        this.release(this._downAt);
        this.press(MouseButton.RIGHT, this._downAt);
    }

    private press(button: MouseButton, pos: { x: number; y: number }): void {
        this._button = button;
        this.emit(EventType.MOUSE_BUTTON_PRESS, pos, button);
    }

    private release(pos: { x: number; y: number }): void {
        const button = this._button;
        this._button = MouseButton.NONE;
        this.emit(EventType.MOUSE_BUTTON_RELEASE, pos, button);
    }

    private cancelTimer(): void {
        if (this._timer !== null)
            clearTimeout(this._timer);
        this._timer = null;
    }

    private emit(type: EventType.MOUSE_BUTTON_PRESS | EventType.MOUSE_BUTTON_RELEASE | EventType.MOUSE_MOVE,
                 pos: { x: number; y: number }, button: MouseButton): void {
        const buttons = new Set<MouseButton>();
        if (this._button !== MouseButton.NONE)
            buttons.add(this._button);
        this._handler({ type, x: pos.x, y: pos.y, button, buttons });
    }
}

/** Dead zone of the movement pad, as a fraction of its radius. */
export const MOVE_PAD_DEAD_ZONE = 0.3;

/**
 * Virtual movement pad. The vertical axis moves forward and back, and the horizontal axis turns, the same split the
 * arrow keys have. Holding actions are pressed and released as the finger crosses the dead zone, so the engine sees
 * the same stream it would get from the keyboard.
 */
export class MovePad {
    private _pointerId: number | null = null;
    private _held = new Set<InputAction>();

    constructor(private readonly _handler: InputEventHandler, private readonly _rect: () => Rect) {}

    get held(): ReadonlySet<InputAction> {
        return this._held;
    }

    /** @return                         Knob offset from the center, each axis in `[-1, 1]`. */
    pointerDown(pointerId: number, clientX: number, clientY: number): { dx: number; dy: number } {
        if (this._pointerId !== null)
            return { dx: 0, dy: 0 };
        this._pointerId = pointerId;
        return this.update(clientX, clientY);
    }

    pointerMove(pointerId: number, clientX: number, clientY: number): { dx: number; dy: number } | null {
        if (pointerId !== this._pointerId)
            return null;
        return this.update(clientX, clientY);
    }

    pointerUp(pointerId: number): boolean {
        if (pointerId !== this._pointerId)
            return false;
        this._pointerId = null;
        this.setHeld(new Set());
        return true;
    }

    private update(clientX: number, clientY: number): { dx: number; dy: number } {
        const r = this._rect();
        const radius = Math.min(r.w, r.h) / 2;
        let dx = (clientX - (r.x + r.w / 2)) / radius;
        let dy = (clientY - (r.y + r.h / 2)) / radius;
        const len = Math.hypot(dx, dy);
        if (len > 1) {
            dx /= len;
            dy /= len;
        }

        const next = new Set<InputAction>();
        if (dy < -MOVE_PAD_DEAD_ZONE)
            next.add(InputAction.MOVE_FORWARD);
        if (dy > MOVE_PAD_DEAD_ZONE)
            next.add(InputAction.MOVE_BACKWARDS);
        if (dx < -MOVE_PAD_DEAD_ZONE)
            next.add(InputAction.TURN_LEFT);
        if (dx > MOVE_PAD_DEAD_ZONE)
            next.add(InputAction.TURN_RIGHT);
        this.setHeld(next);
        return { dx, dy };
    }

    private setHeld(next: Set<InputAction>): void {
        for (const action of this._held)
            if (!next.has(action))
                this._handler({ type: EventType.ACTION_RELEASE, action });
        for (const action of next)
            if (!this._held.has(action))
                this._handler({ type: EventType.ACTION_PRESS, action });
        this._held = next;
    }
}
