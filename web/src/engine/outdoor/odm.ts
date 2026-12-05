import { BinaryReader } from '../../utility/binaryReader.js';
import { Exception } from '../../utility/exception.js';
import { TileTable } from '../tileTable.js';

export const FACE_IS_PORTAL = 0x00000001;
export const FACE_IS_FLUID = 0x00000010;
export const FACE_IS_INVISIBLE = 0x00002000;
export const FACE_ETHEREAL = 0x20000000;

/** `PolygonType` from `Engine/Graphics/FaceEnums.h`. */
export enum PolygonType {
    INVALID = 0,
    VERTICAL_WALL = 1,
    UNK = 2,
    FLOOR = 3,
    IN_BETWEEN_FLOOR_AND_WALL = 4,
    CEILING = 5,
    IN_BETWEEN_CEILING_AND_WALL = 6,
}

const MODEL_DATA_SIZE = 188;
const FACE_SIZE = 308;

export interface OdmFace {
    normal: [number, number, number];
    /** Plane equation is `dot(normal, x) + dist = 0`. */
    dist: number;
    polygonType: PolygonType;
    attributes: number;
    vertexIds: number[];
    textureUs: number[];
    textureVs: number[];
    textureDeltaU: number;
    textureDeltaV: number;
    texture: string;
    eventId: number;
}

export interface OdmModel {
    name: string;
    vertices: Float32Array;
    faces: OdmFace[];
    boundingBox: { min: [number, number, number]; max: [number, number, number] };
}

/**
 * Outdoor location, the parts of `OutdoorLocation_MM7` that the web port uses. Grids are 128x128, indexed `y * 128 + x`,
 * with y pointing south.
 */
export interface OdmLocation {
    skyTexture: string;
    /** Global tile ids of the four tilesets the tile map refers to. */
    baseTileIds: [number, number, number, number];
    heightMap: Uint8Array;
    /** Global tile ids, 0 for cells without a valid tile. */
    tileMap: Int16Array;
    models: OdmModel[];
    decorations: OdmDecoration[];
}

export const LEVEL_DECORATION_INVISIBLE = 0x20;

export interface OdmDecoration {
    /** Internal name in the decoration table, the desc id stored in the file is stale and looked up by this name. */
    name: string;
    flags: number;
    position: [number, number, number];
    /** 2048 per turn. */
    yaw: number;
    eventId: number;
}

/**
 * Port of `mapToGlobalTileId`. Local ids `[0, 90)` map as-is, `[90, 234)` map to the four tilesets of the location,
 * 36 tiles each, and the rest are invalid.
 */
export function mapToGlobalTileId(baseIds: readonly number[], localTileId: number): number {
    if (localTileId < 90)
        return localTileId;
    if (localTileId >= 234)
        return 0;
    const tilesetIndex = Math.floor((localTileId - 90) / 36);
    return baseIds[tilesetIndex] + (localTileId - 90) % 36;
}

function readFace(stream: BinaryReader): Omit<OdmFace, 'texture'> {
    const normal: [number, number, number] = [stream.i32() / 65536, stream.i32() / 65536, stream.i32() / 65536];
    const dist = stream.i32() / 65536;
    stream.skip(12); // zCalc, recalculated from the plane.
    const attributes = stream.u32();
    const read20 = (): number[] => Array.from({ length: 20 }, () => stream.i16());
    const vertexIds = read20();
    const textureUs = read20();
    const textureVs = read20();
    stream.skip(3 * 40); // Intercept displacements.
    stream.skip(2); // textureId.
    const textureDeltaU = stream.i16();
    const textureDeltaV = stream.i16();
    stream.skip(12 + 2); // Bounding box and cog number.
    const eventId = stream.i16();
    stream.skip(2 + 2 + 4);
    const numVertices = stream.u8();
    const polygonType = stream.u8() as PolygonType;
    stream.skip(4);
    return {
        normal, dist, polygonType, attributes, eventId, textureDeltaU, textureDeltaV,
        vertexIds: vertexIds.slice(0, numVertices),
        textureUs: textureUs.slice(0, numVertices),
        textureVs: textureVs.slice(0, numVertices),
    };
}

/**
 * Port of `deserialize(InputStream &, OutdoorLocation_MM7 *)` and the terrain and model parts of `reconstruct`. Tile
 * transitions are not recalculated, the tile map is the one stored in the file.
 *
 * @param data                      Unpacked `.odm` file.
 * @param tiles                     Tile table.
 * @return                          Parsed location.
 * @throw Exception                 If the data is cut short.
 */
export function parseOdm(data: Uint8Array, tiles: TileTable, displayPath = ''): OdmLocation {
    const stream = new BinaryReader(data, displayPath);
    stream.skip(32 * 3); // Name, file name and description.
    const skyTexture = stream.fixedString(32);
    stream.skip(32); // Unused ground tileset.

    const tilesets: number[] = [];
    for (let i = 0; i < 4; i++) {
        tilesets.push(stream.u16());
        stream.skip(2);
    }
    const baseTileIds = tilesets.map(t => tiles.baseTileId(t)) as [number, number, number, number];

    const heightMap = stream.bytes(128 * 128).slice();
    const rawTileMap = stream.bytes(128 * 128);
    stream.skip(128 * 128); // Attribute map.
    const normalCount = stream.u32();
    stream.skip(128 * 128 * 2 * 4 + 128 * 128 * 2 * 2 + normalCount * 12);

    const tileMap = new Int16Array(128 * 128);
    for (let y = 0; y < 127; y++)
        for (let x = 0; x < 127; x++)
            tileMap[y * 128 + x] = mapToGlobalTileId(baseTileIds, rawTileMap[y * 128 + x]);

    const modelCount = stream.u32();
    const headers: { name: string; numVertices: number; numFaces: number; numNodes: number; min: [number, number, number]; max: [number, number, number] }[] = [];
    for (let i = 0; i < modelCount; i++) {
        const start = stream.position;
        const name = stream.fixedString(32);
        stream.skip(32 + 4);
        const numVertices = stream.u32();
        stream.skip(4);
        const numFaces = stream.u32();
        stream.skip(4 + 4 + 4);
        const numNodes = stream.u32();
        stream.skip(4 + 4 + 8 + 12);
        const min: [number, number, number] = [stream.i32(), stream.i32(), stream.i32()];
        const max: [number, number, number] = [stream.i32(), stream.i32(), stream.i32()];
        stream.skip(MODEL_DATA_SIZE - (stream.position - start));
        headers.push({ name, numVertices, numFaces, numNodes, min, max });
    }

    const models: OdmModel[] = headers.map(h => {
        const vertices = new Float32Array(h.numVertices * 3);
        for (let i = 0; i < vertices.length; i++)
            vertices[i] = stream.i32();
        const rawFaces: Omit<OdmFace, 'texture'>[] = [];
        for (let i = 0; i < h.numFaces; i++) {
            const start = stream.position;
            rawFaces.push(readFace(stream));
            if (stream.position - start !== FACE_SIZE)
                throw new Exception(`Face size mismatch in '${displayPath}'`);
        }
        stream.skip(h.numFaces * 2 + h.numNodes * 8); // Face ordering and BSP nodes.
        const faces = rawFaces.map(f => ({ ...f, texture: stream.fixedString(10) }));
        for (const face of faces)
            for (const id of face.vertexIds)
                if (id < 0 || id >= h.numVertices)
                    throw new Exception(`Model '${h.name}' in '${displayPath}' has a face with an invalid vertex id ${id}`);
        return { name: h.name, vertices, faces, boundingBox: { min: h.min, max: h.max } };
    });

    const decorationCount = stream.u32();
    const rawDecorations: Omit<OdmDecoration, 'name'>[] = [];
    for (let i = 0; i < decorationCount; i++) {
        stream.skip(2); // Desc id.
        const flags = stream.u16();
        const position: [number, number, number] = [stream.i32(), stream.i32(), stream.i32()];
        const yaw = stream.i32();
        stream.skip(2); // Cog.
        const eventId = stream.u16();
        stream.skip(8);
        rawDecorations.push({ flags, position, yaw, eventId });
    }
    const decorations = rawDecorations.map(d => ({ ...d, name: stream.fixedString(32) }));

    return { skyTexture, baseTileIds, heightMap, tileMap, models, decorations };
}
