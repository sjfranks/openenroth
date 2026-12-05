import { BinaryReader } from '../../utility/binaryReader.js';
import { Blob } from '../../utility/blob.js';
import { Exception } from '../../utility/exception.js';
import * as zlib from '../compression/zlib.js';

const ENTRY_SIZE = 52;

/** Port of `SndReader`. An SND file is a u32 entry count followed by the entries, there is no header. */
export class SndReader {
    private readonly _files = new Map<string, { offset: number; size: number; decompressedSize: number }>();

    /** @throw Exception                 If the data is not a valid SND. */
    constructor(private readonly _snd: Blob) {
        const stream = new BinaryReader(_snd.bytes, _snd.displayPath);
        const count = stream.u32();
        if (4 + count * ENTRY_SIZE > _snd.size)
            throw new Exception(`File '${_snd.displayPath}' is not a valid SND: entry table doesn't fit into the file`);
        for (let i = 0; i < count; i++) {
            const name = stream.fixedString(40);
            const offset = stream.u32();
            const size = stream.u32();
            const decompressedSize = stream.u32();
            const key = name.toLowerCase();
            if (this._files.has(key))
                throw new Exception(`File '${_snd.displayPath}' is not a valid SND: contains duplicate entries for '${key}'`);
            if (offset + size > _snd.size)
                throw new Exception(`File '${_snd.displayPath}' is not a valid SND: entry '${name}' points outside the SND file`);
            this._files.set(key, { offset, size, decompressedSize });
        }
    }

    exists(filename: string): boolean {
        return this._files.has(filename.toLowerCase());
    }

    /**
     * @return                          Sound data, unpacked. A corrupt entry that partly unpacks is not supported here,
     *                                  it throws.
     * @throw Exception                 If the entry doesn't exist or doesn't unpack.
     */
    async read(filename: string): Promise<Uint8Array> {
        const entry = this._files.get(filename.toLowerCase());
        if (!entry)
            throw new Exception(`Entry '${filename}' doesn't exist in SND file '${this._snd.displayPath}'`);
        const data = this._snd.bytes.subarray(entry.offset, entry.offset + entry.size);
        if (!entry.decompressedSize || entry.decompressedSize === entry.size)
            return data;
        const result = await zlib.uncompress(data);
        if (result.checksumError)
            console.warn(`Sound '${filename}' has a checksum that doesn't match its data, using the data anyway`);
        return result.data;
    }

    ls(): string[] {
        return [...this._files.keys()].sort();
    }
}
