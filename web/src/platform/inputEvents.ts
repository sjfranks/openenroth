import { InputAction } from '../io/inputAction.js';

/** Counterpart of `PlatformEventType`, limited to what the web port dispatches. */
export enum EventType {
    MOUSE_BUTTON_PRESS,
    MOUSE_BUTTON_RELEASE,
    MOUSE_MOVE,
    ACTION_PRESS,
    ACTION_RELEASE,
}

export enum MouseButton {
    NONE,
    LEFT,
    RIGHT,
}

export interface MouseEvent {
    type: EventType.MOUSE_BUTTON_PRESS | EventType.MOUSE_BUTTON_RELEASE | EventType.MOUSE_MOVE;
    /** Position in render coordinates, `[0, 640) x [0, 480)`. */
    x: number;
    y: number;
    button: MouseButton;
    buttons: Set<MouseButton>;
}

export interface ActionEvent {
    type: EventType.ACTION_PRESS | EventType.ACTION_RELEASE;
    action: InputAction;
}

export type InputEvent = MouseEvent | ActionEvent;

export type InputEventHandler = (event: InputEvent) => void;
