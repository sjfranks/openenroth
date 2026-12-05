import assert from 'node:assert/strict';
import { deflateSync } from 'node:zlib';
import { test } from 'node:test';

import { LodReader, LodVersion, detectLod } from '../src/library/lod/lodReader.js';
import * as lod from '../src/library/lodFormats/lodFormats.js';
import { Blob } from '../src/utility/blob.js';
import { makeCompressedMm7, makeLod, makeLodImage } from './lodTestUtils.js';

test('LodReader lists and reads entries case-insensitively', () => {
    const data = makeLod('MMVII', [['Foo.txt', new Uint8Array([1, 2, 3])], ['bar', new Uint8Array([4])]]);
    const reader = new LodReader(new Blob(data, 'test.lod'));
    assert.equal(reader.info.version, LodVersion.MM7);
    assert.equal(reader.info.rootName, 'icons');
    assert.deepEqual(reader.ls(), ['bar', 'foo.txt']);
    assert.ok(reader.exists('FOO.TXT'));
    assert.deepEqual([...reader.read('foo.txt').bytes], [1, 2, 3]);
    assert.deepEqual([...reader.read('BAR').bytes], [4]);
    assert.equal(reader.read('BAR').displayPath, 'test.lod/BAR');
    assert.ok(detectLod(new Blob(data)));
});

test('LodReader rejects duplicates unless allowed', () => {
    const data = makeLod('MMVI', [['a', new Uint8Array([1])], ['A', new Uint8Array([2])]]);
    assert.throws(() => new LodReader(new Blob(data)), /duplicate/);
    const reader = new LodReader(new Blob(data), { allowDuplicates: true });
    assert.deepEqual([...reader.read('a').bytes], [1]);
});

test('LodReader rejects non-LOD data', () => {
    assert.throws(() => new LodReader(new Blob(new Uint8Array(400))), /not a valid LOD/);
    assert.ok(!detectLod(new Blob(new Uint8Array(400))));
});

test('MM7 compressed data unpacks', async () => {
    const payload = new TextEncoder().encode('hello hello hello');
    const result = await lod.decodeMaybeCompressed(new Blob(makeCompressedMm7(payload)));
    assert.equal(new TextDecoder().decode(result.bytes), 'hello hello hello');
});

test('Uncompressed data passes through', async () => {
    const payload = new Uint8Array([9, 8, 7]);
    assert.deepEqual([...(await lod.decodeMaybeCompressed(new Blob(payload))).bytes], [9, 8, 7]);
});

test('Data with a broken zlib checksum still unpacks', async () => {
    const payload = new TextEncoder().encode('checksum');
    const entry = makeCompressedMm7(payload);
    entry[entry.length - 1] ^= 0xFF;
    const result = await lod.decodeMaybeCompressed(new Blob(entry));
    assert.equal(new TextDecoder().decode(result.bytes), 'checksum');
});

test('LOD image decodes with its palette', async () => {
    const pixels = new Uint8Array([0, 1, 2, 3]);
    const palette = new Uint8Array(0x300);
    palette.set([10, 20, 30], 3);
    const blob = new Blob(makeLodImage('img', 2, 2, pixels, palette, 512));
    assert.ok(lod.detectImage(blob));
    const image = await lod.decodeImage(blob);
    assert.equal(image.image.width, 2);
    assert.deepEqual([...image.image.pixels], [0, 1, 2, 3]);
    assert.ok(image.zeroIsTransparent);
    assert.equal(image.palette.colors[1], 0xFF1E140A);
});

test('Truncated zlib data is rejected', async () => {
    const pixels = new Uint8Array(64).fill(5);
    const compressed = deflateSync(pixels).subarray(0, 5);
    const entry = makeCompressedMm7(pixels);
    const broken = new Uint8Array([...entry.subarray(0, 16), ...compressed]);
    new DataView(broken.buffer).setUint32(8, compressed.length, true);
    await assert.rejects(lod.decodeMaybeCompressed(new Blob(broken)));
});
