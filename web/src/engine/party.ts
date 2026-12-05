import { InputAction } from '../io/inputAction.js';
import { OutdoorTerrain } from './outdoor/outdoorTerrain.js';

/** Defaults from the gameplay section of `GameConfig.h` and from `Party::Party`. */
export const PARTY_WALK_SPEED = 384;
export const PARTY_EYE_LEVEL = 160;
export const PARTY_YAW_ROTATION_SPEED = 90;
const PITCH_SPEED = 60;
const MAX_PITCH = 60;
const BACKWARD_FACTOR = 0.5;
const STRAFE_FACTOR = 0.5;
const RUN_FACTOR = 2;

/**
 * Party position and view, moved by the held movement actions the way `pushPartyOutdoorActions` and the
 * `PARTY_*` cases of `UpdateActors_ODM` move it. Collisions with models are not ported, the party follows the terrain.
 */
export class Party {
    x = 0;
    y = 0;
    z = 0;
    /** Radians, 0 looks east, counterclockwise like `_viewYaw`. */
    yaw = 0;
    /** Degrees, positive looks up. */
    pitch = 0;
    alwaysRun = false;

    update(held: ReadonlySet<InputAction>, dt: number, terrain: OutdoorTerrain): void {
        const turn = PARTY_YAW_ROTATION_SPEED * Math.PI / 180 * dt;
        if (held.has(InputAction.TURN_LEFT))
            this.yaw += turn;
        if (held.has(InputAction.TURN_RIGHT))
            this.yaw -= turn;
        if (held.has(InputAction.LOOK_UP))
            this.pitch = Math.min(MAX_PITCH, this.pitch + PITCH_SPEED * dt);
        if (held.has(InputAction.LOOK_DOWN))
            this.pitch = Math.max(-MAX_PITCH, this.pitch - PITCH_SPEED * dt);

        const speed = PARTY_WALK_SPEED * (this.alwaysRun ? RUN_FACTOR : 1) * dt;
        let forward = 0;
        let side = 0;
        if (held.has(InputAction.MOVE_FORWARD))
            forward += 1;
        if (held.has(InputAction.MOVE_BACKWARDS))
            forward -= BACKWARD_FACTOR;
        if (held.has(InputAction.STRAFE_LEFT))
            side += STRAFE_FACTOR;
        if (held.has(InputAction.STRAFE_RIGHT))
            side -= STRAFE_FACTOR;

        const cos = Math.cos(this.yaw), sin = Math.sin(this.yaw);
        const limit = 63 * 512;
        this.x = Math.max(-limit, Math.min(limit, this.x + (cos * forward - sin * side) * speed));
        this.y = Math.max(-limit, Math.min(limit, this.y + (sin * forward + cos * side) * speed));
        this.z = terrain.heightByPos(this.x, this.y);
    }

    centerView(): void {
        this.pitch = 0;
    }
}
