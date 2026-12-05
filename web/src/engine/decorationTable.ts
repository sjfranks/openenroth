import { BinaryReader } from '../utility/binaryReader.js';

export const DECORATION_DATA_MOVE_THROUGH = 0x0001;
export const DECORATION_DATA_DONT_DRAW = 0x0002;
export const DECORATION_DATA_EMITS_FIRE = 0x0080;

const ENTRY_SIZE_MM7 = 84;

export interface DecorationData {
    internalName: string;
    hint: string;
    height: number;
    radius: number;
    spriteId: number;
    flags: number;
}

/** Port of `DecorationTable`, read from `ddeclist.bin` in events.lod. */
export class DecorationTable {
    private readonly _idByName = new Map<string, number>();

    constructor(readonly decorations: DecorationData[]) {
        decorations.forEach((d, i) => {
            const key = d.internalName.toLowerCase();
            if (!this._idByName.has(key))
                this._idByName.set(key, i);
        });
    }

    static parse(data: Uint8Array): DecorationTable {
        const stream = new BinaryReader(data, 'ddeclist.bin');
        const count = stream.u32();
        const decorations: DecorationData[] = [];
        for (let i = 0; i < count; i++) {
            const start = stream.position;
            const internalName = stream.fixedString(32);
            const hint = stream.fixedString(32);
            stream.skip(2); // Type.
            const height = stream.u16();
            const radius = stream.i16();
            stream.skip(2); // Light radius.
            const spriteId = stream.u16();
            const flags = stream.u16();
            stream.skip(ENTRY_SIZE_MM7 - (stream.position - start));
            decorations.push({ internalName, hint, height, radius, spriteId, flags });
        }
        return new DecorationTable(decorations);
    }

    /** @return                         Id of the decoration with the given internal name, 0 if there is none. */
    decorationId(name: string): number {
        return this._idByName.get(name.toLowerCase()) ?? 0;
    }

    decoration(id: number): DecorationData {
        return this.decorations[id] ?? this.decorations[0];
    }
}
