/** Grid cell size in world units. */
export const TILE_SIZE = 512;

/**
 * Port of `gridToWorld`. Y points north and x points east in the world, while grid y points south. `(0, 0)` is the
 * center of the map.
 */
export function gridToWorld(gx: number, gy: number): [number, number] {
    return [(gx - 64) * TILE_SIZE, (64 - gy) * TILE_SIZE];
}

/** Port of `worldToGrid`, truncating towards negative infinity like the `sar` in the original exe. */
export function worldToGrid(x: number, y: number): [number, number] {
    return [(Math.floor(x) >> 9) + 64, 63 - (Math.floor(y) >> 9)];
}

/** Heights of the outdoor terrain, the height part of `OutdoorTerrain`. */
export class OutdoorTerrain {
    constructor(private readonly _heightMap: Uint8Array) {}

    heightByGrid(gx: number, gy: number): number {
        if (gx < 0 || gy < 0 || gx >= 128 || gy >= 128)
            return 0;
        return 32 * this._heightMap[gy * 128 + gx];
    }

    /** Port of `OutdoorTerrain::heightByPos`, which splits a sloped cell into two triangles along a diagonal. */
    heightByPos(x: number, y: number): number {
        const [gx, gy] = worldToGrid(x, y);
        const [v0x, v0y] = gridToWorld(gx, gy);
        const v1y = gridToWorld(gx + 1, gy + 1)[1];
        const v1x = v0x + TILE_SIZE;
        const z00 = this.heightByGrid(gx, gy);
        const z01 = this.heightByGrid(gx, gy + 1);
        const z10 = this.heightByGrid(gx + 1, gy);
        const z11 = this.heightByGrid(gx + 1, gy + 1);
        if (z00 === z10 && z10 === z11 && z11 === z01)
            return z00;

        let originz: number, lz: number, rz: number, lpos: number, rpos: number;
        if (Math.abs(v0y - y) >= Math.abs(x - v0x)) {
            originz = z01;
            lz = z11;
            rz = z00;
            lpos = x - v0x;
            rpos = y - v1y;
        } else {
            originz = z10;
            lz = z00;
            rz = z11;
            lpos = v1x - x;
            rpos = v0y - y;
        }
        return originz + rpos * (rz - originz) / 512 + lpos * (lz - originz) / 512;
    }
}
