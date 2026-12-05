import { BinaryReader } from '../utility/binaryReader.js';
import { Exception } from '../utility/exception.js';

/** Sound ids from `Engine/Data/SoundEnums.h`. */
export enum SoundId {
    ClickSkill = 24,
    Error = 27,
    StartMainChoice02 = 75,
}

const ENTRY_SIZE_MM6 = 112;
const ENTRY_SIZE_MM7 = 120;

/** Port of `SoundList`, read from `dsounds.bin` in events.lod. Maps sound ids to names in audio.snd. */
export class SoundList {
    private constructor(private readonly _names: Map<number, string>) {}

    /** Parses both the MM6 and the MM7 entry layouts, telling them apart by the entry size. */
    static parse(data: Uint8Array): SoundList {
        const stream = new BinaryReader(data, 'dsounds.bin');
        const count = stream.u32();
        const entrySize = count ? (data.length - 4) / count : ENTRY_SIZE_MM7;
        if (entrySize !== ENTRY_SIZE_MM6 && entrySize !== ENTRY_SIZE_MM7)
            throw new Exception(`dsounds.bin has an unexpected entry size of ${entrySize} bytes`);
        const names = new Map<number, string>();
        for (let i = 0; i < count; i++) {
            const name = stream.fixedString(32);
            const id = stream.u32();
            stream.skip(entrySize - 36);
            names.set(id, name);
        }
        return new SoundList(names);
    }

    name(id: number): string | undefined {
        return this._names.get(id);
    }
}
