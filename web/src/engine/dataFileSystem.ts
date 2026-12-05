import { Blob } from '../utility/blob.js';
import { Exception } from '../utility/exception.js';

/**
 * Read-only file system over the game folder the player picks, with case-insensitive paths relative to the game root,
 * like `LowercaseFileSystem`. Files are read lazily.
 */
export class DataFileSystem {
    private readonly _files = new Map<string, File>();

    /**
     * @param files                     Picked files. With a folder pick `webkitRelativePath` holds the path, and the
     *                                  game root is found by looking for `data/icons.lod`.
     */
    constructor(files: Iterable<File>) {
        const list = [...files];
        const paths = list.map(f => (f.webkitRelativePath || f.name).replace(/\\/g, '/').toLowerCase());
        const anchor = paths.find(p => p === 'data/icons.lod' || p.endsWith('/data/icons.lod'));
        const prefix = anchor ? anchor.slice(0, anchor.length - 'data/icons.lod'.length) : '';

        list.forEach((file, i) => {
            const path = paths[i];
            if (path.startsWith(prefix))
                this._files.set(path.slice(prefix.length), file);
            if (!path.includes('/')) { // Files picked one by one, without a folder, are looked up under data/ and sounds/ too.
                this._files.set(`data/${path}`, file);
                this._files.set(`sounds/${path}`, file);
            }
        });
    }

    exists(path: string): boolean {
        return this._files.has(path.toLowerCase());
    }

    async read(path: string): Promise<Blob> {
        const file = this._files.get(path.toLowerCase());
        if (!file)
            throw new Exception(`File '${path}' doesn't exist`);
        return new Blob(new Uint8Array(await file.arrayBuffer()), path.toLowerCase());
    }

    ls(): string[] {
        return [...this._files.keys()].sort();
    }
}
