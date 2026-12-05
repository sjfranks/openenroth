import assert from 'node:assert/strict';
import { test } from 'node:test';

import * as pcx from '../src/library/image/pcx.js';
import { Blob } from '../src/utility/blob.js';
import { makePcx } from './lodTestUtils.js';

test('8-bit PCX decodes to gray RGBA', () => {
    const data = makePcx(3, 2, (x, y) => x * 100 + y);
    const image = pcx.decode(new Blob(data));
    assert.equal(image.width, 3);
    assert.equal(image.height, 2);
    assert.deepEqual([...image.pixels.subarray(8, 12)], [200, 200, 200, 255]);
    assert.deepEqual([...image.pixels.subarray(12, 16)], [1, 1, 1, 255]);
    assert.deepEqual(pcx.decodeSize(new Blob(data)), { width: 3, height: 2 });
});

test('PCX with a bad magic byte is rejected', () => {
    const data = makePcx(2, 2, () => 0);
    data[0] = 0;
    assert.throws(() => pcx.decode(new Blob(data)), /starting byte/);
});
