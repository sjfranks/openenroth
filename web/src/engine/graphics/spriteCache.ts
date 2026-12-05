import { RgbaImage } from '../../library/image/image.js';

export type SpriteLoader = (name: string, paletteId: number) => Promise<RgbaImage | null>;
export type SpriteUploader = (image: RgbaImage) => WebGLTexture;

export interface LoadedSprite {
    texture: WebGLTexture;
    width: number;
    height: number;
}

/** Sprite textures by name and palette, loaded lazily the first time they are asked for. */
export class SpriteCache {
    private readonly _sprites = new Map<string, LoadedSprite | null | 'loading'>();

    constructor(private readonly _load: SpriteLoader, private readonly _upload: SpriteUploader) {}

    /** @return                         The sprite, or `null` while it loads or if it doesn't exist. */
    sprite(name: string, paletteId: number): LoadedSprite | null {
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
