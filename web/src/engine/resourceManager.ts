import { makeRgbaImage, Palette, packColor, RgbaImage } from '../library/image/image.js';
import * as pcx from '../library/image/pcx.js';
import { LodReader } from '../library/lod/lodReader.js';
import * as lod from '../library/lodFormats/lodFormats.js';
import { Exception } from '../utility/exception.js';
import { DataFileSystem } from './dataFileSystem.js';

export const REQUIRED_LODS = ['data/icons.lod', 'data/bitmaps.lod', 'data/events.lod'] as const;

function grayscalePalette(): Palette {
    const result = new Palette();
    for (let i = 0; i < 256; i++)
        result.colors[i] = packColor(i, i, i, 255);
    return result;
}

/**
 * Port of the parts of `ResourceManager` that read icons, bitmaps, sprites, palettes, fonts and event data.
 */
export class ResourceManager {
    private constructor(
        readonly icons: LodReader,
        readonly bitmaps: LodReader,
        readonly events: LodReader,
        readonly sprites: LodReader | null,
        readonly games: LodReader | null,
    ) {}

    /**
     * @param fs                        Game data.
     * @throw Exception                 If a required LOD is missing or broken.
     */
    static async open(fs: DataFileSystem): Promise<ResourceManager> {
        for (const path of REQUIRED_LODS)
            if (!fs.exists(path))
                throw new Exception(`Required file '${path}' is missing from the picked game folder`);
        const [icons, bitmaps, events] = await Promise.all(REQUIRED_LODS.map(async p => new LodReader(await fs.read(p))));
        const sprites = fs.exists('data/sprites.lod') ? new LodReader(await fs.read('data/sprites.lod'), { allowDuplicates: true }) : null;
        const games = fs.exists('data/games.lod') ? new LodReader(await fs.read('data/games.lod')) : null;
        return new ResourceManager(icons, bitmaps, events, sprites, games);
    }

    async eventsData(filename: string): Promise<Uint8Array> {
        return (await lod.decodeMaybeCompressed(this.events.read(filename))).bytes;
    }

    /** @return                         Text table from events.lod, cut at the 0x1A that some fan translations end with. */
    async eventsText(filename: string): Promise<string> {
        const data = await this.eventsData(filename);
        const end = data.indexOf(0x1A);
        return new TextDecoder('windows-1252').decode(end === -1 ? data : data.subarray(0, end));
    }

    /** @return                         Names of the outdoor maps in games.lod. */
    outdoorMaps(): string[] {
        return this.games?.ls().filter(n => n.endsWith('.odm')) ?? [];
    }

    async gamesData(filename: string): Promise<Uint8Array> {
        if (!this.games)
            throw new Exception('data/games.lod is missing from the picked game folder');
        return (await lod.decodeMaybeCompressed(this.games.read(filename))).bytes;
    }

    async icon(filename: string): Promise<RgbaImage> {
        const name = filename.toLowerCase();
        if (name.endsWith('.pcx'))
            return pcx.decode(await lod.decodeMaybeCompressed(this.icons.read(name)));

        const image = await lod.decodeImage(this.icons.read(name));
        return makeRgbaImage(image.image, maskedPalette(image));
    }

    async bitmap(filename: string): Promise<RgbaImage> {
        const image = await lod.decodeImage(this.bitmaps.read(filename));
        return makeRgbaImage(image.image, maskedPalette(image));
    }

    async palette(paletteId: number): Promise<Palette> {
        const name = `pal${String(paletteId).padStart(3, '0')}`;
        if (!this.bitmaps.exists(name))
            return grayscalePalette();
        return lod.decodePalette(this.bitmaps.read(name));
    }

    /**
     * @param filename                  Sprite name in sprites.lod.
     * @param paletteId                 Palette to draw the sprite with, the sprite's own palette if omitted. Sprite
     *                                  frames carry their own palette, which can differ from the sprite's.
     */
    async sprite(filename: string, paletteId?: number): Promise<RgbaImage> {
        if (!this.sprites)
            throw new Exception('data/sprites.lod is missing from the picked game folder');
        const sprite = await lod.decodeSprite(this.sprites.read(filename));
        const palette = (await this.palette(paletteId || sprite.paletteId)).clone();
        palette.colors[0] = 0; // Sprite pixel 0 is transparent.
        return makeRgbaImage(sprite.image, palette);
    }

    async font(filename: string): Promise<lod.LodFont> {
        return lod.decodeFont(await lod.decodeMaybeCompressed(this.icons.read(filename)));
    }
}

function maskedPalette(image: lod.LodImage): Palette {
    if (!image.zeroIsTransparent)
        return image.palette;
    const result = image.palette.clone();
    result.colors[0] = 0;
    return result;
}

