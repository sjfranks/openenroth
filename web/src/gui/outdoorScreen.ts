import { Billboard, OutdoorRenderer } from '../engine/graphics/outdoorRenderer.js';
import { parseOdm } from '../engine/outdoor/odm.js';
import { OutdoorTerrain } from '../engine/outdoor/outdoorTerrain.js';
import { OutdoorCollisions } from '../engine/outdoor/collisions.js';
import { Decorations } from '../engine/outdoor/decorations.js';
import { Actors, parseDeltaActors } from '../engine/outdoor/actors.js';
import { MonsterList } from '../engine/monsterList.js';
import { MonsterStats } from '../engine/monsterStats.js';
import { SpriteCache } from '../engine/graphics/spriteCache.js';
import { DecorationTable } from '../engine/decorationTable.js';
import { SpriteFrameTable, TICKS_PER_REALTIME_SECOND } from '../engine/spriteFrameTable.js';
import { Party, PARTY_EYE_LEVEL } from '../engine/party.js';
import { Renderer, TextRenderer } from '../engine/renderer.js';
import { ResourceManager } from '../engine/resourceManager.js';
import { TileTable } from '../engine/tileTable.js';
import { InputAction } from '../io/inputAction.js';
import { Localization } from '../engine/localization.js';
import { MapId, MapTable } from '../engine/mapTable.js';
import { MAX_PARTY_AXIS_DISTANCE, MapStartPoint, startPointPlacement, travelDestination, TravelDestination } from '../engine/outdoor/travel.js';
import { EventType, InputEvent, MouseButton } from '../platform/inputEvents.js';
import { LONG_PRESS_SLOP } from '../platform/touchInput.js';
import { GameFrame, VIEWPORT } from './gameFrame.js';
import { Button, Screen } from './screen.js';
import { TravelPanel } from './travelPanel.js';

const SKY_COLOR: [number, number, number] = [0.55, 0.7, 0.9];
const ODM_FOV_X = 75 * Math.PI / 180;
/** `MouseLookSensitivity`, yaw and pitch units of 2048 per turn per pixel of motion. */
const MOUSE_LOOK_SENSITIVITY = 2.5;
/** Pitch limit of `Mouse::DoMouseLook`, 2048 per turn. */
const MOUSE_LOOK_MAX_PITCH = 320;
/** `MouseInfoDepthOutdoor`, how far pointing at things shows their names. */
const MOUSE_INFO_DEPTH_OUTDOOR = 12800;

/** Party start position, yaw in units of 2048 per turn, or a start point decoration of the map. */
export type PartyStart = { x: number; y: number; yaw: number } | MapStartPoint;

export interface OutdoorScreenOptions {
    resources: ResourceManager;
    tiles: TileTable;
    /** Name of the `.odm` in games.lod. */
    mapName: string;
    /** Where the party starts, the center of the map if `null` or if the start point is missing. */
    start: PartyStart | null;
    /** Map table, without it walking off the map is never possible. */
    maps: MapTable | null;
    localization: Localization | null;
    onEscape: () => void;
    /** Called when the party walks off the map and the player chooses to travel. */
    onTravel: (fileName: string, startPoint: MapStartPoint) => void;
    /** Called when a button of the screen is clicked. */
    onClick: () => void;
}

/** Where `saveNewGame` puts the party on Emerald Island. */
export const NEW_GAME_START: PartyStart = { x: 12552, y: 800, yaw: 512 };

/** First-person view of an outdoor map, with the party walking on the terrain. */
export class OutdoorScreen implements Screen {
    private readonly _held = new Set<InputAction>();
    private _lastTime = performance.now();
    private readonly _startTime = performance.now();
    private _travel: TravelPanel | null = null;
    private _travelOpening = false;
    private _pressed: Button | null = null;
    private _look: { x: number; y: number; dragging: boolean } | null = null;

    private constructor(
        private readonly _options: OutdoorScreenOptions,
        readonly mapName: string,
        private readonly _gl: OutdoorRenderer,
        private readonly _world: OutdoorCollisions,
        private readonly _party: Party,
        private readonly _frame: GameFrame | null,
        private readonly _font: TextRenderer | null,
        private readonly _decorations: Decorations | null,
        private readonly _actors: Actors | null,
        private readonly _mapId: MapId,
    ) {}

    static async create(options: OutdoorScreenOptions): Promise<OutdoorScreen> {
        const { resources, tiles, mapName } = options;
        const data = await resources.gamesData(mapName);
        const location = parseOdm(data, tiles, mapName);
        const gl = new OutdoorRenderer(VIEWPORT.w, VIEWPORT.h, ODM_FOV_X);
        await gl.load(location, tiles, async name => resources.bitmaps.exists(name) ? resources.bitmap(name) : null);
        let decorations: Decorations | null = null;
        let actors: Actors | null = null;
        if (resources.sprites && resources.events.exists('dsft.bin')) {
            const frames = SpriteFrameTable.parse(await resources.eventsData('dsft.bin'));
            const sprites = new SpriteCache(
                async (name, paletteId) => resources.sprites!.exists(name) ? resources.sprite(name, paletteId) : null,
                image => gl.uploadSprite(image));
            if (resources.events.exists('ddeclist.bin'))
                decorations = new Decorations(location.decorations, DecorationTable.parse(await resources.eventsData('ddeclist.bin')), frames, sprites);
            const deltaName = mapName.replace(/\.odm$/i, '.ddm');
            if (resources.events.exists('dmonlist.bin') && resources.games?.exists(deltaName)) {
                const monsters = MonsterList.parse(await resources.eventsData('dmonlist.bin'));
                const stats = resources.events.exists('monsters.txt') ? MonsterStats.parse(await resources.eventsText('monsters.txt'),
                    resources.events.exists('placemon.txt') ? await resources.eventsText('placemon.txt') : null) : null;
                actors = new Actors(parseDeltaActors(await resources.gamesData(deltaName), location, deltaName), monsters, stats, frames, sprites);
            }
        }
        const cylinders = (decorations?.placed ?? []).filter(p => p.blocks).map(p => ({
            x: p.decoration.position[0], y: p.decoration.position[1], z: p.decoration.position[2], radius: p.radius, height: p.height,
        }));
        cylinders.push(...actors?.cylinders() ?? []);
        const world = new OutdoorCollisions(location, new OutdoorTerrain(location.heightMap), cylinders);
        const start = typeof options.start === 'string' ? startPointPlacement(location.decorations, options.start) : options.start;
        const party = new Party();
        party.placeAt(start?.x ?? 0, start?.y ?? 0, world);
        if (start)
            party.yaw = start.yaw / 2048 * 2 * Math.PI;
        const skyName = location.skyTexture || 'plansky3';
        if (resources.bitmaps.exists(skyName))
            gl.setSky(await resources.bitmap(skyName));
        const frame = await GameFrame.create(resources, mapName);
        const font = !frame && resources.icons.exists('lucida.fnt') ? new TextRenderer(await resources.font('lucida.fnt')) : null;
        const mapId = options.maps?.mapId(mapName) ?? MapId.INVALID;
        return new OutdoorScreen(options, mapName, gl, world, party, frame, font, decorations, actors, mapId);
    }

    update(renderer: Renderer, mouse: { x: number; y: number }): void {
        const now = performance.now();
        const dt = Math.min(0.1, (now - this._lastTime) / 1000);
        this._lastTime = now;
        if (!this._travel && !this._travelOpening) {
            this._party.update(this._held, dt, this._world);
            this.checkBounds();
        }

        const p = this._party;
        const ticks = (now - this._startTime) / 1000 * TICKS_PER_REALTIME_SECOND;
        const billboards = [
            ...this._decorations?.billboards(p.x, p.y, ticks, 16000) ?? [],
            ...this._actors?.billboards(p.x, p.y, ticks, 16000) ?? [],
        ];
        this._gl.render({ x: p.x, y: p.y, z: p.z + PARTY_EYE_LEVEL, yaw: p.yaw, pitch: p.pitch * Math.PI / 180 }, SKY_COLOR, billboards, now);
        const yaw = Math.round(p.yaw / (2 * Math.PI) * 2048) & 2047;
        if (this._frame) {
            renderer.ctx.drawImage(this._gl.canvas, VIEWPORT.x, VIEWPORT.y);
            const status = this._travel ? this._travel.hint(mouse.x, mouse.y) : this.pointedObjectStatus(billboards, mouse);
            this._frame.draw(renderer, p.x, p.y, yaw, status);
            this._travel?.draw(renderer);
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

    /** Port of the billboard part of `GameUI_WritePointedObjectStatusString`. */
    private pointedObjectStatus(billboards: readonly Billboard[], mouse: { x: number; y: number }): string {
        if (mouse.x > 639 * 0.73125 || mouse.y > 479 * 0.73125)
            return '';
        if (mouse.x < VIEWPORT.x || mouse.x >= VIEWPORT.x + VIEWPORT.w || mouse.y < VIEWPORT.y || mouse.y >= VIEWPORT.y + VIEWPORT.h)
            return '';
        return this._gl.pickBillboard(billboards, mouse.x - VIEWPORT.x, mouse.y - VIEWPORT.y, MOUSE_INFO_DEPTH_OUTDOOR)?.label ?? '';
    }

    /** Port of the bounds check in `ODM_UpdateUserInputAndOther`. */
    private checkBounds(): void {
        const p = this._party;
        if (Math.abs(p.x) <= MAX_PARTY_AXIS_DISTANCE && Math.abs(p.y) <= MAX_PARTY_AXIS_DISTANCE)
            return;
        const destination = travelDestination(this._mapId, p.x, p.y);
        const info = destination && this._options.maps?.info(destination.map);
        if (!destination || !info || p.z > this._world.floorLevel(p.x, p.y, p.z) + 1) {
            this.clampParty();
            return;
        }
        this._held.clear();
        this._travelOpening = true;
        void this.openTravel(destination, info.fileName, info.name);
    }

    private async openTravel(destination: TravelDestination, fileName: string, destinationName: string): Promise<void> {
        const { resources, localization, maps } = this._options;
        const travel = () => this._options.onTravel(fileName, destination.startPoint);
        const panel = localization ? await TravelPanel.create(resources, localization, maps?.info(this._mapId)?.name ?? '', destinationName,
            destination.days, () => {
                this._options.onClick();
                travel();
            }, () => this.cancelTravel()) : null;
        this._travelOpening = false;
        if (panel)
            this._travel = panel;
        else
            travel();
    }

    private cancelTravel(): void {
        this._options.onClick();
        this._travel = null;
        this.clampParty();
    }

    private clampParty(): void {
        const p = this._party;
        p.x = Math.min(MAX_PARTY_AXIS_DISTANCE, Math.max(-MAX_PARTY_AXIS_DISTANCE, p.x));
        p.y = Math.min(MAX_PARTY_AXIS_DISTANCE, Math.max(-MAX_PARTY_AXIS_DISTANCE, p.y));
    }

    handleEvent(event: InputEvent): void {
        if (this._travel) {
            this.handleTravelEvent(this._travel, event);
            return;
        }
        this.handleLook(event);
        if (event.type === EventType.ACTION_PRESS) {
            this._held.add(event.action);
            if (event.action === InputAction.ESCAPE)
                this._options.onEscape();
            else if (event.action === InputAction.TOGGLE_ALWAYS_RUN)
                this._party.alwaysRun = !this._party.alwaysRun;
            else if (event.action === InputAction.CENTER_VIEW)
                this._party.centerView();
        } else if (event.type === EventType.ACTION_RELEASE) {
            this._held.delete(event.action);
        }
    }

    /** Dragging in the viewport with the left button turns and tilts the view, like `Mouse::DoMouseLook`. */
    private handleLook(event: InputEvent): void {
        if (event.type === EventType.MOUSE_BUTTON_PRESS) {
            const inViewport = event.x >= VIEWPORT.x && event.x < VIEWPORT.x + VIEWPORT.w && event.y >= VIEWPORT.y && event.y < VIEWPORT.y + VIEWPORT.h;
            this._look = event.button === MouseButton.LEFT && inViewport ? { x: event.x, y: event.y, dragging: false } : null;
        } else if (event.type === EventType.MOUSE_BUTTON_RELEASE) {
            this._look = null;
        } else if (event.type === EventType.MOUSE_MOVE && this._look && event.buttons.has(MouseButton.LEFT)) {
            const look = this._look;
            const dx = event.x - look.x, dy = event.y - look.y;
            if (!look.dragging && Math.abs(dx) <= LONG_PRESS_SLOP && Math.abs(dy) <= LONG_PRESS_SLOP)
                return;
            look.dragging = true;
            look.x = event.x;
            look.y = event.y;
            const p = this._party;
            p.yaw -= dx * MOUSE_LOOK_SENSITIVITY / 2048 * 2 * Math.PI;
            const maxPitch = MOUSE_LOOK_MAX_PITCH / 2048 * 360;
            p.pitch = Math.min(maxPitch, Math.max(-maxPitch, p.pitch - dy * MOUSE_LOOK_SENSITIVITY / 2048 * 360));
        }
    }

    private handleTravelEvent(panel: TravelPanel, event: InputEvent): void {
        if (event.type === EventType.ACTION_PRESS) {
            if (event.action === InputAction.ESCAPE)
                this.cancelTravel();
            else if (event.action === InputAction.INTERACT)
                panel.buttons[1].button.onClick();
        } else if (event.type === EventType.MOUSE_BUTTON_PRESS && event.button === MouseButton.LEFT) {
            this._pressed = panel.buttons.find(b => b.button.contains(event.x, event.y))?.button ?? null;
        } else if (event.type === EventType.MOUSE_BUTTON_RELEASE && event.button === MouseButton.LEFT) {
            const pressed = this._pressed;
            this._pressed = null;
            if (pressed?.contains(event.x, event.y))
                pressed.onClick();
        }
    }

    dispose(): void {
        this._gl.dispose();
    }
}
