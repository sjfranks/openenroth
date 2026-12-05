import { BinaryReader } from '../utility/binaryReader.js';

/** Raw MM7 tileset ids, `Tileset_MM7` in `Engine/Snapshots/EnumSnapshots.h`. */
export const TILESET_WATER = 5;
const TILESET_FIRST_ROAD = 10;

export interface TileData {
    textureName: string;
    tileset: number;
    variant: number;
    flags: number;
}

/** Port of `TileTable`, read from `dtile.bin` in events.lod. Tilesets and variants keep their raw MM7 values. */
export class TileTable {
    private readonly _idByTilesetVariant = new Map<number, number>();

    constructor(readonly tiles: TileData[]) {
        tiles.forEach((tile, id) => {
            const key = tile.tileset * 65536 + tile.variant;
            if (!this._idByTilesetVariant.has(key))
                this._idByTilesetVariant.set(key, id);
        });
    }

    static parse(data: Uint8Array): TileTable {
        const stream = new BinaryReader(data, 'dtile.bin');
        const count = stream.u32();
        const tiles: TileData[] = [];
        for (let i = 0; i < count; i++) {
            const textureName = stream.fixedString(16);
            stream.skip(4); // tileId and bitmapId, always 0.
            const tileset = stream.u16();
            const variant = stream.u16();
            const flags = stream.u16();
            tiles.push({ textureName, tileset, variant, flags });
        }
        return new TileTable(tiles);
    }

    /** @return                         Id of the tile, or 0 if there is no such tile. */
    tileId(tileset: number, variant: number): number {
        return this._idByTilesetVariant.get(tileset * 65536 + variant) ?? 0;
    }

    tile(id: number): TileData {
        return this.tiles[id] ?? this.tiles[0];
    }

    /** @return                         Id of the base tile of a tileset, the crossing for roads. Both are variant 0. */
    baseTileId(tileset: number): number {
        return this.tileId(tileset, 0);
    }

    static isRoad(tileset: number): boolean {
        return tileset >= TILESET_FIRST_ROAD && tileset !== 255;
    }
}
