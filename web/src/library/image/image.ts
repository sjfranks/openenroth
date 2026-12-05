/** 8-bit indexed image, `GrayscaleImage` in the C++ code. */
export class GrayscaleImage {
    constructor(readonly width: number, readonly height: number, readonly pixels: Uint8Array = new Uint8Array(width * height)) {}
}

/** RGBA image with the same memory layout as canvas `ImageData`. */
export class RgbaImage {
    constructor(readonly width: number, readonly height: number, readonly pixels: Uint8ClampedArray = new Uint8ClampedArray(width * height * 4)) {}

    get isEmpty(): boolean {
        return this.width === 0 || this.height === 0;
    }
}

/** 256 colors, packed as `0xAABBGGRR` so that a `Uint32Array` over `RgbaImage.pixels` takes them directly. */
export class Palette {
    readonly colors = new Uint32Array(256);

    static fromRgb(raw: Uint8Array): Palette {
        const result = new Palette();
        for (let i = 0; i < 256; i++)
            result.colors[i] = packColor(raw[i * 3], raw[i * 3 + 1], raw[i * 3 + 2], 255);
        return result;
    }

    clone(): Palette {
        const result = new Palette();
        result.colors.set(this.colors);
        return result;
    }
}

export function packColor(r: number, g: number, b: number, a: number): number {
    return ((a << 24) | (b << 16) | (g << 8) | r) >>> 0;
}

export function makeRgbaImage(image: GrayscaleImage, palette: Palette): RgbaImage {
    const result = new RgbaImage(image.width, image.height);
    const dst = new Uint32Array(result.pixels.buffer);
    for (let i = 0; i < image.pixels.length; i++)
        dst[i] = palette.colors[image.pixels[i]];
    return result;
}
