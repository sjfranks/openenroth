import { Renderer } from '../engine/renderer.js';
import { RgbaImage } from '../library/image/image.js';
import { InputAction } from '../io/inputAction.js';
import { EventType, InputEvent } from '../platform/inputEvents.js';
import { Screen } from './screen.js';

/** Shows one image, fit into the render surface. A tap or escape closes it. */
export class ImageScreen implements Screen {
    constructor(private readonly _image: RgbaImage, private readonly _close: () => void) {}

    update(renderer: Renderer): void {
        renderer.clear('#202020');
        const scale = Math.min(640 / this._image.width, 480 / this._image.height, Math.max(1, Math.floor(Math.min(640 / this._image.width, 480 / this._image.height))));
        const w = this._image.width * scale;
        const h = this._image.height * scale;
        renderer.drawImageScaled(this._image, Math.floor((640 - w) / 2), Math.floor((480 - h) / 2), w, h);
    }

    handleEvent(event: InputEvent): void {
        if (event.type === EventType.MOUSE_BUTTON_RELEASE || (event.type === EventType.ACTION_PRESS && event.action === InputAction.ESCAPE))
            this._close();
    }
}
