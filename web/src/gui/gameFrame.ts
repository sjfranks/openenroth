import { RgbaImage } from '../library/image/image.js';
import { Renderer, TextRenderer } from '../engine/renderer.js';
import { ResourceManager } from '../engine/resourceManager.js';

/** `pViewport` for the vanilla 640x480 frame. */
export const VIEWPORT = { x: 8, y: 8, w: 461, h: 345 } as const;

const MINIMAP_RECT = { x: 488, y: 16, w: 137, h: 117 } as const;
const MINIMAP_ZOOM = 512;
const COMPASS_CLIP = { x: 541, y: 0, w: 26, h: 480 } as const;

const DIESEL: [number, number, number] = [10, 0, 0];
const STARK_WHITE: [number, number, number] = [230, 214, 193];

/**
 * @param yaw                       Party yaw, 2048 units per turn.
 * @return                          Index of the `MAPDIR*` arrow icon, as `GameUI_DrawMinimap` picks it.
 */
export function minimapArrowIndex(yaw: number): number {
    const rotate = yaw & 2047;
    if (rotate < 128 || rotate > 1920)
        return 7;
    if (rotate <= 384)
        return 0;
    if (rotate < 640)
        return 1;
    if (rotate <= 896)
        return 2;
    if (rotate < 1152)
        return 3;
    if (rotate <= 1408)
        return 4;
    if (rotate < 1664)
        return 5;
    return 6;
}

interface FrameImages {
    top: RgbaImage;
    left: RgbaImage;
    right: RgbaImage;
    bottom: RgbaImage;
    statusBar: RgbaImage;
    minimapFrame: RgbaImage;
    compass: RgbaImage;
    arrows: RgbaImage[];
}

/** Port of the parts of `Engine::DrawGUI` that don't need a party: the frame, the status bar and the minimap. */
export class GameFrame {
    private constructor(
        private readonly _images: FrameImages,
        private readonly _minimap: RgbaImage | null,
        private readonly _font: TextRenderer | null,
    ) {}

    /**
     * @param resources                 Game data.
     * @param mapName                   Name of the location, its minimap is the icon with the same name sans extension.
     * @return                          Frame with the neutral party interface, or `null` if the icons are missing.
     */
    static async create(resources: ResourceManager, mapName: string): Promise<GameFrame | null> {
        const icon = async (name: string) => resources.icons.exists(name) ? resources.icon(name) : null;
        const arrows = await Promise.all([1, 2, 3, 4, 5, 6, 7, 8].map(i => icon(`mapdir${i}`)));
        const images = {
            top: await icon('ib-t-a.pcx'),
            left: await icon('ib-l-a.pcx'),
            right: await icon('ib-r-a.pcx'),
            bottom: await icon('ib-b-a.pcx'),
            statusBar: await icon('ib-foot-a.pcx'),
            minimapFrame: await icon('ib-autmask-a'),
            compass: await icon('ib-comp-a'),
            arrows,
        };
        if (Object.values(images).some(image => image === null) || arrows.some(image => image === null))
            return null;

        const minimap = await icon(mapName.replace(/\.[^.]*$/, ''));
        const font = resources.icons.exists('lucida.fnt') ? new TextRenderer(await resources.font('lucida.fnt')) : null;
        return new GameFrame(images as FrameImages, minimap, font);
    }

    /**
     * @param renderer                  Renderer to draw with.
     * @param x                         Party x.
     * @param y                         Party y.
     * @param yaw                       Party yaw, 2048 units per turn.
     * @param status                    Status bar text.
     */
    draw(renderer: Renderer, x: number, y: number, yaw: number, status: string): void {
        const images = this._images;
        renderer.drawImage(images.top, 0, 0);
        renderer.drawImage(images.left, 0, 8);
        renderer.drawImage(images.right, 468, 0);
        renderer.drawImage(images.bottom, 0, 352);

        renderer.drawImage(images.statusBar, 0, 352);
        if (this._font && status)
            this._font.draw(renderer, status, Math.max(0, Math.floor((450 - this._font.lineWidth(status)) / 2)) + 11, 357, DIESEL, STARK_WHITE);

        this.drawMinimap(renderer, x, y, yaw);
    }

    private drawMinimap(renderer: Renderer, x: number, y: number, yaw: number): void {
        const images = this._images;
        const rect = MINIMAP_RECT;
        const ctx = renderer.ctx;
        renderer.fillRect(rect.x, rect.y, rect.w, rect.h, '#000');
        if (this._minimap) {
            const size = this._minimap.width; // Minimaps are square, covering the 65536x65536 map.
            const scale = size / MINIMAP_ZOOM;
            const sx = (x + 32768) * size / 65536 - rect.w / 2 * scale;
            const sy = (32768 - y) * size / 65536 - rect.h / 2 * scale;
            ctx.save();
            ctx.beginPath();
            ctx.rect(rect.x, rect.y, rect.w, rect.h);
            ctx.clip();
            renderer.drawImageScaled(this._minimap, rect.x - sx / scale, rect.y - sy / scale, size / scale, size / scale);
            ctx.restore();
        }
        const centerX = rect.x + Math.floor(rect.w / 2);
        const centerY = rect.y + Math.floor(rect.h / 2);
        renderer.drawImage(images.arrows[minimapArrowIndex(yaw)], centerX - 3, centerY - 3);

        ctx.save();
        ctx.beginPath();
        ctx.rect(COMPASS_CLIP.x, COMPASS_CLIP.y, COMPASS_CLIP.w, COMPASS_CLIP.h);
        ctx.clip();
        renderer.drawImage(images.compass, Math.floor(yaw * 0.1171875 + 0.5) + 285, 136);
        ctx.restore();
        renderer.drawImage(images.minimapFrame, 468, 0);
    }
}
