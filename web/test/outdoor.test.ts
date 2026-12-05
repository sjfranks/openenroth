import assert from 'node:assert/strict';
import { test } from 'node:test';

import { mapToGlobalTileId, parseOdm, FACE_IS_INVISIBLE } from '../src/engine/outdoor/odm.js';
import { gridToWorld, OutdoorTerrain, worldToGrid } from '../src/engine/outdoor/outdoorTerrain.js';
import { Party } from '../src/engine/party.js';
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
    const party = new Party();
    party.update(new Set([InputAction.MOVE_FORWARD]), 1, terrain);
    assert.ok(Math.abs(party.x - 384) < 1e-6);
    assert.ok(Math.abs(party.y) < 1e-6);
    assert.equal(party.z, 64);
    party.update(new Set([InputAction.TURN_LEFT]), 1, terrain);
    assert.ok(Math.abs(party.yaw - Math.PI / 2) < 1e-6);
    party.update(new Set([InputAction.MOVE_FORWARD]), 1, terrain);
    assert.ok(Math.abs(party.y - 384) < 1e-6);
});
