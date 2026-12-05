/** String ids from `Engine/LocalizationEnums.h`. */
export enum LstrId {
    DO_YOU_WISH_TO_LEAVE_S_1 = 126,
    IT_WILL_TAKE_D_DAYS_TO_TRAVEL_TO_S = 128,
    STAY_IN_THIS_AREA = 156,
    LEAVE_S = 410,
    IT_WILL_TAKE_D_DAY_TO_CROSS_TO_S = 663,
}

/** Port of `Localization`, read from `global.txt`. */
export class Localization {
    constructor(private readonly _strings: Map<number, string>) {}

    static parse(text: string): Localization {
        const strings = new Map<number, string>();
        for (const line of text.split('\r\n').slice(2)) {
            if (!line)
                continue;
            const [index, value = ''] = line.split('\t');
            strings.set(parseInt(index, 10), value.length >= 2 && value.startsWith('"') && value.endsWith('"') ? value.slice(1, -1) : value);
        }
        return new Localization(strings);
    }

    str(id: LstrId): string {
        return this._strings.get(id) ?? '';
    }

    /** `printf`-style formatting of a localized string, supporting `%s`, `%d`, `%u` and `%lu`. */
    format(id: LstrId, ...args: (string | number)[]): string {
        let i = 0;
        return this.str(id).replace(/%(%|s|d|u|lu)/g, (match, spec: string) => spec === '%' ? '%' : String(args[i++] ?? ''));
    }
}
