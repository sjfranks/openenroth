export interface ZlibResult {
    data: Uint8Array;
    checksumError: boolean;
}

async function runStream(format: CompressionFormat, data: Uint8Array): Promise<Uint8Array> {
    const stream = new Blob([data as BlobPart]).stream().pipeThrough(new DecompressionStream(format));
    return new Uint8Array(await new Response(stream).arrayBuffer());
}

/**
 * Inflates zlib data. Some LOD entries carry a broken adler32 checksum over intact data, so when the zlib stream is
 * rejected the deflate payload is inflated again without the zlib framing.
 *
 * @param data                      zlib data.
 * @return                          Unpacked data, and whether it only unpacked without the zlib checksum.
 */
export async function uncompress(data: Uint8Array): Promise<ZlibResult> {
    try {
        return { data: await runStream('deflate', data), checksumError: false };
    } catch {
        if (data.length < 6)
            throw new Error('zlib data is too short');
        return { data: await runStream('deflate-raw', data.subarray(2, data.length - 4)), checksumError: true };
    }
}

/**
 * @param data                      Data to check.
 * @return                          Whether `data` starts with a valid zlib header.
 */
export function detect(data: Uint8Array): boolean {
    if (data.length < 2)
        return false;
    const cmf = data[0];
    const flg = data[1];
    return (cmf & 0x0F) === 8 && (cmf >> 4) <= 7 && ((cmf << 8) | flg) % 31 === 0;
}
