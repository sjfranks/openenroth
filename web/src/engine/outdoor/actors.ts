import { Billboard } from '../graphics/outdoorRenderer.js';
import { SpriteCache } from '../graphics/spriteCache.js';
import { ActorAnimation, MonsterList } from '../monsterList.js';
import { MonsterStats } from '../monsterStats.js';
import { octantImage, SPRITE_FRAME_CENTER, spriteOctant, SpriteFrameTable } from '../spriteFrameTable.js';
import { BinaryReader } from '../../utility/binaryReader.js';
import { OdmLocation } from './odm.js';

const LOCATION_HEADER_SIZE = 40;
const REVEALED_CELLS_SIZE = 88 * 11;
const ACTOR_SIZE = 0x344;

/** `AIState` values used here. */
const AI_STATE_DYING = 4;
const AI_STATE_DEAD = 5;
const AI_STATE_REMOVED = 11;
const AI_STATE_SUMMONED = 17;
const AI_STATE_DISABLED = 19;

export interface DeltaActor {
    npcId: number;
    monsterId: number;
    position: [number, number, number];
    /** 2048 per turn. */
    yaw: number;
    aiState: number;
    animation: ActorAnimation;
    /** In ticks. */
    actionTime: number;
    /** Index into `placemon.txt`, or 0. */
    uniqueNameIndex: number;
}

/**
 * Reads the actors of an outdoor map delta, the `.ddm` that `OutdoorDelta_MM7` describes.
 *
 * @param data                      Uncompressed `.ddm`.
 * @param location                  The map, its face and decoration counts size the arrays before the actors.
 * @param displayPath               Path for error messages.
 * @return                          Actors of the delta.
 */
export function parseDeltaActors(data: Uint8Array, location: OdmLocation, displayPath = ''): DeltaActor[] {
    const stream = new BinaryReader(data, displayPath);
    const totalFaces = location.models.reduce((sum, model) => sum + model.faces.length, 0);
    stream.skip(LOCATION_HEADER_SIZE + 2 * REVEALED_CELLS_SIZE + 4 * totalFaces + 2 * location.decorations.length);
    const count = stream.u32();
    const result: DeltaActor[] = [];
    for (let i = 0; i < count; i++) {
        const actor = new BinaryReader(stream.bytes(ACTOR_SIZE), displayPath);
        actor.skip(32);
        const npcId = actor.i16();
        actor.skip(96 - actor.position);
        const monsterId = actor.u16();
        actor.skip(142 - actor.position);
        const position: [number, number, number] = [actor.i16(), actor.i16(), actor.i16()];
        actor.skip(154 - actor.position);
        const yaw = actor.u16();
        actor.skip(176 - actor.position);
        const aiState = actor.i16();
        const animation = actor.u16() as ActorAnimation;
        actor.skip(184 - actor.position);
        const actionTime = actor.u32();
        actor.skip(0x334 - actor.position);
        const uniqueNameIndex = actor.i32();
        result.push({ npcId, monsterId, position, yaw, aiState, animation, actionTime, uniqueNameIndex });
    }
    return result;
}

/**
 * Port of `Actor::GetDisplayName`, except for NPCs, whose names live in the NPC data that isn't ported.
 *
 * @return                          Name for the status bar, or `undefined` for NPCs.
 */
function displayName(actor: DeltaActor, stats: MonsterStats): string | undefined {
    if (actor.uniqueNameIndex)
        return stats.uniqueName(actor.uniqueNameIndex);
    if (actor.npcId)
        return undefined;
    return stats.name(actor.monsterId);
}

/** Actors of an outdoor map, the drawing part of `OutdoorLocation::PrepareActorsDrawList`. */
export class Actors {
    private readonly _actors: { actor: DeltaActor; spriteIds: number[]; radius: number; height: number; label?: string }[];

    /**
     * @param actors                    Actors of the map.
     * @param monsters                  Monster list, for the sprites and sizes.
     * @param stats                     Monster names, `null` leaves actors without status bar names.
     * @param frames                    Sprite frame table.
     * @param sprites                   Sprite images.
     */
    constructor(actors: DeltaActor[], monsters: MonsterList, stats: MonsterStats | null, private readonly _frames: SpriteFrameTable,
                private readonly _sprites: SpriteCache) {
        this._actors = actors
            .filter(actor => actor.aiState !== AI_STATE_REMOVED && actor.aiState !== AI_STATE_DISABLED)
            .map(actor => {
                const monster = monsters.monster(actor.monsterId);
                return {
                    actor,
                    spriteIds: (monster?.spriteNames ?? []).map(name => _frames.spriteId(name)),
                    radius: monster?.radius ?? 0,
                    height: monster?.height ?? 0,
                    label: stats ? displayName(actor, stats) : undefined,
                };
            });
    }

    /** @return                         Actors that block the party, as `CollideWithActor` sees them. */
    cylinders(): { x: number; y: number; z: number; radius: number; height: number }[] {
        const passable = [AI_STATE_DYING, AI_STATE_DEAD, AI_STATE_SUMMONED];
        return this._actors
            .filter(({ actor, radius }) => !passable.includes(actor.aiState) && radius > 0)
            .map(({ actor, radius, height }) => ({ x: actor.position[0], y: actor.position[1], z: actor.position[2], radius, height }));
    }

    /**
     * @param cameraX                   Camera x.
     * @param cameraY                   Camera y.
     * @param ticks                     Time since the map was loaded, in ticks.
     * @param maxDistance               Actors further away are not drawn.
     * @return                          Billboards of the actors whose images are loaded.
     */
    billboards(cameraX: number, cameraY: number, ticks: number, maxDistance: number): Billboard[] {
        const result: Billboard[] = [];
        this._actors.forEach(({ actor, spriteIds, label }, i) => {
            const [x, y, z] = actor.position;
            if (Math.abs(x - cameraX) > maxDistance || Math.abs(y - cameraY) > maxDistance)
                return;
            const time = actor.animation === ActorAnimation.WALKING ? i * 32 + ticks : actor.actionTime + ticks;
            const frame = this._frames.frames[this._frames.frameIndex(spriteIds[actor.animation] ?? 0, time)];
            if (!frame || frame.spriteName.toLowerCase() === 'null')
                return;
            const image = octantImage(frame, spriteOctant(actor.yaw, x - cameraX, y - cameraY));
            const sprite = this._sprites.sprite(image.name, frame.paletteId);
            if (!sprite)
                return;
            const width = sprite.width * frame.scale;
            const height = sprite.height * frame.scale;
            result.push({
                x, y, z: frame.flags & SPRITE_FRAME_CENTER ? z - height / 2 : z,
                width, height, mirror: image.mirror, texture: sprite.texture, label,
            });
        });
        return result;
    }
}
