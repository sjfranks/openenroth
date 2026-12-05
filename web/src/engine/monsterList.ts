import { BinaryReader } from '../utility/binaryReader.js';

const MONSTER_DESC_SIZE = 152;

/** `ActorAnimation` from `Engine/Objects/ActorEnums.h`. */
export enum ActorAnimation {
    STANDING = 0,
    WALKING = 1,
    ATTACK_MELEE = 2,
    ATTACK_RANGED = 3,
    GOT_HIT = 4,
    DYING = 5,
    DEAD = 6,
    BORED = 7,
}

export interface MonsterDesc {
    height: number;
    radius: number;
    internalName: string;
    /** Sprite names in the sprite frame table, by `ActorAnimation`. */
    spriteNames: string[];
}

/** Port of `MonsterList`, read from `dmonlist.bin` in events.lod. */
export class MonsterList {
    constructor(private readonly _monsters: MonsterDesc[]) {}

    static parse(data: Uint8Array): MonsterList {
        const stream = new BinaryReader(data, 'dmonlist.bin');
        const count = stream.u32();
        const monsters: MonsterDesc[] = [];
        for (let i = 0; i < count; i++) {
            const start = stream.position;
            const height = stream.u16();
            const radius = stream.u16();
            stream.skip(2 + 2 + 4 + 8); // Movement speed, to-hit radius, tint color, sounds.
            const internalName = stream.fixedString(32);
            const spriteNames: string[] = [];
            for (let j = 0; j < 8; j++)
                spriteNames.push(stream.fixedString(10));
            stream.skip(MONSTER_DESC_SIZE - (stream.position - start));
            monsters.push({ height, radius, internalName, spriteNames });
        }
        return new MonsterList(monsters);
    }

    /** @param id                       `MonsterId`, the first monster is 1. */
    monster(id: number): MonsterDesc | undefined {
        return this._monsters[id - 1];
    }
}
