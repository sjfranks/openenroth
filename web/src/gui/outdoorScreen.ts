import { OutdoorRenderer } from '../engine/graphics/outdoorRenderer.js';
import { parseOdm } from '../engine/outdoor/odm.js';
import { OutdoorTerrain } from '../engine/outdoor/outdoorTerrain.js';
import { OutdoorCollisions } from '../engine/outdoor/collisions.js';
import { Party, PARTY_EYE_LEVEL } from '../engine/party.js';
import { Renderer, TextRenderer } from '../engine/renderer.js';
import { ResourceManager } from '../engine/resourceManager.js';
import { TileTable } from '../engine/tileTable.js';
import { InputAction } from '../io/inputAction.js';
import { EventType, InputEvent } from '../platform/inputEvents.js';
import { Screen } from './screen.js';

const SKY_COLOR: [number, number, number] = [0.55, 0.7, 0.9];

/** First-person view of an outdoor map, with the party walking on the terrain. */
export class OutdoorScreen implements Screen {
    private readonly _held = new Set<InputAction>();
    private _lastTime = performance.now();

    private constructor(
        readonly mapName: string,
        private readonly _gl: OutdoorRenderer,
        private readonly _world: OutdoorCollisions,
        private readonly _party: Party,
        private readonly _font: TextRenderer | null,
        private readonly _onEscape: () => void,
    ) {}

    static async create(resources: ResourceManager, tiles: TileTable, mapName: string, onEscape: () => void): Promise<OutdoorScreen> {
        const data = await resources.gamesData(mapName);
        const location = parseOdm(data, tiles, mapName);
        const gl = new OutdoorRenderer(640, 480);
        await gl.load(location, tiles, async name => resources.bitmaps.exists(name) ? resources.bitmap(name) : null);
        const world = new OutdoorCollisions(location, new OutdoorTerrain(location.heightMap));
        const party = new Party();
        party.placeAt(0, 0, world);
        const font = resources.icons.exists('lucida.fnt') ? new TextRenderer(await resources.font('lucida.fnt')) : null;
        return new OutdoorScreen(mapName, gl, world, party, font, onEscape);
    }

    update(renderer: Renderer): void {
        const now = performance.now();
        const dt = Math.min(0.1, (now - this._lastTime) / 1000);
        this._lastTime = now;
        this._party.update(this._held, dt, this._world);

        const p = this._party;
        this._gl.render({ x: p.x, y: p.y, z: p.z + PARTY_EYE_LEVEL, yaw: p.yaw, pitch: p.pitch * Math.PI / 180 }, SKY_COLOR);
        renderer.ctx.drawImage(this._gl.canvas, 0, 0, 640, 480);

        if (this._font) {
            const text = `${this.mapName}  x ${Math.round(p.x)}  y ${Math.round(p.y)}  z ${Math.round(p.z)}${p.alwaysRun ? '  run' : ''}`;
            renderer.fillRect(0, 0, this._font.lineWidth(text) + 8, this._font.height + 4, 'rgba(0,0,0,0.5)');
            this._font.draw(renderer, text, 4, 2, [255, 255, 255]);
        }
    }

    handleEvent(event: InputEvent): void {
        if (event.type === EventType.ACTION_PRESS) {
            this._held.add(event.action);
            if (event.action === InputAction.ESCAPE)
                this._onEscape();
            else if (event.action === InputAction.TOGGLE_ALWAYS_RUN)
                this._party.alwaysRun = !this._party.alwaysRun;
            else if (event.action === InputAction.CENTER_VIEW)
                this._party.centerView();
        } else if (event.type === EventType.ACTION_RELEASE) {
            this._held.delete(event.action);
        }
    }

    dispose(): void {
        this._gl.dispose();
    }
}
