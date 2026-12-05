import { OutdoorRenderer } from '../engine/graphics/outdoorRenderer.js';
import { parseOdm } from '../engine/outdoor/odm.js';
import { OutdoorTerrain } from '../engine/outdoor/outdoorTerrain.js';
import { OutdoorCollisions } from '../engine/outdoor/collisions.js';
import { Decorations } from '../engine/outdoor/decorations.js';
import { DecorationTable } from '../engine/decorationTable.js';
import { SpriteFrameTable, TICKS_PER_REALTIME_SECOND } from '../engine/spriteFrameTable.js';
import { Party, PARTY_EYE_LEVEL } from '../engine/party.js';
import { Renderer, TextRenderer } from '../engine/renderer.js';
import { ResourceManager } from '../engine/resourceManager.js';
import { TileTable } from '../engine/tileTable.js';
import { InputAction } from '../io/inputAction.js';
import { EventType, InputEvent } from '../platform/inputEvents.js';
import { GameFrame, VIEWPORT } from './gameFrame.js';
import { Screen } from './screen.js';

const SKY_COLOR: [number, number, number] = [0.55, 0.7, 0.9];
const ODM_FOV_X = 75 * Math.PI / 180;

/** Party start position, yaw in units of 2048 per turn. */
export interface PartyStart {
    x: number;
    y: number;
    yaw: number;
}

/** Where `saveNewGame` puts the party on Emerald Island. */
export const NEW_GAME_START: PartyStart = { x: 12552, y: 800, yaw: 512 };

/** First-person view of an outdoor map, with the party walking on the terrain. */
export class OutdoorScreen implements Screen {
    private readonly _held = new Set<InputAction>();
    private _lastTime = performance.now();

    private constructor(
        readonly mapName: string,
        private readonly _gl: OutdoorRenderer,
        private readonly _world: OutdoorCollisions,
        private readonly _party: Party,
        private readonly _frame: GameFrame | null,
        private readonly _font: TextRenderer | null,
        private readonly _decorations: Decorations | null,
        private readonly _onEscape: () => void,
    ) {}

    /**
     * @param resources                 Game data.
     * @param tiles                     Tile table.
     * @param mapName                   Name of the `.odm` in games.lod.
     * @param start                     Where the party starts, the center of the map if omitted.
     * @param onEscape                  Called when the player presses escape.
     */
    static async create(resources: ResourceManager, tiles: TileTable, mapName: string, start: PartyStart | null,
                        onEscape: () => void): Promise<OutdoorScreen> {
        const data = await resources.gamesData(mapName);
        const location = parseOdm(data, tiles, mapName);
        const gl = new OutdoorRenderer(VIEWPORT.w, VIEWPORT.h, ODM_FOV_X);
        await gl.load(location, tiles, async name => resources.bitmaps.exists(name) ? resources.bitmap(name) : null);
        let decorations: Decorations | null = null;
        if (resources.sprites && resources.events.exists('ddeclist.bin') && resources.events.exists('dsft.bin')) {
            const table = DecorationTable.parse(await resources.eventsData('ddeclist.bin'));
            const frames = SpriteFrameTable.parse(await resources.eventsData('dsft.bin'));
            decorations = new Decorations(location.decorations, table, frames,
                async (name, paletteId) => resources.sprites!.exists(name) ? resources.sprite(name, paletteId) : null,
                image => gl.uploadSprite(image));
        }
        const cylinders = (decorations?.placed ?? []).filter(p => p.blocks).map(p => ({
            x: p.decoration.position[0], y: p.decoration.position[1], z: p.decoration.position[2], radius: p.radius, height: p.height,
        }));
        const world = new OutdoorCollisions(location, new OutdoorTerrain(location.heightMap), cylinders);
        const party = new Party();
        party.placeAt(start?.x ?? 0, start?.y ?? 0, world);
        if (start)
            party.yaw = start.yaw / 2048 * 2 * Math.PI;
        const skyName = location.skyTexture || 'plansky3';
        if (resources.bitmaps.exists(skyName))
            gl.setSky(await resources.bitmap(skyName));
        const frame = await GameFrame.create(resources, mapName);
        const font = !frame && resources.icons.exists('lucida.fnt') ? new TextRenderer(await resources.font('lucida.fnt')) : null;
        return new OutdoorScreen(mapName, gl, world, party, frame, font, decorations, onEscape);
    }

    update(renderer: Renderer): void {
        const now = performance.now();
        const dt = Math.min(0.1, (now - this._lastTime) / 1000);
        this._lastTime = now;
        this._party.update(this._held, dt, this._world);

        const p = this._party;
        const billboards = this._decorations?.billboards(p.x, p.y, now / 1000 * TICKS_PER_REALTIME_SECOND, 16000) ?? [];
        this._gl.render({ x: p.x, y: p.y, z: p.z + PARTY_EYE_LEVEL, yaw: p.yaw, pitch: p.pitch * Math.PI / 180 }, SKY_COLOR, billboards, now);
        const yaw = Math.round(p.yaw / (2 * Math.PI) * 2048) & 2047;
        if (this._frame) {
            renderer.ctx.drawImage(this._gl.canvas, VIEWPORT.x, VIEWPORT.y);
            this._frame.draw(renderer, p.x, p.y, yaw, '');
        } else {
            renderer.clear();
            renderer.ctx.drawImage(this._gl.canvas, VIEWPORT.x, VIEWPORT.y);
        }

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
