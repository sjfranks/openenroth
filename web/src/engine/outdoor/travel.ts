import { MapId } from '../mapTable.js';
import { OdmDecoration } from './odm.js';

/** `maxPartyAxisDistance`, the party leaves the map past this distance from the center along either axis. */
export const MAX_PARTY_AXIS_DISTANCE = 22528;

/** Names of the start point decorations, `MapStartPoint` serialized. */
export enum MapStartPoint {
    PARTY = 'Party Start',
    NORTH = 'North Start',
    SOUTH = 'South Start',
    EAST = 'East Start',
    WEST = 'West Start',
}

const N = MapStartPoint.NORTH, S = MapStartPoint.SOUTH, E = MapStartPoint.EAST, W = MapStartPoint.WEST;

/** Per map: destinations, travel days and arrival points to the north, south, east and west. */
const FOOT_TRAVEL: Partial<Record<MapId, [MapId, number, MapStartPoint][]>> = {
    [MapId.HARMONDALE]: [[MapId.TULAREAN_FOREST, 5, S], [MapId.BARROW_DOWNS, 5, N], [MapId.TULAREAN_FOREST, 7, S], [MapId.ERATHIA, 5, E]],
    [MapId.ERATHIA]: [[MapId.DEYJA, 5, S], [MapId.BRACADA_DESERT, 5, N], [MapId.HARMONDALE, 5, W], [MapId.TATALIA, 5, E]],
    [MapId.TULAREAN_FOREST]: [[MapId.AVLEE, 5, E], [MapId.HARMONDALE, 5, N], [MapId.INVALID, 0, MapStartPoint.PARTY], [MapId.DEYJA, 5, E]],
    [MapId.DEYJA]: [[MapId.TULAREAN_FOREST, 7, W], [MapId.ERATHIA, 5, N], [MapId.TULAREAN_FOREST, 5, W], [MapId.ERATHIA, 4, N]],
    [MapId.BRACADA_DESERT]: [[MapId.ERATHIA, 5, S], [MapId.INVALID, 0, MapStartPoint.PARTY], [MapId.BARROW_DOWNS, 5, W], [MapId.INVALID, 0, MapStartPoint.PARTY]],
    [MapId.BARROW_DOWNS]: [[MapId.HARMONDALE, 5, S], [MapId.BRACADA_DESERT, 7, E], [MapId.HARMONDALE, 7, S], [MapId.BRACADA_DESERT, 5, E]],
    [MapId.TATALIA]: [[MapId.INVALID, 0, MapStartPoint.PARTY], [MapId.INVALID, 0, MapStartPoint.PARTY], [MapId.ERATHIA, 5, W], [MapId.INVALID, 0, MapStartPoint.PARTY]],
    [MapId.AVLEE]: [[MapId.INVALID, 0, MapStartPoint.PARTY], [MapId.TULAREAN_FOREST, 7, N], [MapId.TULAREAN_FOREST, 5, N], [MapId.INVALID, 0, MapStartPoint.PARTY]],
};

export interface TravelDestination {
    map: MapId;
    startPoint: MapStartPoint;
    days: number;
}

/**
 * Port of `OutdoorLocation::getTravelDestination` for a party without underwater suits and without hirelings.
 *
 * @param map                       Current map.
 * @param x                         Party x.
 * @param y                         Party y.
 * @return                          Where walking off the map at this position leads, or `null`.
 */
export function travelDestination(map: MapId, x: number, y: number): TravelDestination | null {
    let direction: number;
    if (x < -MAX_PARTY_AXIS_DISTANCE)
        direction = 3;
    else if (x > MAX_PARTY_AXIS_DISTANCE)
        direction = 2;
    else if (y < -MAX_PARTY_AXIS_DISTANCE)
        direction = 1;
    else if (y > MAX_PARTY_AXIS_DISTANCE)
        direction = 0;
    else
        return null;

    if (map === MapId.SHOALS && direction === 2)
        return { map: MapId.AVLEE, startPoint: W, days: 1 };

    const entry = FOOT_TRAVEL[map]?.[direction];
    if (!entry || entry[0] === MapId.INVALID)
        return null;
    return { map: entry[0], days: entry[1], startPoint: entry[2] };
}

/**
 * Port of `placementForStartPoint`. The z coordinate is left to the caller, vanilla always puts the party on the floor.
 *
 * @param decorations               Decorations of the target map.
 * @param startPoint                Start point to look for.
 * @return                          Position and yaw of the last decoration that marks the start point, or `null`.
 */
export function startPointPlacement(decorations: readonly OdmDecoration[], startPoint: MapStartPoint): { x: number; y: number; yaw: number } | null {
    let result: { x: number; y: number; yaw: number } | null = null;
    const name = startPoint.toLowerCase();
    for (const decoration of decorations)
        if (decoration.name.toLowerCase() === name)
            result = { x: decoration.position[0], y: decoration.position[1], yaw: decoration.yaw };
    return result;
}
