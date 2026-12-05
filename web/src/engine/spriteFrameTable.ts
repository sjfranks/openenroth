import { BinaryReader } from '../utility/binaryReader.js';

export const SPRITE_FRAME_HAS_MORE = 0x1;
export const SPRITE_FRAME_IMAGE1 = 0x10;
export const SPRITE_FRAME_CENTER = 0x20;
const SPRITE_FRAME_MIRROR_0 = 0x100;

const ENTRY_SIZE_MM7 = 60;

/** Game time ticks per real time second, `Duration::TICKS_PER_REALTIME_SECOND`. */
export const TICKS_PER_REALTIME_SECOND = 128;

export interface SpriteFrame {
    spriteName: string;
    textureName: string;
    scale: number;
    flags: number;
    paletteId: number;
    /** In ticks. */
    frameLength: number;
    /** In ticks. */
    animationLength: number;
}

/** Port of `SpriteFrameTable`, read from `dsft.bin` in events.lod. */
export class SpriteFrameTable {
    /**
     * @param frames                    Sprite frames.
     * @param eframes                   Frame ids sorted by sprite name, case-insensitive.
     */
    constructor(readonly frames: SpriteFrame[], private readonly _eframes: number[] = []) {}

    static parse(data: Uint8Array): SpriteFrameTable {
        const stream = new BinaryReader(data, 'dsft.bin');
        const frameCount = stream.u32();
        const eframeCount = stream.u32();
        const frames: SpriteFrame[] = [];
        for (let i = 0; i < frameCount; i++) {
            const start = stream.position;
            const spriteName = stream.fixedString(12);
            const textureName = stream.fixedString(12);
            stream.skip(16); // Hardware sprite ids.
            const scale = stream.i32() / 65536;
            const flags = stream.i32();
            stream.skip(2); // Glow radius.
            const paletteId = stream.i16();
            stream.skip(2); // Palette index.
            const frameLength = stream.i16() * 8;
            const animationLength = stream.i16() * 8;
            stream.skip(ENTRY_SIZE_MM7 - (stream.position - start));
            frames.push({ spriteName, textureName, scale, flags, paletteId, frameLength, animationLength });
        }
        const eframes: number[] = [];
        for (let i = 0; i < eframeCount; i++)
            eframes.push(stream.u16());
        return new SpriteFrameTable(frames, eframes);
    }

    /**
     * Port of `SpriteFrameTable::FastFindSprite`.
     *
     * @param name                      Sprite name, case-insensitive.
     * @return                          Id of the frame the sorted index finds for this name, or 0 if there is none.
     */
    spriteId(name: string): number {
        const key = name.toLowerCase();
        let lo = 0, hi = this._eframes.length;
        while (lo < hi) {
            const mid = (lo + hi) >> 1;
            if ((this.frames[this._eframes[mid]]?.spriteName.toLowerCase() ?? '') < key)
                lo = mid + 1;
            else
                hi = mid;
        }
        const id = this._eframes[lo];
        return id !== undefined && this.frames[id]?.spriteName.toLowerCase() === key ? id : 0;
    }

    /** Port of `SpriteFrameTable::GetFrame`. */
    frameIndex(spriteId: number, ticks: number): number {
        const first = this.frames[spriteId];
        if (!first || !(first.flags & SPRITE_FRAME_HAS_MORE) || !first.animationLength)
            return spriteId;
        let index = spriteId;
        for (let t = ticks % first.animationLength; t >= this.frames[index].frameLength && (this.frames[index].flags & SPRITE_FRAME_HAS_MORE); index++)
            t -= this.frames[index].frameLength;
        return index;
    }

    /** All frames of the animation that starts at `spriteId`. */
    animation(spriteId: number): number[] {
        const result = [spriteId];
        for (let i = spriteId; this.frames[i] && (this.frames[i].flags & SPRITE_FRAME_HAS_MORE) && i + 1 < this.frames.length; i++)
            result.push(i + 1);
        return result;
    }
}

/**
 * Port of `octantImageName` and the `SPRITE_FRAME_IMAGE1` case of `InitializeSprite`.
 *
 * @param frame                         Sprite frame.
 * @param octant                        Octant the frame is seen from, in `[0, 7]`.
 * @return                              Image name in sprites.lod, and whether to draw it mirrored.
 */
export function octantImage(frame: SpriteFrame, octant: number): { name: string; mirror: boolean } {
    if (frame.flags & SPRITE_FRAME_IMAGE1)
        return { name: frame.textureName, mirror: false };
    const mirror = (frame.flags & (SPRITE_FRAME_MIRROR_0 << octant)) !== 0;
    return { name: `${frame.textureName}${mirror ? (8 - octant) % 8 : octant}`, mirror };
}

/**
 * Port of the octant formula of `PrepareDecorationsRenderList_BLV`, with angles in units of 2048 per turn like
 * `TrigLUT`.
 *
 * @param yaw                           Yaw of the object, 2048 per turn.
 * @param dx                            Object x minus camera x.
 * @param dy                            Object y minus camera y.
 * @return                              Octant in `[0, 7]`.
 */
export function spriteOctant(yaw: number, dx: number, dy: number): number {
    const atan = Math.round(Math.atan2(dy, dx) / (2 * Math.PI) * 2048) & 2047;
    return ((1024 + yaw + 128 - atan) >> 8) & 7;
}
