/**
 * Byte buffer with a display path, the TypeScript counterpart of `Blob` in `Utility/Memory/Blob.h`. Sub-blobs share
 * the underlying memory.
 */
export class Blob {
    constructor(readonly bytes: Uint8Array, readonly displayPath: string = '') {}

    get size(): number {
        return this.bytes.length;
    }

    subBlob(offset: number, size: number = this.bytes.length - offset): Blob {
        return new Blob(this.bytes.subarray(offset, offset + size), this.displayPath);
    }

    withDisplayPath(displayPath: string): Blob {
        return new Blob(this.bytes, displayPath);
    }

    str(): string {
        return new TextDecoder('latin1').decode(this.bytes);
    }
}
