import assert from 'node:assert/strict';
import { test } from 'node:test';

import { DECORATION_DATA_MOVE_THROUGH, DecorationTable } from '../src/engine/decorationTable.js';
import { LEVEL_DECORATION_INVISIBLE, parseOdm } from '../src/engine/outdoor/odm.js';
import { OutdoorCollisions, PARTY_RADIUS } from '../src/engine/outdoor/collisions.js';
import { OutdoorTerrain } from '../src/engine/outdoor/outdoorTerrain.js';
import { octantImage, SPRITE_FRAME_HAS_MORE, SPRITE_FRAME_IMAGE1, spriteOctant, SpriteFrameTable } from '../src/engine/spriteFrameTable.js';
import { TileTable } from '../src/engine/tileTable.js';
import * as lod from '../src/library/lodFormats/lodFormats.js';
import { Blob } from '../src/utility/blob.js';
import { makeDecorationList, makeOdm, makeSprite, makeSpriteFrames, makeTileTable } from './lodTestUtils.js';

test('Decoration table looks decorations up by internal name', () => {
    const table = DecorationTable.parse(makeDecorationList([
        { name: 'null', height: 0, radius: 0, spriteId: 0, flags: 0 },
        { name: 'Tree01', height: 400, radius: 30, spriteId: 5, flags: 0 },
        { name: 'flower', height: 20, radius: 10, spriteId: 6, flags: DECORATION_DATA_MOVE_THROUGH },
    ]));
    assert.equal(table.decorationId('tree01'), 1);
    assert.equal(table.decorationId('missing'), 0);
    assert.deepEqual(table.decoration(2), { internalName: 'flower', hint: '', height: 20, radius: 10, spriteId: 6, flags: DECORATION_DATA_MOVE_THROUGH });
});

test('Sprite frames animate over their length', () => {
    const frames = SpriteFrameTable.parse(makeSpriteFrames([
        { name: 'still', texture: 'still', scale: 1, flags: SPRITE_FRAME_IMAGE1, palette: 1 },
        { name: 'anim', texture: 'a', scale: 0.5, flags: SPRITE_FRAME_HAS_MORE, palette: 2, frameLength: 16, animationLength: 48 },
        { name: '', texture: 'b', scale: 0.5, flags: SPRITE_FRAME_HAS_MORE, palette: 2, frameLength: 16 },
        { name: '', texture: 'c', scale: 0.5, flags: 0, palette: 2, frameLength: 16 },
    ]));
    assert.equal(frames.frames[1].scale, 0.5);
    assert.equal(frames.frames[1].animationLength, 48);
    assert.equal(frames.frameIndex(0, 1000), 0);
    assert.equal(frames.frameIndex(1, 0), 1);
    assert.equal(frames.frameIndex(1, 20), 2);
    assert.equal(frames.frameIndex(1, 40), 3);
    assert.equal(frames.frameIndex(1, 50), 1);
    assert.deepEqual(frames.animation(1), [1, 2, 3]);
});

test('Sprite octants follow the angle to the camera and mirror', () => {
    // A decoration facing east (yaw 0), seen from the east, shows its front, octant 0. Seen from the west it shows its
    // back, octant 4, and seen from the north octant 6.
    assert.equal(spriteOctant(0, -1000, 0), 0);
    assert.equal(spriteOctant(0, 0, -1000), 6);
    assert.equal(spriteOctant(0, 1000, 0), 4);
    assert.equal(spriteOctant(512, -1000, 0), 2);
    const frame = { spriteName: '', textureName: 'tree', scale: 1, flags: 0x100 << 6, paletteId: 0, frameLength: 0, animationLength: 0 };
    assert.deepEqual(octantImage(frame, 6), { name: 'tree2', mirror: true });
    assert.deepEqual(octantImage(frame, 3), { name: 'tree3', mirror: false });
    assert.deepEqual(octantImage({ ...frame, flags: SPRITE_FRAME_IMAGE1 }, 5), { name: 'tree', mirror: false });
});

test('ODM decorations are parsed with their names', () => {
    const tiles = TileTable.parse(makeTileTable([{ name: 'pending', tileset: 255, variant: 255 }]));
    const location = parseOdm(makeOdm([0, 0, 0, 0], () => 0, () => 0, [], [
        { name: 'Tree01', position: [100, -200, 30], yaw: 512 },
        { name: 'hidden', position: [0, 0, 0], flags: LEVEL_DECORATION_INVISIBLE },
    ]), tiles);
    assert.equal(location.decorations.length, 2);
    assert.deepEqual(location.decorations[0], { name: 'Tree01', flags: 0, position: [100, -200, 30], yaw: 512, eventId: 0 });
    assert.equal(location.decorations[1].flags, LEVEL_DECORATION_INVISIBLE);
});

test('Solid decorations push the party out', () => {
    const tiles = TileTable.parse(makeTileTable([{ name: 'pending', tileset: 255, variant: 255 }]));
    const location = parseOdm(makeOdm([0, 0, 0, 0], () => 0, () => 0, []), tiles);
    const world = new OutdoorCollisions(location, new OutdoorTerrain(new Uint8Array(128 * 128)), [{ x: 0, y: 0, z: 0, radius: 30, height: 400 }]);
    const [x, y] = world.resolveWalls(-200, 0, -10, 0, 0, 192);
    assert.ok(Math.abs(x - (-30 - PARTY_RADIUS)) < 1e-6);
    assert.equal(y, 0);
});

test('LOD sprite decodes its lines', async () => {
    const sprite = await lod.decodeSprite(new Blob(makeSprite('s', 3, 2, 7, (x, y) => x + y * 3 + 1)));
    assert.equal(sprite.paletteId, 7);
    assert.deepEqual([...sprite.image.pixels], [1, 2, 3, 4, 5, 6]);
});
