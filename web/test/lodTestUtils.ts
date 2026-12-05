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
