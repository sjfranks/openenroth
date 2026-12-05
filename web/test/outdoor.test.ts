import assert from 'node:assert/strict';
import { test } from 'node:test';

import { mapToGlobalTileId, parseOdm, FACE_IS_INVISIBLE } from '../src/engine/outdoor/odm.js';
import { gridToWorld, OutdoorTerrain, worldToGrid } from '../src/engine/outdoor/outdoorTerrain.js';
import { Party } from '../src/engine/party.js';
import { OutdoorCollisions, PARTY_RADIUS } from '../src/engine/outdoor/collisions.js';
import { PolygonType } from '../src/engine/outdoor/odm.js';
import { TileTable } from '../src/engine/tileTable.js';
import { InputAction } from '../src/io/inputAction.js';
import { makeOdm, makeTileTable } from './lodTestUtils.js';

const tiles = TileTable.parse(makeTileTable([
    { name: 'pending', tileset: 255, variant: 255 },
    { name: 'grastyl', tileset: 0, variant: 0 },
    { name: 'grastyl2', tileset: 0, variant: 1 },
    { name: 'wtrtyl', tileset: 5, variant: 0 },
    { name: 'dirttyl', tileset: 4, variant: 0 },
    { name: 'cobtyl', tileset: 10, variant: 0 },
]));

test('Tile table finds base tiles by tileset', () => {
    assert.equal(tiles.baseTileId(0), 1);
    assert.equal(tiles.baseTileId(5), 3);
    assert.equal(tiles.baseTileId(10), 5);
    assert.equal(tiles.baseTileId(7), 0);
    assert.equal(tiles.tile(2).textureName, 'grastyl2');
});

test('Local tile ids map to the location tilesets', () => {
    const base = [10, 100, 200, 300];
    assert.equal(mapToGlobalTileId(base, 5), 5);
    assert.equal(mapToGlobalTileId(base, 90), 10);
    assert.equal(mapToGlobalTileId(base, 91), 11);
    assert.equal(mapToGlobalTileId(base, 126), 100);
    assert.equal(mapToGlobalTileId(base, 233), 335);
    assert.equal(mapToGlobalTileId(base, 234), 0);
});

test('ODM parses terrain and models', () => {
    const data = makeOdm([0, 5, 4, 10], (x, y) => x + y, (x, y) => x < 64 ? 90 : 126, [{
        vertices: [[0, 0, 0], [100, 0, 0], [100, 100, 0], [0, 100, 0]],
        faces: [{ vertexIds: [0, 1, 2, 3], texture: 'Wall1' }, { vertexIds: [0, 1, 2], texture: 'hidden', attributes: FACE_IS_INVISIBLE }],
    }]);
    const location = parseOdm(data, tiles, 'test.odm');
    assert.equal(location.skyTexture, 'sky');
    assert.deepEqual(location.baseTileIds, [1, 3, 4, 5]);
    assert.equal(location.heightMap[3 * 128 + 2], 5);
    assert.equal(location.tileMap[0], 1);
    assert.equal(location.tileMap[100], 3);
    assert.equal(location.tileMap[127], 0); // The last column is outside the 127x127 tile map.
    assert.equal(location.models.length, 1);
    const [model] = location.models;
    assert.deepEqual([...model.vertices.slice(3, 6)], [100, 0, 0]);
    assert.equal(model.faces.length, 2);
    assert.deepEqual(model.faces[0].vertexIds, [0, 1, 2, 3]);
    assert.deepEqual(model.faces[0].textureUs, [0, 128, 0, 128]);
    assert.deepEqual(model.faces[0].normal, [0, 0, 1]);
    assert.equal(model.faces[0].texture, 'Wall1');
    assert.equal(model.faces[1].attributes, FACE_IS_INVISIBLE);
});

test('Grid and world coordinates round trip', () => {
    assert.deepEqual(gridToWorld(64, 64), [0, 0]);
    assert.deepEqual(worldToGrid(0, 0), [64, 63]);
    assert.deepEqual(worldToGrid(-1, -1), [63, 64]);
    assert.deepEqual(worldToGrid(...gridToWorld(10, 20).map(v => v + 1) as [number, number]), [10, 19]);
});

test('Terrain height interpolates over slopes', () => {
    const heights = new Uint8Array(128 * 128);
    for (let y = 0; y < 128; y++)
        for (let x = 0; x < 128; x++)
            heights[y * 128 + x] = x;
    const terrain = new OutdoorTerrain(heights);
    assert.equal(terrain.heightByGrid(10, 0), 320);
    assert.equal(terrain.heightByPos(0, 0), 32 * 64);
    assert.equal(terrain.heightByPos(256, -100), 32 * 64 + 16);
    const flat = new OutdoorTerrain(new Uint8Array(128 * 128).fill(3));
    assert.equal(flat.heightByPos(1234, -5678), 96);
});

test('Party walks forward at walk speed and follows the terrain', () => {
    const terrain = new OutdoorTerrain(new Uint8Array(128 * 128).fill(2));
    const world = { floorLevel: (x: number, y: number) => terrain.heightByPos(x, y), resolveWalls: (_fx: number, _fy: number, x: number, y: number): [number, number] => [x, y] };
    const party = new Party();
    party.placeAt(0, 0, world);
    party.update(new Set([InputAction.MOVE_FORWARD]), 1, world);
    assert.ok(Math.abs(party.x - 384) < 1e-6);
    assert.ok(Math.abs(party.y) < 1e-6);
    assert.equal(party.z, 64);
    party.update(new Set([InputAction.TURN_LEFT]), 1, world);
    assert.ok(Math.abs(party.yaw - Math.PI / 2) < 1e-6);
    party.update(new Set([InputAction.MOVE_FORWARD]), 1, world);
    assert.ok(Math.abs(party.y - 384) < 1e-6);
});

function boxLocation(): ReturnType<typeof parseOdm> {
    // A 600x600 platform 40 units high centered at (1000, 0), and a 400 high wall along x = -500.
    const data = makeOdm([0, 0, 0, 0], () => 0, () => 90, [{
        vertices: [[700, -300, 40], [1300, -300, 40], [1300, 300, 40], [700, 300, 40],
            [-500, -1000, 0], [-500, 1000, 0], [-500, 1000, 400], [-500, -1000, 400]],
        faces: [{ vertexIds: [0, 1, 2, 3], texture: 'top' }, { vertexIds: [4, 5, 6, 7], texture: 'wall' }],
    }]);
    const location = parseOdm(data, tiles);
    location.models[0].faces[0].polygonType = PolygonType.FLOOR;
    location.models[0].faces[1].polygonType = PolygonType.VERTICAL_WALL;
    location.models[0].faces[1].normal = [1, 0, 0];
    return location;
}

test('Floors of models are stood on, the terrain elsewhere', () => {
    const world = new OutdoorCollisions(boxLocation(), new OutdoorTerrain(new Uint8Array(128 * 128).fill(1)));
    assert.equal(world.floorLevel(0, 0, 0), 32);
    assert.equal(world.floorLevel(1000, 0, 40), 40);
    assert.equal(world.floorLevel(1000, 0, 0), 32); // The platform is above the party, the terrain is below it.
    assert.equal(world.floorLevel(1000, 0, 1000), 40);
});

test('The party steps onto a low platform and is stopped by a wall', () => {
    const world = new OutdoorCollisions(boxLocation(), new OutdoorTerrain(new Uint8Array(128 * 128)));
    const party = new Party();
    party.placeAt(500, 0, world);
    for (let i = 0; i < 10; i++)
        party.update(new Set([InputAction.MOVE_FORWARD]), 0.1, world);
    assert.equal(party.z, 40);
    assert.ok(party.x > 700);

    party.placeAt(-300, 0, world);
    party.yaw = Math.PI;
    for (let i = 0; i < 10; i++)
        party.update(new Set([InputAction.MOVE_FORWARD]), 0.1, world);
    assert.ok(Math.abs(party.x - (-500 + PARTY_RADIUS)) < 1e-3);
    assert.equal(party.z, 0);
});

test('The party falls off a platform', () => {
    const world = new OutdoorCollisions(boxLocation(), new OutdoorTerrain(new Uint8Array(128 * 128)));
    const party = new Party();
    party.placeAt(1000, 0, world);
    assert.equal(party.z, 40);
    party.yaw = -Math.PI / 2;
    for (let i = 0; i < 20; i++)
        party.update(new Set([InputAction.MOVE_FORWARD]), 0.1, world);
    assert.ok(party.y < -300);
    assert.equal(party.z, 0);
});
