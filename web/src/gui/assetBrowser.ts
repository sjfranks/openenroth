import { ResourceManager } from '../engine/resourceManager.js';
import { RgbaImage } from '../library/image/image.js';
import { LodReader } from '../library/lod/lodReader.js';

type LodName = 'icons' | 'bitmaps' | 'sprites';

/**
 * Touch-friendly list of the image entries in the player's LODs, for checking the asset decoders on a phone. Picking an
 * entry decodes it and hands the image to `onShow`.
 */
export class AssetBrowser {
    readonly element: HTMLDivElement;
    private readonly _list: HTMLDivElement;
    private _lod: LodName = 'icons';
    private _filter = '';

    constructor(private readonly _resources: ResourceManager, private readonly _onShow: (image: RgbaImage) => void,
                private readonly _onClose: () => void) {
        this.element = document.createElement('div');
        this.element.className = 'asset-browser hidden';

        const bar = document.createElement('div');
        bar.className = 'asset-bar';
        const select = document.createElement('select');
        for (const name of ['icons', 'bitmaps', 'sprites'] as LodName[]) {
            if (name === 'sprites' && !_resources.sprites)
                continue;
            select.append(new Option(`${name}.lod`, name));
        }
        select.addEventListener('change', () => {
            this._lod = select.value as LodName;
            this.refresh();
        });
        const search = document.createElement('input');
        search.type = 'search';
        search.placeholder = 'Filter';
        search.addEventListener('input', () => {
            this._filter = search.value.toLowerCase();
            this.refresh();
        });
        const close = document.createElement('button');
        close.textContent = 'Close';
        close.addEventListener('click', () => this._onClose());
        bar.append(select, search, close);

        this._list = document.createElement('div');
        this._list.className = 'asset-list';
        this.element.append(bar, this._list);
    }

    show(): void {
        this.element.classList.remove('hidden');
        this.refresh();
    }

    hide(): void {
        this.element.classList.add('hidden');
    }

    private reader(): LodReader {
        return this._lod === 'icons' ? this._resources.icons : this._lod === 'bitmaps' ? this._resources.bitmaps : this._resources.sprites!;
    }

    private refresh(): void {
        const names = this.reader().ls().filter(n => !n.endsWith('.fnt') && !n.endsWith('.txt') && n.includes(this._filter));
        this._list.replaceChildren(...names.slice(0, 500).map(name => {
            const item = document.createElement('button');
            item.className = 'asset-item';
            item.textContent = name;
            item.addEventListener('click', () => void this.open(name));
            return item;
        }));
    }

    private async open(name: string): Promise<void> {
        try {
            const image = this._lod === 'icons' ? await this._resources.icon(name)
                : this._lod === 'bitmaps' ? await this._resources.bitmap(name)
                : await this._resources.sprite(name);
            this._onShow(image);
        } catch (e) {
            alert(`Cannot show '${name}': ${(e as Error).message}`);
        }
    }
}
