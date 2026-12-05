import { BinaryReader } from '../../utility/binaryReader.js';
import { Blob } from '../../utility/blob.js';
import { Exception } from '../../utility/exception.js';
import * as zlib from '../compression/zlib.js';
import { GrayscaleImage, Palette } from '../image/image.js';

const MIN_GLYPH_WIDTH = 1;
const MAX_GLYPH_WIDTH = 63;
const MIN_GLYPH_HEIGHT = 4;
const MAX_GLYPH_HEIGHT = 63;
const MAX_GLYPH_SPACING = 63;

const COMPRESSION_HEADER_MM6_SIZE = 8;
const COMPRESSION_HEADER_MM7_SIZE = 16;
const SPRITE_HEADER_SIZE = 32;
const SPRITE_LINE_SIZE = 8;
const FONT_HEADER_SIZE = 32;
const FONT_ATLAS_SIZE = 4096;
const FONT_ATLAS_COMPACT_SIZE = 1280;
const PALETTE_SIZE = 0x300;

export interface LodImage {
    image: GrayscaleImage;
    palette: Palette;
    zeroIsTransparent: boolean;
}

export interface LodSprite {
    image: GrayscaleImage;
    paletteId: number;
}

export interface LodFontMetrics {
    leftSpacing: number;
    width: number;
    rightSpacing: number;
}

/** Glyph pixels are 0 for transparent, 1 for shadow and anything else for the text color. */
export class LodFont {
    constructor(
        readonly firstChar: number,
        readonly lastChar: number,
        readonly height: number,
        readonly metrics: LodFontMetrics[],
        readonly offsets: Uint32Array,
        readonly pixels: Uint8Array,
    ) {}

    glyph(c: number): GrayscaleImage {
        const width = this.metrics[c].width;
        return new GrayscaleImage(width, this.height, this.pixels.subarray(this.offsets[c], this.offsets[c] + width * this.height));
    }
}

/** `LodImageHeader_MM6` and `LodImageHeader_MM8`, which differ only in the size of the name field. */
interface ImageHeader {
    name: string;
    size: number;
    dataSize: number;
    width: number;
    height: number;
    widthLn2: number;
    heightLn2: number;
    widthMinus1: number;
    heightMinus1: number;
    paletteId: number;
    anotherPaletteId: number;
    decompressedSize: number;
    flags: number;
}

type ImageFormat = { nameSize: 16 | 64 };
const IMAGE_MM6: ImageFormat = { nameSize: 16 };
const IMAGE_MM8: ImageFormat = { nameSize: 64 };

function imageHeaderSize(format: ImageFormat): number {
    return format.nameSize + 32;
}

function readImageHeader(stream: BinaryReader, format: ImageFormat): ImageHeader {
    return {
        name: stream.fixedString(format.nameSize),
        size: stream.u32(),
        dataSize: stream.u32(),
        width: stream.u16(),
        height: stream.u16(),
        widthLn2: stream.i16(),
        heightLn2: stream.i16(),
        widthMinus1: stream.i16(),
        heightMinus1: stream.i16(),
        paletteId: stream.i16(),
        anotherPaletteId: stream.i16(),
        decompressedSize: stream.u32(),
        flags: stream.u32(),
    };
}

/**
 * Inflates the zlib data of a LOD entry. The unpacked size from the entry's header is the integrity check, and data
 * with a broken checksum that still unpacks into it is accepted with a warning.
 */
async function uncompressEntryData(blob: Blob, compressed: Uint8Array, decompressedSize: number): Promise<Uint8Array> {
    let result: zlib.ZlibResult;
    try {
        result = await zlib.uncompress(compressed);
    } catch {
        throw new Exception(`Cannot decode LOD entry '${blob.displayPath}': its data doesn't unpack`);
    }
    if (result.data.length !== decompressedSize)
        throw new Exception(`Cannot decode LOD entry '${blob.displayPath}': its data unpacks into ${result.data.length} bytes instead of ${decompressedSize}`);
    if (result.checksumError)
        console.warn(`LOD entry '${blob.displayPath}' has a checksum that doesn't match its data, using the data anyway`);
    return result.data;
}

export function detectCompressedDataMm6(blob: Blob): boolean {
    if (blob.size < COMPRESSION_HEADER_MM6_SIZE)
        return false;
    const stream = new BinaryReader(blob.bytes);
    const dataSize = stream.u32();
    const decompressedSize = stream.u32();
    return dataSize === blob.size - COMPRESSION_HEADER_MM6_SIZE && decompressedSize > 0 &&
        zlib.detect(blob.bytes.subarray(COMPRESSION_HEADER_MM6_SIZE));
}

export function detectCompressedDataMm7(blob: Blob): boolean {
    if (blob.size < COMPRESSION_HEADER_MM7_SIZE)
        return false;
    const stream = new BinaryReader(blob.bytes);
    return stream.u32() === 91969 && stream.fixedString(4) === 'mvii';
}

function detectCompressedPseudoImageWith(blob: Blob, format: ImageFormat): boolean {
    if (blob.size < imageHeaderSize(format))
        return false;
    const h = readImageHeader(new BinaryReader(blob.bytes), format);
    return h.size === 0 && h.width === 0 && h.height === 0 && h.widthLn2 === 0 && h.heightLn2 === 0 &&
        h.paletteId === 0 && h.anotherPaletteId === 0 && (h.flags & 256) !== 0 &&
        blob.size === imageHeaderSize(format) + h.dataSize;
}

function detectImageWith(blob: Blob, format: ImageFormat): boolean {
    if (blob.size < imageHeaderSize(format))
        return false;
    const h = readImageHeader(new BinaryReader(blob.bytes), format);
    return h.size > 0 && h.dataSize > 0 && h.width > 0 && h.height > 0 &&
        h.size === h.width * h.height &&
        ((h.decompressedSize === 0 && h.dataSize >= h.size) || (h.decompressedSize > 0 && h.decompressedSize >= h.size)) &&
        blob.size === imageHeaderSize(format) + h.dataSize + PALETTE_SIZE;
}

/**
 * Reads the data that follows a header with packed and unpacked sizes, and inflates it unless the unpacked size is 0.
 */
async function decodePayload(blob: Blob, headerSize: number, dataSize: number, decompressedSize: number): Promise<Blob> {
    // The original MM7 LOD writer sometimes stored the LOD record size in dataSize instead of the size of the data.
    const end = dataSize === blob.size ? blob.size : headerSize + dataSize;
    if (end > blob.size)
        throw new Exception(`Cannot decode LOD entry '${blob.displayPath}': data is cut short`);
    let result = blob.bytes.subarray(headerSize, end);
    if (decompressedSize)
        result = await uncompressEntryData(blob, result, decompressedSize);
    return new Blob(result, blob.displayPath);
}

export async function decodeCompressedData(blob: Blob): Promise<Blob> {
    if (detectCompressedDataMm7(blob)) {
        const s = new BinaryReader(blob.bytes);
        s.skip(8);
        return decodePayload(blob, COMPRESSION_HEADER_MM7_SIZE, s.u32(), s.u32());
    }
    if (detectCompressedDataMm6(blob)) {
        const s = new BinaryReader(blob.bytes);
        return decodePayload(blob, COMPRESSION_HEADER_MM6_SIZE, s.u32(), s.u32());
    }
    throw new Exception(`Cannot decode LOD entry '${blob.displayPath}' as LOD compressed data`);
}

export async function decodeCompressedPseudoImage(blob: Blob): Promise<Blob> {
    for (const format of [IMAGE_MM6, IMAGE_MM8]) {
        if (detectCompressedPseudoImageWith(blob, format)) {
            const h = readImageHeader(new BinaryReader(blob.bytes), format);
            return decodePayload(blob, imageHeaderSize(format), h.dataSize, h.decompressedSize);
        }
    }
    throw new Exception(`Cannot decode LOD entry '${blob.displayPath}' as LOD compressed pseudo image`);
}

export async function decodeMaybeCompressed(blob: Blob): Promise<Blob> {
    if (detectCompressedDataMm7(blob) || detectCompressedDataMm6(blob))
        return decodeCompressedData(blob);
    if (detectCompressedPseudoImageWith(blob, IMAGE_MM6) || detectCompressedPseudoImageWith(blob, IMAGE_MM8))
        return decodeCompressedPseudoImage(blob);
    return blob; // Not compressed.
}

export function detectImage(blob: Blob): boolean {
    return detectImageWith(blob, IMAGE_MM6) || detectImageWith(blob, IMAGE_MM8);
}

export async function decodeImage(blob: Blob): Promise<LodImage> {
    const format = detectImageWith(blob, IMAGE_MM6) ? IMAGE_MM6 : detectImageWith(blob, IMAGE_MM8) ? IMAGE_MM8 : null;
    if (!format)
        throw new Exception(`Cannot decode LOD entry '${blob.displayPath}' as LOD image`);

    const stream = new BinaryReader(blob.bytes, blob.displayPath);
    const header = readImageHeader(stream, format);
    let pixels = stream.bytes(header.dataSize);
    if (header.decompressedSize)
        pixels = await uncompressEntryData(blob, pixels, header.decompressedSize);
    const palette = Palette.fromRgb(stream.bytes(PALETTE_SIZE));
    return {
        image: new GrayscaleImage(header.width, header.height, pixels.slice(0, header.width * header.height)),
        palette,
        zeroIsTransparent: (header.flags & 512) !== 0,
    };
}

export function decodeImageSize(blob: Blob): { width: number; height: number } {
    const format = detectImageWith(blob, IMAGE_MM6) ? IMAGE_MM6 : detectImageWith(blob, IMAGE_MM8) ? IMAGE_MM8 : null;
    if (!format)
        throw new Exception(`Cannot decode LOD entry '${blob.displayPath}' as LOD image`);
    const header = readImageHeader(new BinaryReader(blob.bytes), format);
    return { width: header.width, height: header.height };
}

export function detectPalette(blob: Blob): boolean {
    if (blob.size !== imageHeaderSize(IMAGE_MM6) + PALETTE_SIZE)
        return false;
    const h = readImageHeader(new BinaryReader(blob.bytes), IMAGE_MM6);
    return h.size === 0 && h.dataSize === 0 && h.width === 0 && h.height === 0 && h.widthLn2 === 0 &&
        h.heightLn2 === 0 && h.widthMinus1 === 0 && h.heightMinus1 === 0 && h.anotherPaletteId === 0 &&
        h.decompressedSize === 0 && h.flags === 0;
}

export function decodePalette(blob: Blob): Palette {
    if (!detectPalette(blob))
        throw new Exception(`Cannot decode LOD entry '${blob.displayPath}' as LOD palette`);
    return Palette.fromRgb(blob.bytes.subarray(imageHeaderSize(IMAGE_MM6)));
}

interface SpriteHeader {
    dataSize: number;
    width: number;
    height: number;
    paletteId: number;
    unk0: number;
    emptyBottomLines: number;
    decompressedSize: number;
}

function readSpriteHeader(stream: BinaryReader): SpriteHeader {
    stream.skip(12);
    const dataSize = stream.u32();
    const width = stream.u16();
    const height = stream.u16();
    const paletteId = stream.u16();
    const unk0 = stream.u16();
    const emptyBottomLines = stream.u16();
    stream.skip(2);
    const decompressedSize = stream.u32();
    return { dataSize, width, height, paletteId, unk0, emptyBottomLines, decompressedSize };
}

export function detectSprite(blob: Blob): boolean {
    if (blob.size < SPRITE_HEADER_SIZE)
        return false;
    const h = readSpriteHeader(new BinaryReader(blob.bytes));
    return h.dataSize > 0 && h.width > 0 && h.height > 0 && h.paletteId > 0 && h.unk0 === 0 &&
        h.emptyBottomLines <= h.height &&
        blob.size === SPRITE_HEADER_SIZE + h.height * SPRITE_LINE_SIZE + h.dataSize;
}

export async function decodeSprite(blob: Blob): Promise<LodSprite> {
    if (!detectSprite(blob))
        throw new Exception(`Cannot decode LOD entry '${blob.displayPath}' as LOD sprite`);

    const stream = new BinaryReader(blob.bytes, blob.displayPath);
    const header = readSpriteHeader(stream);
    const lines: { begin: number; end: number; offset: number }[] = [];
    for (let y = 0; y < header.height; y++)
        lines.push({ begin: stream.i16(), end: stream.i16(), offset: stream.u32() });
    let pixels = stream.bytes(header.dataSize);
    if (header.decompressedSize)
        pixels = await uncompressEntryData(blob, pixels, header.decompressedSize);

    const image = new GrayscaleImage(header.width, header.height);
    for (let y = 0; y < header.height; y++) {
        const line = lines[y];
        if (line.begin === line.end)
            continue;
        if (line.begin < 0 || line.end < 0 || line.begin > header.width || line.end > header.width || line.begin > line.end ||
            line.offset > pixels.length || line.offset + line.end - line.begin > pixels.length)
            throw new Exception(`Cannot decode LOD entry '${blob.displayPath}': invalid sprite line at y=${y}`);
        image.pixels.set(pixels.subarray(line.offset, line.offset + line.end - line.begin), y * header.width + line.begin);
    }
    return { image, paletteId: header.paletteId };
}

type AtlasFormat = 'full' | 'compact';

function readFontAtlas(stream: BinaryReader, format: AtlasFormat): { metrics: LodFontMetrics[]; offsets: Uint32Array } {
    const metrics: LodFontMetrics[] = [];
    if (format === 'full') {
        for (let c = 0; c < 256; c++)
            metrics.push({ leftSpacing: stream.i32(), width: stream.i32(), rightSpacing: stream.i32() });
    } else {
        for (let c = 0; c < 256; c++)
            metrics.push({ leftSpacing: 0, width: stream.u8(), rightSpacing: 0 });
    }
    const offsets = new Uint32Array(256);
    for (let c = 0; c < 256; c++)
        offsets[c] = stream.u32();
    return { metrics, offsets };
}

function isValidGlyphMetrics(m: LodFontMetrics): boolean {
    return m.width >= MIN_GLYPH_WIDTH && m.width <= MAX_GLYPH_WIDTH &&
        m.leftSpacing <= MAX_GLYPH_SPACING && m.rightSpacing <= MAX_GLYPH_SPACING;
}

function expectedFontSize(blob: Blob, format: AtlasFormat): number | undefined {
    const atlasSize = format === 'full' ? FONT_ATLAS_SIZE : FONT_ATLAS_COMPACT_SIZE;
    if (blob.size < FONT_HEADER_SIZE + atlasSize)
        return undefined;
    const stream = new BinaryReader(blob.bytes);
    const header = stream.bytes(FONT_HEADER_SIZE);
    const [firstChar, lastChar, f3, f4, f5, height, f7, f8] = header;
    const tailIsZero = header.subarray(8).every(b => b === 0); // paletteCount and palettes.
    if (!(firstChar <= lastChar && f3 === 8 && f4 === 0 && f5 === 0 && height >= MIN_GLYPH_HEIGHT &&
          height <= MAX_GLYPH_HEIGHT && f7 === 0 && f8 === 0 && tailIsZero))
        return undefined;

    const { metrics } = readFontAtlas(stream, format);
    let pixelsSize = 0;
    for (let c = firstChar; c <= lastChar; c++) {
        if (!isValidGlyphMetrics(metrics[c]))
            return undefined;
        pixelsSize += height * metrics[c].width;
    }
    return FONT_HEADER_SIZE + atlasSize + pixelsSize;
}

function fontFormat(blob: Blob): AtlasFormat | undefined {
    for (const format of ['full', 'compact'] as const) {
        const size = expectedFontSize(blob, format);
        if (size !== undefined && blob.size >= size) // Some Russian MM6 and MM7 fonts have a stray byte after the glyphs.
            return format;
    }
    return undefined;
}

export function detectFont(blob: Blob): boolean {
    return fontFormat(blob) !== undefined;
}

export function decodeFont(blob: Blob): LodFont {
    const format = fontFormat(blob);
    if (!format)
        throw new Exception(`Cannot decode LOD entry '${blob.displayPath}' as LOD font`);

    const stream = new BinaryReader(blob.bytes, blob.displayPath);
    const header = stream.bytes(FONT_HEADER_SIZE);
    const firstChar = header[0];
    const lastChar = header[1];
    const height = header[5];
    const { metrics, offsets } = readFontAtlas(stream, format);
    const pixels = stream.rest();

    for (let c = 0; c < 256; c++) {
        if (c < firstChar || c > lastChar) {
            metrics[c] = { leftSpacing: 0, width: 0, rightSpacing: 0 };
            offsets[c] = 0;
            continue;
        }
        if (offsets[c] + height * metrics[c].width > pixels.length)
            throw new Exception(`Cannot decode LOD entry '${blob.displayPath}': invalid glyph for character #${c}`);
    }
    return new LodFont(firstChar, lastChar, height, metrics, offsets, pixels);
}
