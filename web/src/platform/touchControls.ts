import { InputAction } from '../io/inputAction.js';
import { EventType, InputEventHandler } from './inputEvents.js';
import { Layout, Rect } from './layout.js';
import { MovePad, TouchMouse } from './touchInput.js';

interface ActionButton {
    label: string;
    action: InputAction;
}

/** Buttons shown next to the movement pad, the actions a player reaches for most in the first-person view. */
const PRIMARY_ACTIONS: ActionButton[] = [
    { label: 'Use', action: InputAction.INTERACT },
    { label: 'Attack', action: InputAction.ATTACK },
    { label: 'Cast', action: InputAction.QUICK_CAST },
    { label: 'Jump', action: InputAction.JUMP },
    { label: '◀ Step', action: InputAction.STRAFE_LEFT },
    { label: 'Step ▶', action: InputAction.STRAFE_RIGHT },
];

/** Buttons behind the "More" toggle. */
const SECONDARY_ACTIONS: ActionButton[] = [
    { label: 'Esc', action: InputAction.ESCAPE },
    { label: 'Turn-based', action: InputAction.TOGGLE_TURN_BASED },
    { label: 'Pass', action: InputAction.PASS },
    { label: 'Next char', action: InputAction.NEXT_CHAR },
    { label: 'Spellbook', action: InputAction.OPEN_SPELLBOOK },
    { label: 'Quests', action: InputAction.OPEN_QUESTS },
    { label: 'Notes', action: InputAction.OPEN_AUTONOTES },
    { label: 'Map', action: InputAction.OPEN_MAP },
    { label: 'Calendar', action: InputAction.OPEN_CALENDAR },
    { label: 'Rest', action: InputAction.REST },
    { label: 'Look up', action: InputAction.LOOK_UP },
    { label: 'Look down', action: InputAction.LOOK_DOWN },
    { label: 'Center', action: InputAction.CENTER_VIEW },
    { label: 'Fly up', action: InputAction.FLY_UP },
    { label: 'Fly down', action: InputAction.FLY_DOWN },
    { label: 'Land', action: InputAction.FLY_LAND },
    { label: 'Run', action: InputAction.TOGGLE_ALWAYS_RUN },
    { label: 'Yell', action: InputAction.YELL },
    { label: 'Save', action: InputAction.QUICK_SAVE },
];

function place(element: HTMLElement, rect: Rect): void {
    element.style.left = `${rect.x}px`;
    element.style.top = `${rect.y}px`;
    element.style.width = `${rect.w}px`;
    element.style.height = `${rect.h}px`;
}

/**
 * On-screen controls. Touches on the game surface go through `TouchMouse`, the movement pad drives `MovePad`, and each
 * button presses its action while a finger is on it, so several controls work at once with multi-touch.
 */
export class TouchControls {
    private readonly _pad: HTMLElement;
    private readonly _knob: HTMLElement;
    private readonly _actions: HTMLElement;
    private readonly _more: HTMLElement;
    private _layout: Layout | null = null;
    private readonly _mouse: TouchMouse;
    private readonly _movePad: MovePad;

    constructor(root: HTMLElement, private readonly _surface: HTMLElement, private readonly _handler: InputEventHandler) {
        this._mouse = new TouchMouse(_handler, () => this._layout!.game);
        this._movePad = new MovePad(_handler, () => this._layout!.movePad);

        this._pad = div('move-pad');
        this._knob = div('move-knob');
        this._pad.append(this._knob);
        this._actions = div('action-grid');
        this._more = div('more-panel hidden');

        for (const a of PRIMARY_ACTIONS)
            this._actions.append(this.actionButton(a));
        const moreToggle = document.createElement('button');
        moreToggle.className = 'action more-toggle';
        moreToggle.textContent = 'More';
        moreToggle.addEventListener('click', () => this._more.classList.toggle('hidden'));
        this._actions.append(moreToggle);
        for (const a of SECONDARY_ACTIONS)
            this._more.append(this.actionButton(a));

        root.append(this._pad, this._actions, this._more);
        this.bindSurface();
        this.bindPad();
    }

    applyLayout(layout: Layout): void {
        this._layout = layout;
        place(this._pad, layout.movePad);
        place(this._actions, layout.actions);
        place(this._more, layout.game);
    }

    private bindSurface(): void {
        const s = this._surface;
        s.addEventListener('pointerdown', e => {
            s.setPointerCapture(e.pointerId);
            this._mouse.pointerDown(e.pointerId, e.clientX, e.clientY);
            e.preventDefault();
        });
        s.addEventListener('pointermove', e => this._mouse.pointerMove(e.pointerId, e.clientX, e.clientY));
        const up = (e: PointerEvent): void => this._mouse.pointerUp(e.pointerId, e.clientX, e.clientY);
        s.addEventListener('pointerup', up);
        s.addEventListener('pointercancel', up);
        s.addEventListener('contextmenu', e => e.preventDefault());
    }

    private bindPad(): void {
        const moveKnob = (offset: { dx: number; dy: number } | null): void => {
            if (!offset)
                return;
            const r = this._layout!.movePad;
            const radius = Math.min(r.w, r.h) / 2;
            this._knob.style.transform = `translate(calc(-50% + ${offset.dx * radius * 0.6}px), calc(-50% + ${offset.dy * radius * 0.6}px))`;
        };
        this._pad.addEventListener('pointerdown', e => {
            this._pad.setPointerCapture(e.pointerId);
            moveKnob(this._movePad.pointerDown(e.pointerId, e.clientX, e.clientY));
            e.preventDefault();
        });
        this._pad.addEventListener('pointermove', e => moveKnob(this._movePad.pointerMove(e.pointerId, e.clientX, e.clientY)));
        const up = (e: PointerEvent): void => {
            if (this._movePad.pointerUp(e.pointerId))
                moveKnob({ dx: 0, dy: 0 });
        };
        this._pad.addEventListener('pointerup', up);
        this._pad.addEventListener('pointercancel', up);
    }

    private actionButton(a: ActionButton): HTMLButtonElement {
        const button = document.createElement('button');
        button.className = 'action';
        button.textContent = a.label;
        let pointer: number | null = null;
        button.addEventListener('pointerdown', e => {
            if (pointer !== null)
                return;
            pointer = e.pointerId;
            button.setPointerCapture(e.pointerId);
            button.classList.add('pressed');
            navigator.vibrate?.(10);
            this._handler({ type: EventType.ACTION_PRESS, action: a.action });
            e.preventDefault();
        });
        const up = (e: PointerEvent): void => {
            if (e.pointerId !== pointer)
                return;
            pointer = null;
            button.classList.remove('pressed');
            this._handler({ type: EventType.ACTION_RELEASE, action: a.action });
        };
        button.addEventListener('pointerup', up);
        button.addEventListener('pointercancel', up);
        return button;
    }
}

function div(className: string): HTMLDivElement {
    const result = document.createElement('div');
    result.className = className;
    return result;
}
