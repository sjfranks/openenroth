import { DataFileSystem } from './engine/dataFileSystem.js';
import { Renderer } from './engine/renderer.js';
import { ResourceManager } from './engine/resourceManager.js';
import { AssetBrowser } from './gui/assetBrowser.js';
import { ImageScreen } from './gui/imageScreen.js';
import { CreditsScreen } from './gui/creditsScreen.js';
import { MainMenu } from './gui/mainMenu.js';
import { NEW_GAME_START, OutdoorScreen, PartyStart } from './gui/outdoorScreen.js';
import { TileTable } from './engine/tileTable.js';
import { MapTable } from './engine/mapTable.js';
import { Localization } from './engine/localization.js';
import { SoundId, SoundList } from './engine/soundList.js';
import { SndReader } from './library/snd/sndReader.js';
import { AudioPlayer } from './media/audioPlayer.js';
import { Screen } from './gui/screen.js';
import { DEFAULT_KEY_BINDINGS } from './io/inputAction.js';
import { EventType, InputEvent, MouseButton } from './platform/inputEvents.js';
import { computeLayout, Layout, toRenderCoords } from './platform/layout.js';
import { TouchControls } from './platform/touchControls.js';

const app = document.getElementById('app')!;
const surface = document.getElementById('game') as HTMLCanvasElement;
const picker = document.getElementById('picker')!;
const pickerStatus = document.getElementById('picker-status')!;
const folderInput = document.getElementById('folder-input') as HTMLInputElement;
const filesInput = document.getElementById('files-input') as HTMLInputElement;
const toolbar = document.getElementById('toolbar')!;

const renderer = new Renderer(surface);
const mouse = { x: 0, y: 0 };
let screen: Screen | null = null;
let layout: Layout;

function dispatch(event: InputEvent): void {
    if (event.type === EventType.MOUSE_MOVE || event.type === EventType.MOUSE_BUTTON_PRESS || event.type === EventType.MOUSE_BUTTON_RELEASE) {
        mouse.x = event.x;
        mouse.y = event.y;
    }
    screen?.handleEvent(event);
}

const controls = new TouchControls(app, surface, dispatch);

function safeAreaInsets(): { top: number; right: number; bottom: number; left: number } {
    const style = getComputedStyle(document.documentElement);
    const px = (name: string): number => parseFloat(style.getPropertyValue(name)) || 0;
    return { top: px('--sat'), right: px('--sar'), bottom: px('--sab'), left: px('--sal') };
}

function relayout(): void {
    const viewport = window.visualViewport;
    const width = viewport?.width ?? window.innerWidth;
    const height = viewport?.height ?? window.innerHeight;
    layout = computeLayout(width, height, safeAreaInsets());
    app.dataset.orientation = layout.orientation;
    surface.style.left = `${layout.game.x}px`;
    surface.style.top = `${layout.game.y}px`;
    surface.style.width = `${layout.game.w}px`;
    surface.style.height = `${layout.game.h}px`;
    controls.applyLayout(layout);
}

window.addEventListener('resize', relayout);
window.visualViewport?.addEventListener('resize', relayout);
relayout();

window.addEventListener('keydown', e => {
    const action = DEFAULT_KEY_BINDINGS.get(e.code);
    if (!action || e.repeat || e.target instanceof HTMLInputElement)
        return;
    dispatch({ type: EventType.ACTION_PRESS, action });
    e.preventDefault();
});
window.addEventListener('keyup', e => {
    const action = DEFAULT_KEY_BINDINGS.get(e.code);
    if (action)
        dispatch({ type: EventType.ACTION_RELEASE, action });
});
surface.addEventListener('mousemove', e => {
    const pos = toRenderCoords(layout.game, e.clientX, e.clientY);
    dispatch({ type: EventType.MOUSE_MOVE, ...pos, button: MouseButton.NONE, buttons: new Set() });
});

function frame(): void {
    if (screen) {
        renderer.clear();
        screen.update(renderer, mouse);
    }
    requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

async function start(files: FileList | null): Promise<void> {
    if (!files || files.length === 0)
        return;
    pickerStatus.textContent = 'Reading game data…';
    try {
        const fs = new DataFileSystem(files);
        const resources = await ResourceManager.open(fs);
        let audio: AudioPlayer | null = null;
        if (fs.exists('sounds/audio.snd') && resources.events.exists('dsounds.bin')) {
            try {
                audio = new AudioPlayer(new SndReader(await fs.read('sounds/audio.snd')), SoundList.parse(await resources.eventsData('dsounds.bin')));
            } catch (e) {
                console.warn(`Sounds are off: ${(e as Error).message}`);
            }
        }
        const clicked = (action: () => void) => (): void => {
            audio?.playUISound(SoundId.StartMainChoice02);
            action();
        };
        const browser = new AssetBrowser(resources, image => {
            browser.hide();
            screen = new ImageScreen(image, () => {
                screen = menu;
                browser.show();
            });
        }, () => {
            browser.hide();
            screen = menu;
        });
        app.append(browser.element);

        const notPorted = (what: string) => (): void => {
            audio?.playUISound(SoundId.Error);
            menu.status = `${what} is not ported to the web yet.`;
        };
        const tiles = TileTable.parse(await resources.eventsData('dtile.bin'));
        const maps = resources.outdoorMaps();
        const mapSelect = document.getElementById('map-select') as HTMLSelectElement;
        mapSelect.replaceChildren(...maps.map(m => new Option(m, m)));
        const mapTable = resources.events.exists('mapstats.txt') ? MapTable.parse(await resources.eventsText('mapstats.txt')) : null;
        const localization = resources.events.exists('global.txt') ? Localization.parse(await resources.eventsText('global.txt')) : null;
        let outdoor: OutdoorScreen | null = null;
        const enterMap = async (name: string, start: PartyStart | null = null): Promise<void> => {
            menu.status = `Loading ${name}…`;
            try {
                const next = await OutdoorScreen.create({
                    resources, tiles, mapName: name, start, maps: mapTable, localization,
                    onEscape: () => {
                        screen = menu;
                        menu.status = '';
                    },
                    onTravel: (fileName, startPoint) => {
                        if (maps.includes(fileName))
                            void enterMap(fileName, startPoint);
                    },
                    onClick: () => audio?.playUISound(SoundId.StartMainChoice02),
                });
                outdoor?.dispose();
                outdoor = next;
                screen = next;
                mapSelect.value = name;
            } catch (e) {
                menu.status = `Cannot load ${name}: ${(e as Error).message}`;
                screen = menu;
            }
        };
        mapSelect.onchange = () => void enterMap(mapSelect.value);
        mapSelect.classList.toggle('hidden', maps.length === 0);

        const menu: MainMenu = await MainMenu.create(resources, {
            newGame: maps.length === 0 ? notPorted('games.lod is missing, so the outdoor maps') : clicked(() => void (maps.includes('out01.odm') ? enterMap('out01.odm', NEW_GAME_START) : enterMap(maps[0]))),
            loadGame: notPorted('Loading games'),
            credits: clicked(() => {
                CreditsScreen.create(resources, () => {
                    screen = menu;
                }).then(credits => {
                    screen = credits;
                }).catch(e => {
                    menu.status = `Cannot show the credits: ${(e as Error).message}`;
                });
            }),
            exit: () => {
                screen = null;
                renderer.clear();
                picker.classList.remove('hidden');
                pickerStatus.textContent = '';
            },
        });
        screen = menu;
        picker.classList.add('hidden');
        toolbar.classList.remove('hidden');
        document.getElementById('open-assets')!.onclick = () => browser.show();
    } catch (e) {
        pickerStatus.textContent = (e as Error).message;
    }
}

folderInput.addEventListener('change', () => void start(folderInput.files));
filesInput.addEventListener('change', () => void start(filesInput.files));
document.getElementById('fullscreen')!.addEventListener('click', () => {
    void document.documentElement.requestFullscreen?.().catch(() => undefined);
});
