import { test } from 'node:test';
import assert from 'node:assert/strict';

import { Localization, LstrId } from '../src/engine/localization.js';
import { MapId, MapTable } from '../src/engine/mapTable.js';
import { MapStartPoint, startPointPlacement, travelDestination } from '../src/engine/outdoor/travel.js';
import { OdmDecoration } from '../src/engine/outdoor/odm.js';

test('Walking off Harmondale leads to its neighbors', () => {
    assert.equal(travelDestination(MapId.HARMONDALE, 0, 0), null);
    assert.equal(travelDestination(MapId.HARMONDALE, 22528, 0), null);
    assert.deepEqual(travelDestination(MapId.HARMONDALE, 0, 22529), { map: MapId.TULAREAN_FOREST, days: 5, startPoint: MapStartPoint.SOUTH });
    assert.deepEqual(travelDestination(MapId.HARMONDALE, 0, -22529), { map: MapId.BARROW_DOWNS, days: 5, startPoint: MapStartPoint.NORTH });
    assert.deepEqual(travelDestination(MapId.HARMONDALE, 22529, 0), { map: MapId.TULAREAN_FOREST, days: 7, startPoint: MapStartPoint.SOUTH });
    assert.deepEqual(travelDestination(MapId.HARMONDALE, -22529, 0), { map: MapId.ERATHIA, days: 5, startPoint: MapStartPoint.EAST });
});

test('West and east edges win over north and south ones in corners', () => {
    assert.equal(travelDestination(MapId.HARMONDALE, -22529, 22529)?.map, MapId.ERATHIA);
});

test('Maps without a neighbor on a side lead nowhere', () => {
    assert.equal(travelDestination(MapId.EMERALD_ISLAND, 0, 22529), null);
    assert.equal(travelDestination(MapId.TULAREAN_FOREST, 22529, 0), null);
    assert.equal(travelDestination(MapId.AVLEE, -22529, 0), null);
    assert.deepEqual(travelDestination(MapId.SHOALS, 22529, 0), { map: MapId.AVLEE, days: 1, startPoint: MapStartPoint.WEST });
});

test('Start points are the last decoration with the matching name', () => {
    const decoration = (name: string, x: number, yaw: number): OdmDecoration => ({ name, flags: 0, position: [x, 2, 3], yaw, eventId: 0 });
    const decorations = [decoration('south start', 1, 10), decoration('tree', 5, 0), decoration('South Start', 7, 20)];
    assert.deepEqual(startPointPlacement(decorations, MapStartPoint.SOUTH), { x: 7, y: 2, yaw: 20 });
    assert.equal(startPointPlacement(decorations, MapStartPoint.NORTH), null);
});

test('Map table reads names and file names from mapstats.txt', () => {
    const text = 'header\r\nheader\r\nheader\r\n1\tEmerald Island\tOUT01.ODM\t0\r\n2\t"Harmondale"\tout02.odm\t0\r\n\r\n';
    const maps = MapTable.parse(text);
    assert.deepEqual(maps.info(1), { name: 'Emerald Island', fileName: 'out01.odm' });
    assert.equal(maps.mapId('Out02.odm'), MapId.HARMONDALE);
    assert.equal(maps.mapId('out03.odm'), MapId.INVALID);
});

test('Localization formats printf-style arguments', () => {
    const loc = Localization.parse('header\r\nheader\r\n128\tIt will take %d days to travel to %s.\r\n126\t"Do you wish to leave %s?"\r\n');
    assert.equal(loc.format(LstrId.IT_WILL_TAKE_D_DAYS_TO_TRAVEL_TO_S, 5, 'Erathia'), 'It will take 5 days to travel to Erathia.');
    assert.equal(loc.format(LstrId.DO_YOU_WISH_TO_LEAVE_S_1, 'Harmondale'), 'Do you wish to leave Harmondale?');
    assert.equal(loc.str(LstrId.LEAVE_S), '');
});
