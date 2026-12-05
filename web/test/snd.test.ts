import assert from 'node:assert/strict';
import { test } from 'node:test';

import { SoundList } from '../src/engine/soundList.js';
import * as lod from '../src/library/lodFormats/lodFormats.js';
import { SndReader } from '../src/library/snd/sndReader.js';
import { Blob } from '../src/utility/blob.js';
import { makeBlockFont, makeSnd, makeSoundList } from './lodTestUtils.js';

test('SndReader reads plain and compressed entries', async () => {
    const reader = new SndReader(new Blob(makeSnd([['Click', new Uint8Array([1, 2, 3])], ['big.z', new Uint8Array(1000).fill(7)]])));
    assert.deepEqual(reader.ls(), ['big.z', 'click']);
    assert.deepEqual([...await reader.read('CLICK')], [1, 2, 3]);
    const big = await reader.read('big.z');
    assert.equal(big.length, 1000);
    assert.ok(big.every(b => b === 7));
    await assert.rejects(reader.read('missing'), /doesn't exist/);
});

test('SndReader rejects entries outside the file', () => {
    const data = makeSnd([['a', new Uint8Array([1])]]);
    new DataView(data.buffer).setUint32(4 + 40, 9999, true);
    assert.throws(() => new SndReader(new Blob(data)), /outside/);
});

test('SoundList maps ids to names', () => {
    const list = SoundList.parse(makeSoundList([[75, 'StartMainChoice02'], [27, 'error']]));
    assert.equal(list.name(75), 'StartMainChoice02');
    assert.equal(list.name(27), 'error');
    assert.equal(list.name(1), undefined);
});

test('LOD font decodes glyphs and clears the characters outside its range', () => {
    const font = lod.decodeFont(new Blob(makeBlockFont(10, 6)));
    assert.equal(font.height, 10);
    assert.equal(font.metrics[65].width, 6);
    assert.equal(font.metrics[10].width, 0);
    const glyph = font.glyph(65);
    assert.equal(glyph.pixels[0], 255);
    assert.equal(glyph.pixels[5], 1);
});
