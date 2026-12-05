import { Blob } from '../../utility/blob.js';
import { Exception } from '../../utility/exception.js';
import { RgbaImage } from './image.js';

const HEADER_SIZE = 128;

const PCX_VERSION_2_5 = 0;
const PCX_VERSION_NOT_VALID = 1;
const PCX_VERSION_3_0 = 5;

interface PcxHeader {
    compression: number;
    bpp: number;
    width: number;
    height: number;
    nplanes: number;
    bytesPerRow: number;
}

function decodeHeader(data: Blob): PcxHeader {
    if (data.size < HEADER_SIZE)
        throw new Exception(`PCX image '${data.displayPath}' too small, expected at least ${HEADER_SIZE} bytes, got ${data.size}`);
    const view = new DataView(data.bytes.buffer, data.bytes.byteOffset, data.bytes.byteLength);
    const manufacturer = view.getInt8(0);
    const version = view.getInt8(1);
    if (manufacturer !== 0x0a)
        throw new Exception(`Invalid PCX starting byte in image '${data.displayPath}'`);
    if (version < PCX_VERSION_2_5 || version === PCX_VERSION_NOT_VALID || version > PCX_VERSION_3_0)
        throw new Exception(`Invalid PCX version '${version}' in '${data.displayPath}'`);

    const header: PcxHeader = {
        compression: view.getInt8(2),
        bpp: view.getInt8(3),
        width: view.getInt16(8, true) - view.getInt16(4, true) + 1,
        height: view.getInt16(10, true) - view.getInt16(6, true) + 1,
        nplanes: view.getInt8(65),
        bytesPerRow: view.getInt16(66, true),
    };

    const bytesPerScanline = header.nplanes * header.bytesPerRow;
    if (bytesPerScanline < Math.floor((header.width * header.bpp * header.nplanes + 7) / 8) ||
        (!header.compression && bytesPerScanline > Math.floor((data.size - HEADER_SIZE) / header.height)))
        throw new Exception(`PCX header corrupted in '${data.displayPath}'`);
    if ((header.nplanes !== 3 && header.nplanes !== 1) || header.bpp !== 8)
        throw new Exception(`Unsupported PCX format in '${data.displayPath}', only 8-bit and 24-bit PCX images are supported`);
    return header;
}

export function decode(data: Blob): RgbaImage {
    const header = decodeHeader(data);
    const bytesPerScanline = header.nplanes * header.bytesPerRow;
    const result = new RgbaImage(header.width, header.height);
    const scanline = new Uint8Array(bytesPerScanline);
    const src = data.bytes;
    let pos = HEADER_SIZE;

    for (let y = 0; y < header.height; y++) {
        if (pos >= src.length)
            throw new Exception(`PCX image data is corrupted in '${data.displayPath}'`);

        if (header.compression) {
            let i = 0;
            while (i < bytesPerScanline && pos < src.length) {
                let run = 1;
                let value = src[pos++];
                if (value >= 0xc0 && pos < src.length) {
                    run = value & 0x3f;
                    value = src[pos++];
                }
                while (i < bytesPerScanline && run--)
                    scanline[i++] = value;
            }
        } else {
            const count = Math.min(bytesPerScanline, src.length - pos);
            scanline.set(src.subarray(pos, pos + count));
            pos += count;
        }

        let dst = y * header.width * 4;
        const stride = header.bytesPerRow;
        for (let x = 0; x < header.width; x++) {
            const r = scanline[x];
            result.pixels[dst++] = r;
            result.pixels[dst++] = header.nplanes === 1 ? r : scanline[x + stride];
            result.pixels[dst++] = header.nplanes === 1 ? r : scanline[x + stride * 2];
            result.pixels[dst++] = 255;
        }
    }
    return result;
}

export function decodeSize(data: Blob): { width: number; height: number } {
    const header = decodeHeader(data);
    return { width: header.width, height: header.height };
}
