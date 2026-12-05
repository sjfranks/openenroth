import { RgbaImage } from '../library/image/image.js';
import { Localization, LstrId } from '../engine/localization.js';
import { Renderer, TextRenderer } from '../engine/renderer.js';
import { ResourceManager } from '../engine/resourceManager.js';
import { Button } from './screen.js';

const WHITE: [number, number, number] = [255, 255, 255];
const SIDE_TEXT_BOX_POS_X = 484;
const SIDE_TEXT_BOX_WIDTH = 144;

interface TravelImages {
    background: RgbaImage;
    rightPanel: RgbaImage;
    icon: RgbaImage;
    cancel: RgbaImage;
    ok: RgbaImage;
}

/** Port of `GUIWindow_Travel`, the panel that asks whether to walk off the map. */
export class TravelPanel {
    readonly buttons: { button: Button; hint: string }[];

    private constructor(
        private readonly _images: TravelImages,
        private readonly _font: TextRenderer,
        private readonly _title: string,
        private readonly _text: string,
        okHint: string,
        cancelHint: string,
        onOk: () => void,
        onCancel: () => void,
    ) {
        this.buttons = [
            { button: new Button(556, 445, 75, 33, onCancel), hint: cancelHint },
            { button: new Button(476, 445, 75, 33, onOk), hint: okHint },
            { button: new Button(521, 38, 63, 73, onOk), hint: okHint },
            { button: new Button(8, 8, 460, 344, onOk), hint: okHint },
        ];
    }

    /**
     * @param resources                 Game data.
     * @param localization              Strings from `global.txt`.
     * @param currentName               Name of the map the party is leaving.
     * @param destinationName           Name of the map the party walks to.
     * @param days                      Travel time.
     * @param onOk                      Called when the player chooses to travel.
     * @param onCancel                  Called when the player chooses to stay.
     * @return                          The panel, or `null` if its icons or font are missing.
     */
    static async create(resources: ResourceManager, localization: Localization, currentName: string, destinationName: string,
                        days: number, onOk: () => void, onCancel: () => void): Promise<TravelPanel | null> {
        const icon = async (name: string) => resources.icons.exists(name) ? resources.icon(name) : null;
        const images = {
            background: await icon('evt02'),
            rightPanel: await icon('ib-mb-a'),
            icon: await icon('outside'),
            cancel: await icon('x_x_u'),
            ok: await icon('x_ok_u'),
        };
        if (Object.values(images).some(image => image === null) || !resources.icons.exists('create.fnt'))
            return null;
        const font = new TextRenderer(await resources.font('create.fnt'));

        let text = days === 1
            ? localization.format(LstrId.IT_WILL_TAKE_D_DAY_TO_CROSS_TO_S, 1, destinationName)
            : localization.format(LstrId.IT_WILL_TAKE_D_DAYS_TO_TRAVEL_TO_S, days, destinationName);
        text += '\n \n';
        text += localization.format(LstrId.DO_YOU_WISH_TO_LEAVE_S_1, currentName);
        return new TravelPanel(images as TravelImages, font, destinationName, text,
            localization.format(LstrId.LEAVE_S, currentName), localization.str(LstrId.STAY_IN_THIS_AREA), onOk, onCancel);
    }

    /** @return                         Status bar hint for the button under the cursor. */
    hint(x: number, y: number): string {
        return this.buttons.find(b => b.button.contains(x, y))?.hint ?? '';
    }

    draw(renderer: Renderer): void {
        const images = this._images;
        renderer.drawImage(images.background, 477, 0);
        renderer.drawImage(images.rightPanel, 468, 0);
        renderer.drawImage(images.icon, 521, 38);
        renderer.drawImage(images.cancel, 556, 451);
        renderer.drawImage(images.ok, 476, 451);
        this._font.drawTitle(renderer, this._title, 493, 4, 126, 3, WHITE);
        const y = Math.trunc((212 - this._font.textHeight(this._text, SIDE_TEXT_BOX_WIDTH)) / 2) + 101;
        this._font.drawTitle(renderer, this._text, SIDE_TEXT_BOX_POS_X, y, SIDE_TEXT_BOX_WIDTH, 3, WHITE);
    }
}
