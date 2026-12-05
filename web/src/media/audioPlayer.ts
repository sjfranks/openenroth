import { SndReader } from '../library/snd/sndReader.js';
import { SoundList } from '../engine/soundList.js';

/**
 * UI sound playback over Web Audio, the `playUISound` part of `AudioPlayer`. Browsers only start audio after a user
 * gesture, so the context is resumed on each play.
 */
export class AudioPlayer {
    private readonly _context = new AudioContext();
    private readonly _buffers = new Map<number, Promise<AudioBuffer | null>>();

    constructor(private readonly _snd: SndReader, private readonly _sounds: SoundList) {}

    playUISound(id: number): void {
        void this._context.resume();
        let buffer = this._buffers.get(id);
        if (!buffer) {
            buffer = this.load(id);
            this._buffers.set(id, buffer);
        }
        void buffer.then(b => {
            if (!b)
                return;
            const source = this._context.createBufferSource();
            source.buffer = b;
            source.connect(this._context.destination);
            source.start();
        });
    }

    private async load(id: number): Promise<AudioBuffer | null> {
        const name = this._sounds.name(id);
        if (!name || !this._snd.exists(name)) {
            console.warn(`AudioPlayer: failed to load sound ${id} (${name ?? ''})`);
            return null;
        }
        try {
            const data = await this._snd.read(name);
            return await this._context.decodeAudioData(data.slice().buffer);
        } catch (e) {
            console.warn(`AudioPlayer: failed to decode sound ${id} (${name}): ${(e as Error).message}`);
            return null;
        }
    }
}
