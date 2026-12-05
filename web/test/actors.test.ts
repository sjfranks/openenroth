import assert from 'node:assert/strict';
import { test } from 'node:test';

import { ActorAnimation, MonsterList } from '../src/engine/monsterList.js';
import { MonsterStats } from '../src/engine/monsterStats.js';
import { Actors, parseDeltaActors } from '../src/engine/outdoor/actors.js';
import { SpriteCache } from '../src/engine/graphics/spriteCache.js';
import { parseOdm } from '../src/engine/outdoor/odm.js';
import { SpriteFrameTable } from '../src/engine/spriteFrameTable.js';
import { TileTable } from '../src/engine/tileTable.js';
import { makeDdm, makeMonsterList, makeOdm, makeSpriteFrames, makeTileTable } from './lodTestUtils.js';

test('Monster list looks monsters up by id, starting at 1', () => {
    const list = MonsterList.parse(makeMonsterList([
        { height: 200, radius: 50, name: 'Angel A', sprites: ['angsta', 'angwla'] },
        { height: 100, radius: 30, name: 'Goblin A', sprites: ['gobsta'] },
    ]));
    assert.deepEqual(list.monster(2), { height: 100, radius: 30, internalName: 'Goblin A', spriteNames: ['gobsta', '', '', '', '', '', '', ''] });
    assert.equal(list.monster(1)?.spriteNames[ActorAnimation.WALKING], 'angwla');
    assert.equal(list.monster(3), undefined);
});

test('Sprite ids are found by name through the sorted index', () => {
    const frames = SpriteFrameTable.parse(makeSpriteFrames([
        { name: 'null', texture: 'null', scale: 1, flags: 0, palette: 0 },
        { name: 'zebra', texture: 'z', scale: 1, flags: 0, palette: 0 },
        { name: 'Apple', texture: 'a', scale: 1, flags: 0, palette: 0 },
    ]));
    assert.equal(frames.spriteId('apple'), 2);
    assert.equal(frames.spriteId('ZEBRA'), 1);
    assert.equal(frames.spriteId('pear'), 0);
});

test('Delta actors are read past the face attributes and decoration flags', () => {
    const box = { vertices: [[0, 0, 0], [100, 0, 0], [100, 100, 0], [0, 100, 0]] as [number, number, number][],
        faces: [{ vertexIds: [0, 1, 2], texture: 'a' }, { vertexIds: [0, 2, 3], texture: 'a' }] };
    const tiles = TileTable.parse(makeTileTable([{ name: 'pending', tileset: 255, variant: 255 }]));
    const location = parseOdm(makeOdm([0, 0, 0, 0], () => 0, () => 0, [box, box], [{ name: 'tree', position: [0, 0, 0] }]), tiles);
    const actors = [
        { npcId: 0, monsterId: 7, position: [-1200, 3400, 96] as [number, number, number], yaw: 1536, aiState: 0, animation: ActorAnimation.STANDING, actionTime: 40, uniqueNameIndex: 3 },
        { npcId: 12, monsterId: 2, position: [10, -20, 0] as [number, number, number], yaw: 0, aiState: 11, animation: ActorAnimation.WALKING, actionTime: 0, uniqueNameIndex: 0 },
    ];
    assert.deepEqual(parseDeltaActors(makeDdm(4, 1, actors), location), actors);
});

test('Living actors block the party, dead ones do not', () => {
    const monsters = MonsterList.parse(makeMonsterList([{ height: 150, radius: 40, name: 'Goblin A', sprites: [] }]));
    const frames = SpriteFrameTable.parse(makeSpriteFrames([]));
    const actor = (aiState: number) => ({ npcId: 0, monsterId: 1, position: [aiState, 0, 0] as [number, number, number], yaw: 0, aiState,
        animation: ActorAnimation.STANDING, actionTime: 0, uniqueNameIndex: 0 });
    const actors = new Actors([actor(0), actor(5), actor(6), actor(11)], monsters, null, frames, new SpriteCache(async () => null, () => ({})));
    assert.deepEqual(actors.cylinders(), [{ x: 0, y: 0, z: 0, radius: 40, height: 150 }, { x: 6, y: 0, z: 0, radius: 40, height: 150 }]);
});

test('Monster names come from monsters.txt and unique names from placemon.txt', () => {
    const stats = MonsterStats.parse('h\r\nh\r\nh\r\nh\r\n1\t"Angel"\tAngel A\r\n2\tGoblin\tGoblin A\r\n', 'h\r\n3\t"Sir Hairy Cheeks"\r\n');
    assert.equal(stats.name(1), 'Angel');
    assert.equal(stats.name(2), 'Goblin');
    assert.equal(stats.uniqueName(3), 'Sir Hairy Cheeks');
    assert.equal(stats.name(9), '');
});
