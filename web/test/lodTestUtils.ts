import { deflateSync } from 'node:zlib';

function u32(v: number): number[] {
    return [v & 0xFF, (v >> 8) & 0xFF, (v >> 16) & 0xFF, (v >>> 24) & 0xFF];
}

function u16(v: number): number[] {
    return [v & 0xFF, (v >> 8) & 0xFF];
}

function fixed(s: string, size: number): number[] {
    const result = new Array<number>(size).fill(0);
    for (let i = 0; i < s.length && i < size; i++)
        result[i] = s.charCodeAt(i);
    return result;
}

function concat(...parts: ArrayLike<number>[]): Uint8Array {
    const result = new Uint8Array(parts.reduce((sum, p) => sum + p.length, 0));
    let pos = 0;
    for (const p of parts) {
        result.set(p, pos);
        pos += p.length;
    }
    return result;
}

/** Builds an MM6/MM7 LOD with the given entries, laid out like the vanilla writer does. */
export function makeLod(version: string, entries: [string, Uint8Array][]): Uint8Array {
    const header = [
        ...fixed('LOD', 4), ...fixed(version, 80), ...fixed('test', 80),
        ...u32(100), ...u32(0), ...u32(1), ...fixed('', 80),
    ];
    const dirOffset = 256 + 32;
    const indexSize = entries.length * 32;
    const index: number[] = [];
    const data: number[] = [];
    for (const [name, bytes] of entries) {
        index.push(...fixed(name, 16), ...u32(indexSize + data.length), ...u32(bytes.length), ...u32(0), ...u16(0), ...u16(0));
        for (const b of bytes)
            data.push(b);
    }
    const root = [...fixed('icons', 16), ...u32(dirOffset), ...u32(indexSize + data.length), ...u32(0), ...u16(entries.length), ...u16(0)];
    return concat(header, root, index, data);
}

/** Builds a LOD image entry in MM6 format, with zlib-compressed pixels. */
export function makeLodImage(name: string, width: number, height: number, pixels: Uint8Array, palette: Uint8Array, flags = 0): Uint8Array {
    const compressed = deflateSync(pixels);
    const header = [
        ...fixed(name, 16), ...u32(width * height), ...u32(compressed.length), ...u16(width), ...u16(height),
        ...u16(0), ...u16(0), ...u16(0), ...u16(0), ...u16(0), ...u16(0), ...u32(pixels.length), ...u32(flags),
    ];
    return concat(header, compressed, palette);
}

/** Wraps data in the MM7 compression header. */
export function makeCompressedMm7(data: Uint8Array): Uint8Array {
    const compressed = deflateSync(data);
    return concat([...u32(91969), ...fixed('mvii', 4), ...u32(compressed.length), ...u32(data.length)], compressed);
}

/** Builds an 8-bit single plane RLE-encoded PCX. */
export function makePcx(width: number, height: number, gray: (x: number, y: number) => number): Uint8Array {
    const pitch = width + (width & 1);
    const header = new Array<number>(128).fill(0);
    header[0] = 0x0A;
    header[1] = 5;
    header[2] = 1;
    header[3] = 8;
    header.splice(8, 2, ...u16(width - 1));
    header.splice(10, 2, ...u16(height - 1));
    header[65] = 1;
    header.splice(66, 2, ...u16(pitch));
    const body: number[] = [];
    for (let y = 0; y < height; y++) {
        for (let x = 0; x < pitch; x++) {
            const v = x < width ? gray(x, y) : 0;
            if (v >= 0xC0)
                body.push(0xC1);
            body.push(v);
        }
    }
    return concat(header, body);
}

/** Builds a `dtile.bin` with the given tiles. */
export function makeTileTable(tiles: { name: string; tileset: number; variant: number }[]): Uint8Array {
    const parts: number[][] = [u32(tiles.length)];
    for (const t of tiles)
        parts.push([...fixed(t.name, 16), ...u16(0), ...u16(0), ...u16(t.tileset), ...u16(t.variant), ...u16(0)]);
    return concat(...parts);
}

export interface TestOdmModel {
    vertices: [number, number, number][];
    faces: { vertexIds: number[]; texture: string; attributes?: number }[];
}

/** Builds an MM7 `.odm` with the given tilesets, height and tile maps, and models. */
export function makeOdm(tilesets: number[], height: (x: number, y: number) => number, tile: (x: number, y: number) => number, models: TestOdmModel[]): Uint8Array {
    const parts: ArrayLike<number>[] = [];
    parts.push(fixed('blank', 32), fixed('default.odm', 32), fixed('MM6 Outdoor v7.00', 32), fixed('sky', 32), fixed('', 32));
    for (const t of tilesets)
        parts.push([...u16(t), ...u16(0)]);
    const grid = (f: (x: number, y: number) => number): Uint8Array => {
        const result = new Uint8Array(128 * 128);
        for (let y = 0; y < 128; y++)
            for (let x = 0; x < 128; x++)
                result[y * 128 + x] = f(x, y);
        return result;
    };
    parts.push(grid(height), grid(tile), new Uint8Array(128 * 128), u32(0));
    parts.push(new Uint8Array(128 * 128 * 2 * 4 + 128 * 128 * 2 * 2));
    parts.push(u32(models.length));
    for (const m of models) {
        const header = new Uint8Array(188);
        const view = new DataView(header.buffer);
        header.set(fixed('model', 32));
        view.setUint32(68, m.vertices.length, true);
        view.setUint32(76, m.faces.length, true);
        parts.push(header);
    }
    for (const m of models) {
        for (const v of m.vertices)
            parts.push([...u32(v[0]), ...u32(v[1]), ...u32(v[2])]);
        for (const f of m.faces) {
            const face = new Uint8Array(308);
            const view = new DataView(face.buffer);
            view.setInt32(8, 65536, true); // Normal points up.
            view.setUint32(28, f.attributes ?? 0, true);
            f.vertexIds.forEach((id, i) => {
                view.setInt16(32 + i * 2, id, true);
                view.setInt16(72 + i * 2, i & 1 ? 128 : 0, true);
                view.setInt16(112 + i * 2, i & 2 ? 128 : 0, true);
            });
            face[302] = f.vertexIds.length;
            parts.push(face);
        }
        parts.push(new Uint8Array(m.faces.length * 2));
        for (const f of m.faces)
            parts.push(fixed(f.texture, 10));
    }
    parts.push(u32(0), u32(0), new Uint8Array(128 * 128 * 4), u32(0)); // Decorations, pid list, decoration map, spawns.
    return concat(...parts);
}

/** Builds an SND file with uncompressed entries, and with zlib-compressed ones for names ending in `.z`. */
export function makeSnd(entries: [string, Uint8Array][]): Uint8Array {
    const datas = entries.map(([name, data]) => name.endsWith('.z') ? deflateSync(data) : data);
    let offset = 4 + entries.length * 52;
    const table: number[] = [...u32(entries.length)];
    entries.forEach(([name, data], i) => {
        table.push(...fixed(name, 40), ...u32(offset), ...u32(datas[i].length), ...u32(name.endsWith('.z') ? data.length : 0));
        offset += datas[i].length;
    });
    return concat(table, ...datas);
}

/** Builds a `dsounds.bin` in MM7 layout. */
export function makeSoundList(sounds: [number, string][]): Uint8Array {
    const parts: ArrayLike<number>[] = [u32(sounds.length)];
    for (const [id, name] of sounds)
        parts.push(fixed(name, 32), u32(id), new Uint8Array(120 - 36));
    return concat(...parts);
}

/** Builds an MM6 font where every glyph in `[32, 255]` is a solid block with a shadow column. */
export function makeBlockFont(height: number, width: number): Uint8Array {
    const header = [32, 255, 8, 0, 0, height, 0, 0, ...new Array<number>(24).fill(0)];
    const metrics: number[] = [];
    const offsets: number[] = [];
    let offset = 0;
    for (let c = 0; c < 256; c++) {
        const inRange = c >= 32;
        metrics.push(...u32(inRange ? 1 : 0), ...u32(inRange ? width : 0), ...u32(inRange ? 1 : 0));
        offsets.push(...u32(inRange ? offset : 0));
        if (inRange)
            offset += width * height;
    }
    const pixels = new Uint8Array(offset);
    for (let c = 32; c < 256; c++)
        for (let y = 0; y < height; y++)
            for (let x = 0; x < width; x++)
                pixels[(c - 32) * width * height + y * width + x] = c === 32 ? 0 : x === width - 1 ? 1 : 255;
    return concat(header, metrics, offsets, pixels);
}
