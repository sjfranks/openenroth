import { FACE_ETHEREAL, OdmFace, OdmLocation, PolygonType } from './odm.js';
import { OutdoorTerrain } from './outdoorTerrain.js';

/** Party radius, `Party::radius`. */
export const PARTY_RADIUS = 37;
/** How far above the party's feet a floor can be and still be stepped onto. */
export const STEP_HEIGHT = 48;

interface Polygon {
    face: OdmFace;
    xs: Float32Array;
    ys: Float32Array;
    zs: Float32Array;
    min: [number, number, number];
    max: [number, number, number];
}

function makePolygon(face: OdmFace, vertices: Float32Array): Polygon {
    const n = face.vertexIds.length;
    const xs = new Float32Array(n), ys = new Float32Array(n), zs = new Float32Array(n);
    const min: [number, number, number] = [Infinity, Infinity, Infinity];
    const max: [number, number, number] = [-Infinity, -Infinity, -Infinity];
    face.vertexIds.forEach((id, i) => {
        xs[i] = vertices[id * 3];
        ys[i] = vertices[id * 3 + 1];
        zs[i] = vertices[id * 3 + 2];
        min[0] = Math.min(min[0], xs[i]); max[0] = Math.max(max[0], xs[i]);
        min[1] = Math.min(min[1], ys[i]); max[1] = Math.max(max[1], ys[i]);
        min[2] = Math.min(min[2], zs[i]); max[2] = Math.max(max[2], zs[i]);
    });
    return { face, xs, ys, zs, min, max };
}

/** Even-odd point in polygon test in the XY plane, `BLVFace::Contains` with `FACE_XY_PLANE` minus the slack. */
function containsXY(p: Polygon, x: number, y: number): boolean {
    let inside = false;
    for (let i = 0, j = p.xs.length - 1; i < p.xs.length; j = i++) {
        if ((p.ys[i] > y) !== (p.ys[j] > y) && x < (p.xs[j] - p.xs[i]) * (y - p.ys[i]) / (p.ys[j] - p.ys[i]) + p.xs[i])
            inside = !inside;
    }
    return inside;
}

/**
 * Collision data of an outdoor location: floors that the party can stand on and walls that block it.
 */
export class OutdoorCollisions {
    private readonly _floors: Polygon[] = [];
    private readonly _walls: Polygon[] = [];
    private readonly _cylinders: { x: number; y: number; z: number; radius: number; height: number }[] = [];

    /**
     * @param location                  Location with the models.
     * @param _terrain                  Terrain heights.
     * @param cylinders                 Solid decorations, as upright cylinders standing at `z`.
     */
    constructor(location: OdmLocation, private readonly _terrain: OutdoorTerrain,
                cylinders: { x: number; y: number; z: number; radius: number; height: number }[] = []) {
        this._cylinders = cylinders;
        for (const model of location.models) {
            for (const face of model.faces) {
                if (face.attributes & FACE_ETHEREAL || face.vertexIds.length < 3)
                    continue;
                const polygon = makePolygon(face, model.vertices);
                if (face.polygonType === PolygonType.FLOOR || face.polygonType === PolygonType.IN_BETWEEN_FLOOR_AND_WALL)
                    this._floors.push(polygon);
                else if (face.polygonType === PolygonType.VERTICAL_WALL || Math.abs(face.normal[2]) < 0.7)
                    this._walls.push(polygon);
            }
        }
    }

    /**
     * Port of `ODM_GetFloorLevel`: the highest floor at most 5 units above `z`, or the lowest floor if all of them
     * are higher, and never below the terrain.
     */
    floorLevel(x: number, y: number, z: number): number {
        const terrain = this._terrain.heightByPos(x, y);
        let current = terrain;
        for (const p of this._floors) {
            if (x < p.min[0] || x > p.max[0] || y < p.min[1] || y > p.max[1] || !containsXY(p, x, y))
                continue;
            const level = p.face.polygonType === PolygonType.FLOOR
                ? p.zs[0]
                : -(p.face.dist + p.face.normal[0] * x + p.face.normal[1] * y) / p.face.normal[2];
            if (current <= z + 5) {
                if (level >= current && level <= z + 5)
                    current = level;
            } else if (level < current) {
                current = level;
            }
        }
        return Math.max(terrain, current);
    }

    /**
     * Pushes a circle of `PARTY_RADIUS` at `(x, y)` out of the walls that overlap the party's height. A simplification
     * of the sweep in `Collisions.cpp`: walls are tested at the destination, which is enough at walking speeds.
     *
     * @param fromX                     Party x before the move, decides which side of a wall the party stays on.
     * @param fromY                     Party y before the move.
     * @param x                         Destination x.
     * @param y                         Destination y.
     * @param z                         Height of the party's feet.
     * @param height                    Height of the party.
     * @return                          Destination with the walls resolved.
     */
    resolveWalls(fromX: number, fromY: number, x: number, y: number, z: number, height: number): [number, number] {
        for (let pass = 0; pass < 3; pass++) {
            let moved = false;
            for (const p of this._walls) {
                if (p.max[2] <= z + STEP_HEIGHT || p.min[2] >= z + height)
                    continue;
                if (x < p.min[0] - PARTY_RADIUS || x > p.max[0] + PARTY_RADIUS || y < p.min[1] - PARTY_RADIUS || y > p.max[1] + PARTY_RADIUS)
                    continue;
                const pushed = pushOutOfWall(p, fromX, fromY, x, y);
                if (pushed) {
                    [x, y] = pushed;
                    moved = true;
                }
            }
            for (const c of this._cylinders) {
                if (c.z + c.height <= z + STEP_HEIGHT || c.z >= z + height)
                    continue;
                const dx = x - c.x, dy = y - c.y;
                const minDist = c.radius + PARTY_RADIUS;
                const dist = Math.hypot(dx, dy);
                if (dist >= minDist)
                    continue;
                const [nx, ny] = dist > 1e-3 ? [dx / dist, dy / dist] : normalize2(fromX - c.x, fromY - c.y);
                x = c.x + nx * minDist;
                y = c.y + ny * minDist;
                moved = true;
            }
            if (!moved)
                break;
        }
        return [x, y];
    }
}

/**
 * Pushes the party circle out of the wall's footprint, the segment between its two most distant XY points, to the side
 * of the segment that `(fromX, fromY)` is on, so that a move can't tunnel through.
 */
function pushOutOfWall(p: Polygon, fromX: number, fromY: number, x: number, y: number): [number, number] | null {
    let ax = p.xs[0], ay = p.ys[0], bx = ax, by = ay, best = -1;
    for (let i = 0; i < p.xs.length; i++) {
        for (let j = i + 1; j < p.xs.length; j++) {
            const d = (p.xs[i] - p.xs[j]) ** 2 + (p.ys[i] - p.ys[j]) ** 2;
            if (d > best) {
                best = d;
                ax = p.xs[i]; ay = p.ys[i]; bx = p.xs[j]; by = p.ys[j];
            }
        }
    }
    const dx = bx - ax, dy = by - ay;
    const len2 = dx * dx + dy * dy;
    const t = len2 > 0 ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / len2)) : 0;
    const cx = ax + t * dx, cy = ay + t * dy;
    const ox = x - cx, oy = y - cy;
    const dist = Math.hypot(ox, oy);

    // Side of the segment's line, positive on the left.
    const side = (px: number, py: number): number => dx * (py - ay) - dy * (px - ax);
    const fromSide = side(fromX, fromY);
    const crossed = len2 > 0 && t > 0 && t < 1 && Math.sign(side(x, y)) !== Math.sign(fromSide) && fromSide !== 0;
    if (dist >= PARTY_RADIUS && !crossed)
        return null;

    if (len2 > 0 && t > 0 && t < 1) {
        const len = Math.sqrt(len2);
        const nx = -dy / len * Math.sign(fromSide || 1), ny = dx / len * Math.sign(fromSide || 1);
        return [cx + nx * PARTY_RADIUS, cy + ny * PARTY_RADIUS];
    }
    if (dist < 1e-3)
        return [fromX, fromY];
    return [cx + ox / dist * PARTY_RADIUS, cy + oy / dist * PARTY_RADIUS];
}

function normalize2(x: number, y: number): [number, number] {
    const len = Math.hypot(x, y);
    return len > 1e-3 ? [x / len, y / len] : [1, 0];
}
