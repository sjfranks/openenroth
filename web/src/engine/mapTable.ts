/** Map ids from `Engine/MapEnums.h`, the row numbers of `mapstats.txt`. */
export enum MapId {
    INVALID = 0,
    EMERALD_ISLAND = 1,
    HARMONDALE = 2,
    ERATHIA = 3,
    TULAREAN_FOREST = 4,
    DEYJA = 5,
    BRACADA_DESERT = 6,
    CELESTE = 7,
    PIT = 8,
    EVENMORN_ISLAND = 9,
    MOUNT_NIGHON = 10,
    BARROW_DOWNS = 11,
    LAND_OF_THE_GIANTS = 12,
    TATALIA = 13,
    AVLEE = 14,
    SHOALS = 15,
}

export interface MapInfo {
    name: string;
    fileName: string;
}

function unquote(s: string): string {
    return s.length >= 2 && s.startsWith('"') && s.endsWith('"') ? s.slice(1, -1) : s;
}

/** Port of the parts of `MapTable` the web port uses, read from `mapstats.txt`. */
export class MapTable {
    constructor(private readonly _infos: Map<number, MapInfo>) {}

    static parse(text: string): MapTable {
        const infos = new Map<number, MapInfo>();
        for (const line of text.split('\r\n').slice(3)) {
            if (!line)
                continue;
            const tokens = line.split('\t');
            infos.set(parseInt(tokens[0], 10), { name: unquote(tokens[1] ?? ''), fileName: unquote(tokens[2] ?? '').toLowerCase() });
        }
        return new MapTable(infos);
    }

    info(id: number): MapInfo | undefined {
        return this._infos.get(id);
    }

    /** @return                         Id of the map with the given file name, or `MapId.INVALID`. */
    mapId(fileName: string): number {
        const name = fileName.toLowerCase();
        for (const [id, info] of this._infos)
            if (info.fileName === name)
                return id;
        return MapId.INVALID;
    }
}
