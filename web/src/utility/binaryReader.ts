import { Exception } from './exception.js';

/**
 * Little-endian reader over a byte buffer, used to deserialize the packed `_MM6`/`_MM7`/`_MM8` snapshot structs.
 */
export class BinaryReader {
    private readonly _view: DataView;
    private _pos = 0;

    constructor(private readonly _bytes: Uint8Array, private readonly _displayPath = '') {
        this._view = new DataView(_bytes.buffer, _bytes.byteOffset, _bytes.byteLength);
    }

    get position(): number {
        return this._pos;
    }

    get remaining(): number {
        return this._bytes.length - this._pos;
    }

    skip(count: number): void {
        this.ensure(count);
        this._pos += count;
    }

    u8(): number {
        this.ensure(1);
        return this._view.getUint8(this._pos++);
    }

    i16(): number {
        this.ensure(2);
        const result = this._view.getInt16(this._pos, true);
        this._pos += 2;
        return result;
    }

    u16(): number {
        this.ensure(2);
        const result = this._view.getUint16(this._pos, true);
        this._pos += 2;
        return result;
    }

    i32(): number {
        this.ensure(4);
        const result = this._view.getInt32(this._pos, true);
        this._pos += 4;
        return result;
    }

    u32(): number {
        this.ensure(4);
        const result = this._view.getUint32(this._pos, true);
        this._pos += 4;
        return result;
    }

    bytes(count: number): Uint8Array {
        this.ensure(count);
        const result = this._bytes.subarray(this._pos, this._pos + count);
        this._pos += count;
        return result;
    }

    rest(): Uint8Array {
        return this.bytes(this.remaining);
    }

    /**
     * @param size                      Size of the fixed-size char array.
     * @return                          Contents of the array up to the first zero byte, decoded as latin1.
     */
    fixedString(size: number): string {
        const raw = this.bytes(size);
        const end = raw.indexOf(0);
        return latin1(end === -1 ? raw : raw.subarray(0, end));
    }

    private ensure(count: number): void {
        if (this._pos + count > this._bytes.length)
            throw new Exception(`Unexpected end of stream when reading '${this._displayPath}', requested ${count} bytes at offset ${this._pos}, have ${this.remaining}`);
    }
}

export function latin1(bytes: Uint8Array): string {
    let result = '';
    for (const b of bytes)
        result += String.fromCharCode(b);
    return result;
}
