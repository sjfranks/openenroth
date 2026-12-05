import { RgbaImage } from '../../library/image/image.js';
import { DECORATION_DATA_DONT_DRAW, DECORATION_DATA_EMITS_FIRE, DECORATION_DATA_MOVE_THROUGH, DecorationTable } from '../decorationTable.js';
import { Billboard } from '../graphics/outdoorRenderer.js';
import { octantImage, SPRITE_FRAME_CENTER, spriteOctant, SpriteFrameTable } from '../spriteFrameTable.js';
import { LEVEL_DECORATION_INVISIBLE, OdmDecoration } from './odm.js';

export interface PlacedDecoration {
    decoration: OdmDecoration;
    spriteId: number;
    radius: number;
    height: number;
    blocks: boolean;
}

export type SpriteLoader = (name: string, paletteId: number) => Promise<RgbaImage | null>;
export type SpriteUploader = (image: RgbaImage) => WebGLTexture;

interface LoadedSprite {
    texture: WebGLTexture;
    width: number;
    height: number;
}

/**
 * Level decorations, the drawing part of `PrepareDecorationsRenderList_BLV` used outdoors too. Sprite images load
 * lazily the first time a decoration is drawn from an octant.
 */
export class Decorations {
    readonly placed: PlacedDecoration[];
    private readonly _sprites = new Map<string, LoadedSprite | null | 'loading'>();

    constructor(decorations: OdmDecoration[], table: DecorationTable, private readonly _frames: SpriteFrameTable,
                private readonly _load: SpriteLoader, private readonly _upload: SpriteUploader) {
        this.placed = [];
        for (const decoration of decorations) {
            if (decoration.flags & LEVEL_DECORATION_INVISIBLE)
                continue;
            const data = table.decoration(table.decorationId(decoration.name));
            if (data.flags & (DECORATION_DATA_DONT_DRAW | DECORATION_DATA_EMITS_FIRE))
                continue;
            this.placed.push({
                decoration,
                spriteId: data.spriteId,
                radius: data.radius,
                height: data.height,
                blocks: !(data.flags & DECORATION_DATA_MOVE_THROUGH) && data.radius > 0,
            });
        }
    }

    /**
     * @param cameraX                   Camera x.
     * @param cameraY                   Camera y.
     * @param ticks                     Game time in ticks, for animations.
     * @param maxDistance               Decorations further away are not drawn.
     * @return                          Billboards of the decorations whose images are loaded.
     */
    billboards(cameraX: number, cameraY: number, ticks: number, maxDistance: number): Billboard[] {
        const result: Billboard[] = [];
        for (const p of this.placed) {
            const [x, y, z] = p.decoration.position;
            if (Math.abs(x - cameraX) > maxDistance || Math.abs(y - cameraY) > maxDistance)
                continue;
            const index = this._frames.frameIndex(p.spriteId, ticks + Math.abs(x + y));
            const frame = this._frames.frames[index];
            if (!frame || frame.spriteName.toLowerCase() === 'null')
                continue;
            const octant = spriteOctant(p.decoration.yaw, x - cameraX, y - cameraY);
            const image = octantImage(frame, octant);
            const sprite = this.sprite(image.name, frame.paletteId);
            if (!sprite)
                continue;
            const width = sprite.width * frame.scale;
            const height = sprite.height * frame.scale;
            result.push({
                x, y, z: frame.flags & SPRITE_FRAME_CENTER ? z - height / 2 : z,
                width, height, mirror: image.mirror, texture: sprite.texture,
            });
        }
        return result;
    }

    private sprite(name: string, paletteId: number): LoadedSprite | null {
        const key = `${name.toLowerCase()}|${paletteId}`;
        const cached = this._sprites.get(key);
        if (cached !== undefined)
            return cached === 'loading' ? null : cached;
        this._sprites.set(key, 'loading');
        this._load(name, paletteId).then(image => {
            this._sprites.set(key, image ? { texture: this._upload(image), width: image.width, height: image.height } : null);
        }).catch(() => this._sprites.set(key, null));
        return null;
    }
}
