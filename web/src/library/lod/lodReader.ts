import { BinaryReader } from '../../utility/binaryReader.js';
import { Blob } from '../../utility/blob.js';
import { Exception } from '../../utility/exception.js';

export enum LodVersion {
    MM6 = 'MMVI',
    MM6_GAME = 'GameMMVI',
    MM7 = 'MMVII',
    MM8 = 'MMVIII',
}

export interface LodInfo {
    version: LodVersion;
    description: string;
    rootName: string;
}

export interface LodOpenOptions {
    /** Allow duplicate entries, read only the 1st one. */
    allowDuplicates?: boolean;
}

const HEADER_SIZE = 256;
const ENTRY_SIZE_MM6 = 32;
const ENTRY_SIZE_MM8 = 76;

interface LodEntry {
    name: string;
    dataOffset: number;
    dataSize: number;
    numItems: number;
}

function fileEntrySize(version: LodVersion): number {
    return version === LodVersion.MM8 ? ENTRY_SIZE_MM8 : ENTRY_SIZE_MM6;
}

function parseVersion(raw: string): LodVersion | undefined {
    return Object.values(LodVersion).find(v => v === raw);
}

function readEntryMm6(stream: BinaryReader): LodEntry {
    const name = stream.fixedString(16);
    const dataOffset = stream.u32();
    const dataSize = stream.u32();
    stream.skip(4);
    const numItems = stream.u16();
    stream.skip(2);
    return { name, dataOffset, dataSize, numItems };
}

function readFileEntryMm8(stream: BinaryReader): LodEntry {
    const name = stream.fixedString(64);
    const dataOffset = stream.u32();
    const dataSize = stream.u32();
    stream.skip(4);
    return { name, dataOffset, dataSize, numItems: 0 };
}

interface LodHeader {
    signature: string;
    version: string;
    description: string;
    numDirectories: number;
}

function readHeader(stream: BinaryReader): LodHeader {
    const signature = stream.fixedString(4);
    const version = stream.fixedString(80);
    const description = stream.fixedString(80);
    stream.skip(8);
    const numDirectories = stream.u32();
    stream.skip(80);
    return { signature, version, description, numDirectories };
}

/**
 * Port of `LodReader`. LODs support a multi-directory structure, but vanilla games only ever had a single directory
 * each, so this class only looks into the first one.
 */
export class LodReader {
    private _info: LodInfo;
    private _files = new Map<string, { offset: number; size: number }>();

    /**
     * @param _lod                      LOD data.
     * @param options                   Open options.
     * @throw Exception                 If the provided data is not a valid LOD.
     */
    constructor(private readonly _lod: Blob, options: LodOpenOptions = {}) {
        if (_lod.size < HEADER_SIZE + ENTRY_SIZE_MM6)
            throw new Exception(`File '${_lod.displayPath}' is not a valid LOD: expected file size at least ${HEADER_SIZE + ENTRY_SIZE_MM6} bytes, got ${_lod.size} bytes`);

        const stream = new BinaryReader(_lod.bytes, _lod.displayPath);
        const header = readHeader(stream);
        if (header.signature !== 'LOD')
            throw new Exception(`File '${_lod.displayPath}' is not a valid LOD: expected signature 'LOD', got '${header.signature}'`);
        const version = parseVersion(header.version);
        if (version === undefined)
            throw new Exception(`File '${_lod.displayPath}' is not a valid LOD: version '${header.version}' is not recognized`);
        if (header.numDirectories !== 1) // All vanilla MM6/7/8 LODs use a single directory.
            throw new Exception(`File '${_lod.displayPath}' is not a valid LOD: expected a single directory, got '${header.numDirectories}' directories`);

        const root = readEntryMm6(stream);
        if (root.dataSize < root.numItems * fileEntrySize(version))
            throw new Exception(`File '${_lod.displayPath}' is not a valid LOD: invalid root directory index size`);
        if (root.dataOffset + root.dataSize > _lod.size)
            throw new Exception(`File '${_lod.displayPath}' is not a valid LOD: root directory index points outside the LOD file`);

        root.dataSize = _lod.size - root.dataOffset; // LODs that come with the Russian version of MM7 are broken.

        const dirStream = new BinaryReader(_lod.bytes.subarray(root.dataOffset, root.dataOffset + root.dataSize), _lod.displayPath);
        for (let i = 0; i < root.numItems; i++) {
            const entry = version === LodVersion.MM8 ? readFileEntryMm8(dirStream) : readEntryMm6(dirStream);
            if (entry.numItems !== 0)
                throw new Exception(`File '${_lod.displayPath}' is not a valid LOD: subdirectories are not supported, but '${entry.name}' is a subdirectory`);
            if (entry.dataOffset + entry.dataSize > root.dataSize)
                throw new Exception(`File '${_lod.displayPath}' is not a valid LOD: entry '${entry.name}' points outside the LOD file`);

            const key = entry.name.toLowerCase();
            if (this._files.has(key)) {
                if (!options.allowDuplicates)
                    throw new Exception(`File '${_lod.displayPath}' is not a valid LOD: contains duplicate entries for '${entry.name}'`);
                continue; // Keeps the first of duplicate entries.
            }
            this._files.set(key, { offset: root.dataOffset + entry.dataOffset, size: entry.dataSize });
        }

        this._info = { version, description: header.description, rootName: root.name };
    }

    get info(): LodInfo {
        return this._info;
    }

    exists(filename: string): boolean {
        return this._files.has(filename.toLowerCase());
    }

    /**
     * @param filename                  Name of the LOD file entry, case-insensitive.
     * @throw Exception                 If the entry doesn't exist.
     */
    read(filename: string): Blob {
        const region = this._files.get(filename.toLowerCase());
        if (!region)
            throw new Exception(`Entry '${filename}' doesn't exist in LOD file '${this._lod.displayPath}'`);
        return this._lod.subBlob(region.offset, region.size).withDisplayPath(this.displayPath(filename));
    }

    displayPath(filename: string): string {
        return `${this._lod.displayPath}/${filename}`;
    }

    ls(): string[] {
        return [...this._files.keys()].sort();
    }
}

export function detectLod(data: Blob): boolean {
    if (data.size < HEADER_SIZE + ENTRY_SIZE_MM6)
        return false;
    const header = readHeader(new BinaryReader(data.bytes));
    return header.signature === 'LOD' && parseVersion(header.version) !== undefined && header.numDirectories === 1;
}
