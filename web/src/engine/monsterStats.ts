function unquote(s: string): string {
    return s.length >= 2 && s.startsWith('"') && s.endsWith('"') ? s.slice(1, -1) : s;
}

/** The names part of `MonsterStats`, read from `monsters.txt` and `placemon.txt`. */
export class MonsterStats {
    constructor(private readonly _names: Map<number, string>, private readonly _uniqueNames: Map<number, string>) {}

    /**
     * @param monsters                  Contents of `monsters.txt`.
     * @param placements                Contents of `placemon.txt`, or `null` if it's missing.
     */
    static parse(monsters: string, placements: string | null): MonsterStats {
        const names = new Map<number, string>();
        for (const line of monsters.split('\r\n').slice(4)) {
            if (!line)
                continue;
            const tokens = line.split('\t');
            names.set(parseInt(tokens[0], 10), unquote(tokens[1] ?? ''));
        }
        const uniqueNames = new Map<number, string>();
        for (const line of placements?.split('\r\n').slice(1) ?? []) {
            if (!line)
                continue;
            const tokens = line.split('\t');
            uniqueNames.set(parseInt(tokens[0], 10), unquote(tokens[1] ?? ''));
        }
        return new MonsterStats(names, uniqueNames);
    }

    name(monsterId: number): string {
        return this._names.get(monsterId) ?? '';
    }

    uniqueName(index: number): string {
        return this._uniqueNames.get(index) ?? '';
    }
}
