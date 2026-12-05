export const RENDER_WIDTH = 640;
export const RENDER_HEIGHT = 480;

export enum Orientation {
    PORTRAIT = 'portrait',
    LANDSCAPE = 'landscape',
}

export interface Rect {
    x: number;
    y: number;
    w: number;
    h: number;
}

export interface Layout {
    orientation: Orientation;
    /** Where the 640x480 render surface goes, in CSS pixels. */
    game: Rect;
    /** Where the movement pad goes, in CSS pixels. */
    movePad: Rect;
    /** Where the action buttons go, in CSS pixels. */
    actions: Rect;
}

/**
 * Lays the render surface and the touch controls out on a viewport.
 *
 * In portrait the game fills the width at the top and the controls take the space below it. In landscape the game
 * fills the height in the middle, with the movement pad on the left and the action buttons on the right. When the
 * sides are too narrow for the controls, they overlay the bottom corners of the game instead.
 *
 * @param width                         Viewport width, in CSS pixels.
 * @param height                        Viewport height, in CSS pixels.
 * @param safe                          Safe area insets, in CSS pixels.
 * @return                              Layout of the game surface and the controls.
 */
export function computeLayout(width: number, height: number, safe = { top: 0, right: 0, bottom: 0, left: 0 }): Layout {
    const x0 = safe.left;
    const y0 = safe.top;
    const w = Math.max(0, width - safe.left - safe.right);
    const h = Math.max(0, height - safe.top - safe.bottom);
    const aspect = RENDER_WIDTH / RENDER_HEIGHT;

    if (h > w) {
        const gameW = Math.min(w, h * 0.6 * aspect);
        const gameH = gameW / aspect;
        const game = { x: x0 + (w - gameW) / 2, y: y0, w: gameW, h: gameH };
        const controlsY = y0 + gameH;
        const controlsH = h - gameH;
        const padSize = Math.min(w / 2, controlsH) * 0.9;
        return {
            orientation: Orientation.PORTRAIT,
            game,
            movePad: { x: x0 + w * 0.04, y: controlsY + (controlsH - padSize) / 2, w: padSize, h: padSize },
            actions: { x: x0 + w * 0.52, y: controlsY + (controlsH - padSize) / 2, w: w * 0.44, h: padSize },
        };
    }

    const gameH = Math.min(h, w / aspect);
    const gameW = gameH * aspect;
    const game = { x: x0 + (w - gameW) / 2, y: y0 + (h - gameH) / 2, w: gameW, h: gameH };
    const side = (w - gameW) / 2;
    const sideFits = side >= h * 0.3;
    const padSize = sideFits ? Math.min(h * 0.45, side * 0.9) : Math.min(h * 0.4, w * 0.25);
    const actionsW = sideFits ? side * 0.9 : padSize;
    return {
        orientation: Orientation.LANDSCAPE,
        game,
        movePad: sideFits
            ? { x: x0 + (side - padSize) / 2, y: y0 + h - padSize - h * 0.05, w: padSize, h: padSize }
            : { x: x0 + h * 0.03, y: y0 + h - padSize - h * 0.03, w: padSize, h: padSize },
        actions: sideFits
            ? { x: x0 + w - side + (side - actionsW) / 2, y: y0 + h - padSize - h * 0.05, w: actionsW, h: padSize }
            : { x: x0 + w - actionsW - h * 0.03, y: y0 + h - padSize - h * 0.03, w: actionsW, h: padSize },
    };
}

/**
 * Maps a point in CSS pixels to render coordinates, the way `SdlEventLoop::dispatchTouchFingerEvent` scales the
 * normalized finger position by the window size.
 *
 * @param game                          Rect of the render surface, in CSS pixels.
 * @param clientX                       Point x, in CSS pixels.
 * @param clientY                       Point y, in CSS pixels.
 * @return                              Point in render coordinates, clamped to the render surface.
 */
export function toRenderCoords(game: Rect, clientX: number, clientY: number): { x: number; y: number } {
    const nx = (clientX - game.x) / game.w;
    const ny = (clientY - game.y) / game.h;
    return {
        x: Math.min(RENDER_WIDTH - 1, Math.max(0, Math.floor(nx * RENDER_WIDTH))),
        y: Math.min(RENDER_HEIGHT - 1, Math.max(0, Math.floor(ny * RENDER_HEIGHT))),
    };
}
