import { Renderer, TextRenderer } from '../engine/renderer.js';
import { ResourceManager } from '../engine/resourceManager.js';
import { RgbaImage } from '../library/image/image.js';
import { InputAction } from '../io/inputAction.js';
import { EventType, InputEvent } from '../platform/inputEvents.js';
import { Screen } from './screen.js';

const CREDITS_RECT = { x: 389, y: 19, w: 250, h: 440 };
const CORN_FLOWER_BLUE: [number, number, number] = [112, 143, 251];
const PRIMROSE: [number, number, number] = [236, 230, 156];
/** Pixels per frame, like `GUICredits::Update`, which isn't time-based either. */
const SCROLL_SPEED = 0.25;

interface CreditsLine {
    text: string;
    second: boolean;
    y: number;
}

/**
 * Port of `GUICredits`. Lines starting with `_` use the second font and color. Long lines wrap at word boundaries,
 * a simplification of `GUIFont::FitTwoFontStringInWindow`.
 */
export class CreditsScreen implements Screen {
    private _moveY = 0;

    private constructor(private readonly _background: RgbaImage, private readonly _first: TextRenderer,
                        private readonly _second: TextRenderer, private readonly _lines: CreditsLine[],
                        private readonly _height: number, private readonly _onClose: () => void) {}

    static async create(resources: ResourceManager, onClose: () => void): Promise<CreditsScreen> {
        const [background, quick, cchar, text] = await Promise.all([
            resources.icon('mm6title.pcx'), resources.font('quick.fnt'), resources.font('cchar.fnt'), resources.eventsText('credits.txt'),
        ]);
        const first = new TextRenderer(quick);
        const second = new TextRenderer(cchar);

        const lines: CreditsLine[] = [];
        let y = CREDITS_RECT.h;
        for (const raw of text.replace(/\r/g, '').split('\n')) {
            const isSecond = raw.startsWith('_');
            const font = isSecond ? second : first;
            for (const line of wrap(isSecond ? raw.slice(1) : raw, font, CREDITS_RECT.w)) {
                lines.push({ text: line, second: isSecond, y });
                y += font.height - 3;
            }
        }
        return new CreditsScreen(background, first, second, lines, y + CREDITS_RECT.h, onClose);
    }

    update(renderer: Renderer): void {
        renderer.drawImage(this._background, 0, 0);
        const ctx = renderer.ctx;
        ctx.save();
        ctx.beginPath();
        ctx.rect(CREDITS_RECT.x, CREDITS_RECT.y, CREDITS_RECT.w, CREDITS_RECT.h);
        ctx.clip();
        for (const line of this._lines) {
            const y = CREDITS_RECT.y + line.y - this._moveY;
            const font = line.second ? this._second : this._first;
            if (y + font.height < CREDITS_RECT.y || y > CREDITS_RECT.y + CREDITS_RECT.h)
                continue;
            const x = CREDITS_RECT.x + Math.max(0, Math.floor((CREDITS_RECT.w - font.lineWidth(line.text)) / 2));
            font.draw(renderer, line.text, x, y, line.second ? PRIMROSE : CORN_FLOWER_BLUE);
        }
        ctx.restore();

        this._moveY += SCROLL_SPEED;
        if (this._moveY >= this._height)
            this._onClose();
    }

    handleEvent(event: InputEvent): void {
        if ((event.type === EventType.ACTION_PRESS && event.action === InputAction.ESCAPE) || event.type === EventType.MOUSE_BUTTON_RELEASE)
            this._onClose();
    }
}

function wrap(text: string, font: TextRenderer, width: number): string[] {
    if (font.lineWidth(text) <= width)
        return [text];
    const result: string[] = [];
    let line = '';
    for (const word of text.split(' ')) {
        const candidate = line ? `${line} ${word}` : word;
        if (line && font.lineWidth(candidate) > width) {
            result.push(line);
            line = word;
        } else {
            line = candidate;
        }
    }
    result.push(line);
    return result;
}
