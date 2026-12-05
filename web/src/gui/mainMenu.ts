import { Renderer, TextRenderer } from '../engine/renderer.js';
import { ResourceManager } from '../engine/resourceManager.js';
import { RgbaImage } from '../library/image/image.js';
import { InputAction } from '../io/inputAction.js';
import { EventType, InputEvent, MouseButton } from '../platform/inputEvents.js';
import { Button, Screen } from './screen.js';

export interface MainMenuCallbacks {
    newGame(): void;
    loadGame(): void;
    credits(): void;
    exit(): void;
}

/** Port of `GUIWindow_MainMenu`. */
export class MainMenu implements Screen {
    private readonly _buttons: { button: Button; highlight: RgbaImage }[];
    private _pressed: Button | null = null;

    private constructor(private readonly _background: RgbaImage, highlights: RgbaImage[], callbacks: MainMenuCallbacks,
                        private readonly _font: TextRenderer | null, private _status: string) {
        const actions = [callbacks.newGame, callbacks.loadGame, callbacks.credits, callbacks.exit];
        const ys = [172, 227, 282, 337];
        this._buttons = highlights.map((image, i) => ({ button: new Button(495, ys[i], image.width, image.height, actions[i]), highlight: image }));
    }

    static async create(resources: ResourceManager, callbacks: MainMenuCallbacks): Promise<MainMenu> {
        const [background, ...highlights] = await Promise.all(
            ['title.pcx', 'title_new', 'title_load', 'title_cred', 'title_exit'].map(name => resources.icon(name)));
        const font = resources.icons.exists('lucida.fnt') ? new TextRenderer(await resources.font('lucida.fnt')) : null;
        return new MainMenu(background, highlights, callbacks, font, '');
    }

    set status(text: string) {
        this._status = text;
    }

    update(renderer: Renderer, mouse: { x: number; y: number }): void {
        renderer.drawImage(this._background, 0, 0);
        for (const { button, highlight } of this._buttons)
            if (button.contains(mouse.x, mouse.y))
                renderer.drawImage(highlight, button.x, button.y);

        if (this._status && this._font) {
            const width = this._font.lineWidth(this._status);
            renderer.fillRect(0, 440, 640, this._font.height + 8, 'rgba(0,0,0,0.6)');
            this._font.draw(renderer, this._status, Math.max(4, (640 - width) / 2), 444, [255, 255, 155]);
        }
    }

    handleEvent(event: InputEvent): void {
        if (event.type === EventType.MOUSE_BUTTON_PRESS && event.button === MouseButton.LEFT) {
            this._pressed = this._buttons.find(b => b.button.contains(event.x, event.y))?.button ?? null;
        } else if (event.type === EventType.MOUSE_BUTTON_RELEASE && event.button === MouseButton.LEFT) {
            const pressed = this._pressed;
            this._pressed = null;
            if (pressed && pressed.contains(event.x, event.y))
                pressed.onClick();
        } else if (event.type === EventType.ACTION_PRESS && event.action === InputAction.ESCAPE) {
            this._status = '';
        }
    }
}
