import { RgbaImage } from '../library/image/image.js';
import { LodFont } from '../library/lodFormats/lodFormats.js';
import { RENDER_HEIGHT, RENDER_WIDTH } from '../platform/layout.js';

/**
 * 2D renderer over a 640x480 canvas, the counterpart of the `DrawQuad2D` and text calls of `Renderer`. The canvas is
 * scaled by CSS with nearest-neighbor filtering, so the game draws in render coordinates only.
 */
export class Renderer {
    readonly ctx: CanvasRenderingContext2D;
    private readonly _textures = new WeakMap<RgbaImage, ImageBitmap | HTMLCanvasElement>();

    constructor(readonly canvas: HTMLCanvasElement) {
        canvas.width = RENDER_WIDTH;
        canvas.height = RENDER_HEIGHT;
        const ctx = canvas.getContext('2d', { alpha: false });
        if (!ctx)
            throw new Error('2D canvas is not supported');
        this.ctx = ctx;
        this.ctx.imageSmoothingEnabled = false;
    }

    clear(color = '#000'): void {
        this.ctx.fillStyle = color;
        this.ctx.fillRect(0, 0, RENDER_WIDTH, RENDER_HEIGHT);
    }

    drawImage(image: RgbaImage, x: number, y: number): void {
        if (image.isEmpty)
            return;
        this.ctx.drawImage(this.texture(image), x, y);
    }

    drawImageScaled(image: RgbaImage, x: number, y: number, w: number, h: number): void {
        if (image.isEmpty)
            return;
        this.ctx.drawImage(this.texture(image), x, y, w, h);
    }

    fillRect(x: number, y: number, w: number, h: number, color: string): void {
        this.ctx.fillStyle = color;
        this.ctx.fillRect(x, y, w, h);
    }

    private texture(image: RgbaImage): HTMLCanvasElement {
        let result = this._textures.get(image);
        if (!result) {
            const canvas = document.createElement('canvas');
            canvas.width = image.width;
            canvas.height = image.height;
            canvas.getContext('2d')!.putImageData(new ImageData(image.pixels as Uint8ClampedArray<ArrayBuffer>, image.width, image.height), 0, 0);
            result = canvas;
            this._textures.set(image, result);
        }
        return result as HTMLCanvasElement;
    }
}

/**
 * Text drawing with a LOD font, following `GUIFont::DrawTextLine`: glyph pixel 1 is the shadow, any other non-zero
 * pixel takes the text color.
 */
export class TextRenderer {
    private readonly _cache = new Map<string, HTMLCanvasElement>();

    constructor(private readonly _font: LodFont) {}

    get height(): number {
        return this._font.height;
    }

    lineWidth(text: string): number {
        let width = 0;
        for (const c of encode(text)) {
            const m = this._font.metrics[c];
            width += m.leftSpacing + m.width + m.rightSpacing;
        }
        return width;
    }

    /**
     * Port of `GUIFont::WrapText` for text without tabs, color tags and carriage returns.
     *
     * @param text                      Text to wrap.
     * @param width                     Width to fit the lines into.
     * @return                          Lines of the wrapped text.
     */
    wrap(text: string, width: number): string[] {
        const metrics = (c: string) => this._font.metrics[encode(c)[0]];
        let lineWidth = 0;
        let newlinePos = -1;
        let lastCopyPos = 0;
        let out = '';
        for (let i = 0; i < text.length; i++) {
            const c = text[i];
            if (c === '\n') {
                lineWidth = 0;
                newlinePos = -1;
                out += text.slice(lastCopyPos, i) + '\n';
                lastCopyPos = i + 1;
            } else if (c === ' ') {
                lineWidth += metrics(c).width;
                newlinePos = i;
            } else {
                const m = metrics(c);
                if (lineWidth + m.width + m.leftSpacing + m.rightSpacing < width) {
                    if (i > newlinePos)
                        lineWidth += m.leftSpacing;
                    lineWidth += m.width;
                    if (i < text.length - 1)
                        lineWidth += m.rightSpacing;
                } else {
                    lineWidth = 0;
                    if (newlinePos >= 0) {
                        out += text.slice(lastCopyPos, newlinePos) + '\n';
                        i = newlinePos;
                        lastCopyPos = i + 1;
                    } else {
                        out += text.slice(lastCopyPos, i) + '\n';
                        lastCopyPos = i;
                        i--;
                    }
                    newlinePos = -1;
                }
            }
        }
        out += text.slice(lastCopyPos);
        return out.split('\n');
    }

    /**
     * Port of `GUIWindow::DrawTitleText`, draws wrapped text centered in a box.
     *
     * @param renderer                  Renderer to draw with.
     * @param text                      Text to draw.
     * @param x                         Left of the box.
     * @param y                         Top of the text.
     * @param width                     Width of the box.
     * @param lineSpacing               How much the lines overlap.
     * @param color                     Text color.
     */
    drawTitle(renderer: Renderer, text: string, x: number, y: number, width: number, lineSpacing: number, color: [number, number, number]): void {
        for (const line of this.wrap(text, width)) {
            this.draw(renderer, line, x + Math.max(0, Math.trunc((width - this.lineWidth(line)) / 2)), y, color);
            y += this.height - lineSpacing;
        }
    }

    /** Port of `GUIFont::CalcTextHeight`. */
    textHeight(text: string, width: number): number {
        if (!text)
            return 0;
        return this.height - 6 + (this.wrap(text, width).length - 1) * (this.height - 3);
    }

    draw(renderer: Renderer, text: string, x: number, y: number, color: [number, number, number], shadow: [number, number, number] = [0, 0, 0]): void {
        const key = `${color.join()}|${shadow.join()}|${text}`;
        let canvas = this._cache.get(key);
        if (!canvas) {
            canvas = this.rasterize(text, color, shadow);
            if (this._cache.size > 256)
                this._cache.clear();
            this._cache.set(key, canvas);
        }
        if (canvas.width > 0)
            renderer.ctx.drawImage(canvas, x, y);
    }

    private rasterize(text: string, color: [number, number, number], shadow: [number, number, number]): HTMLCanvasElement {
        const width = this.lineWidth(text);
        const height = this._font.height;
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        if (width === 0)
            return canvas;

        const data = new ImageData(width, height);
        let penX = 0;
        for (const c of encode(text)) {
            const m = this._font.metrics[c];
            penX += m.leftSpacing;
            const glyph = this._font.glyph(c);
            for (let gy = 0; gy < glyph.height; gy++) {
                for (let gx = 0; gx < glyph.width; gx++) {
                    const p = glyph.pixels[gy * glyph.width + gx];
                    if (p === 0)
                        continue;
                    const rgb = p === 1 ? shadow : color;
                    const i = (gy * width + penX + gx) * 4;
                    data.data[i] = rgb[0];
                    data.data[i + 1] = rgb[1];
                    data.data[i + 2] = rgb[2];
                    data.data[i + 3] = 255;
                }
            }
            penX += m.width + m.rightSpacing;
        }
        canvas.getContext('2d')!.putImageData(data, 0, 0);
        return canvas;
    }
}

function encode(text: string): number[] {
    const result: number[] = [];
    for (const ch of text) {
        const code = ch.charCodeAt(0);
        result.push(code < 256 ? code : 0x3F);
    }
    return result;
}
