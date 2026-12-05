import assert from 'node:assert/strict';
import { test } from 'node:test';

import { InputAction } from '../src/io/inputAction.js';
import { EventType, InputEvent, MouseButton } from '../src/platform/inputEvents.js';
import { computeLayout, Orientation, toRenderCoords } from '../src/platform/layout.js';
import { LONG_PRESS_MS, MovePad, TouchMouse } from '../src/platform/touchInput.js';

const game = { x: 0, y: 0, w: 320, h: 240 };

function inside(inner: { x: number; y: number; w: number; h: number }, outer: { w: number; h: number }): boolean {
    return inner.x >= 0 && inner.y >= 0 && inner.x + inner.w <= outer.w + 0.001 && inner.y + inner.h <= outer.h + 0.001;
}

function overlaps(a: { x: number; y: number; w: number; h: number }, b: { x: number; y: number; w: number; h: number }): boolean {
    return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

test('Portrait puts the controls below the game', () => {
    const screen = { w: 390, h: 844 };
    const layout = computeLayout(screen.w, screen.h);
    assert.equal(layout.orientation, Orientation.PORTRAIT);
    assert.equal(layout.game.w, 390);
    assert.equal(layout.game.h, 292.5);
    for (const rect of [layout.game, layout.movePad, layout.actions])
        assert.ok(inside(rect, screen));
    assert.ok(layout.movePad.y >= layout.game.y + layout.game.h);
    assert.ok(layout.actions.y >= layout.game.y + layout.game.h);
    assert.ok(!overlaps(layout.movePad, layout.actions));
});

test('Landscape puts the controls beside the game', () => {
    const screen = { w: 844, h: 390 };
    const layout = computeLayout(screen.w, screen.h);
    assert.equal(layout.orientation, Orientation.LANDSCAPE);
    assert.equal(layout.game.h, 390);
    for (const rect of [layout.game, layout.movePad, layout.actions])
        assert.ok(inside(rect, screen));
    assert.ok(!overlaps(layout.movePad, layout.game));
    assert.ok(!overlaps(layout.actions, layout.game));
});

test('Landscape on a 4:3 tablet overlays the controls on the game', () => {
    const screen = { w: 1024, h: 768 };
    const layout = computeLayout(screen.w, screen.h);
    assert.equal(layout.orientation, Orientation.LANDSCAPE);
    for (const rect of [layout.game, layout.movePad, layout.actions])
        assert.ok(inside(rect, screen));
    assert.ok(!overlaps(layout.movePad, layout.actions));
});

test('Touch coordinates scale to 640x480', () => {
    assert.deepEqual(toRenderCoords(game, 160, 120), { x: 320, y: 240 });
    assert.deepEqual(toRenderCoords(game, -10, 500), { x: 0, y: 479 });
});

test('A tap is a left click, like on Android', () => {
    const events: InputEvent[] = [];
    const mouse = new TouchMouse(e => events.push(e), () => game);
    mouse.pointerDown(1, 10, 20);
    mouse.pointerUp(1, 10, 20);
    const clicks = events.filter(e => e.type !== EventType.MOUSE_MOVE);
    assert.deepEqual(clicks.map(e => [e.type, 'button' in e && e.button]), [
        [EventType.MOUSE_BUTTON_PRESS, MouseButton.LEFT],
        [EventType.MOUSE_BUTTON_RELEASE, MouseButton.LEFT],
    ]);
});

test('A second finger does not move the mouse', () => {
    const events: InputEvent[] = [];
    const mouse = new TouchMouse(e => events.push(e), () => game);
    mouse.pointerDown(1, 10, 20);
    const count = events.length;
    mouse.pointerDown(2, 100, 100);
    mouse.pointerMove(2, 120, 120);
    mouse.pointerUp(2, 120, 120);
    assert.equal(events.length, count);
    mouse.pointerUp(1, 10, 20);
});

test('A long press becomes a right click', async () => {
    const events: InputEvent[] = [];
    const mouse = new TouchMouse(e => events.push(e), () => game);
    mouse.pointerDown(1, 50, 50);
    await new Promise(resolve => setTimeout(resolve, LONG_PRESS_MS + 50));
    mouse.pointerUp(1, 50, 50);
    const clicks = events.filter(e => e.type !== EventType.MOUSE_MOVE).map(e => [e.type, 'button' in e && e.button]);
    assert.deepEqual(clicks, [
        [EventType.MOUSE_BUTTON_PRESS, MouseButton.LEFT],
        [EventType.MOUSE_BUTTON_RELEASE, MouseButton.LEFT],
        [EventType.MOUSE_BUTTON_PRESS, MouseButton.RIGHT],
        [EventType.MOUSE_BUTTON_RELEASE, MouseButton.RIGHT],
    ]);
});

test('Dragging cancels the long press', async () => {
    const events: InputEvent[] = [];
    const mouse = new TouchMouse(e => events.push(e), () => game);
    mouse.pointerDown(1, 50, 50);
    mouse.pointerMove(1, 100, 50);
    await new Promise(resolve => setTimeout(resolve, LONG_PRESS_MS + 50));
    mouse.pointerUp(1, 100, 50);
    assert.ok(!events.some(e => 'button' in e && e.button === MouseButton.RIGHT));
});

test('Movement pad presses and releases the arrow-key actions', () => {
    const events: InputEvent[] = [];
    const pad = new MovePad(e => events.push(e), () => ({ x: 0, y: 0, w: 100, h: 100 }));
    pad.pointerDown(1, 50, 0); // Straight up.
    assert.deepEqual([...pad.held], [InputAction.MOVE_FORWARD]);
    pad.pointerMove(1, 100, 0); // Up and right.
    assert.deepEqual(new Set(pad.held), new Set([InputAction.MOVE_FORWARD, InputAction.TURN_RIGHT]));
    pad.pointerMove(1, 50, 50); // Center, inside the dead zone.
    assert.equal(pad.held.size, 0);
    pad.pointerMove(1, 50, 100);
    pad.pointerUp(1);
    assert.deepEqual(events.map(e => [e.type, 'action' in e && e.action]), [
        [EventType.ACTION_PRESS, InputAction.MOVE_FORWARD],
        [EventType.ACTION_PRESS, InputAction.TURN_RIGHT],
        [EventType.ACTION_RELEASE, InputAction.MOVE_FORWARD],
        [EventType.ACTION_RELEASE, InputAction.TURN_RIGHT],
        [EventType.ACTION_PRESS, InputAction.MOVE_BACKWARDS],
        [EventType.ACTION_RELEASE, InputAction.MOVE_BACKWARDS],
    ]);
});
