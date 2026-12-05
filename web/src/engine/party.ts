import { InputAction } from '../io/inputAction.js';
import { STEP_HEIGHT } from './outdoor/collisions.js';

/** The world the party moves in, `OutdoorCollisions` or a stand-in for tests. */
export interface PartyWorld {
    floorLevel(x: number, y: number, z: number): number;
    resolveWalls(fromX: number, fromY: number, x: number, y: number, z: number, height: number): [number, number];
}

/** Defaults from the gameplay section of `GameConfig.h` and from `Party::Party`. */
export const PARTY_WALK_SPEED = 384;
export const PARTY_EYE_LEVEL = 160;
export const PARTY_YAW_ROTATION_SPEED = 90;
export const PARTY_HEIGHT = 192;
const FALL_ACCELERATION = 1600;
const PITCH_SPEED = 60;
const MAX_PITCH = 60;
const BACKWARD_FACTOR = 0.5;
const STRAFE_FACTOR = 0.5;
const RUN_FACTOR = 2;

/**
 * Party position and view, moved by the held movement actions the way `pushPartyOutdoorActions` and the
 * `PARTY_*` cases of `UpdateActors_ODM` move it. Walls block the party, and it stands on the terrain or on model
 * floors, stepping up at most `STEP_HEIGHT` and falling down.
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
    private _fallSpeed = 0;

    /** Puts the party on the floor at `(x, y)`, from above. */
    placeAt(x: number, y: number, world: PartyWorld): void {
        this.x = x;
        this.y = y;
        this.z = world.floorLevel(x, y, 100000);
        this._fallSpeed = 0;
    }

    update(held: ReadonlySet<InputAction>, dt: number, world: PartyWorld): void {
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
        let x = Math.max(-limit, Math.min(limit, this.x + (cos * forward - sin * side) * speed));
        let y = Math.max(-limit, Math.min(limit, this.y + (sin * forward + cos * side) * speed));
        [x, y] = world.resolveWalls(this.x, this.y, x, y, this.z, PARTY_HEIGHT);

        const floor = world.floorLevel(x, y, this.z + STEP_HEIGHT);
        if (floor > this.z + STEP_HEIGHT + 5) // A ledge too high to step onto blocks like a wall.
            return;
        this.x = x;
        this.y = y;
        if (floor >= this.z) {
            this.z = floor;
            this._fallSpeed = 0;
        } else {
            this._fallSpeed += FALL_ACCELERATION * dt;
            this.z = Math.max(floor, this.z - this._fallSpeed * dt);
            if (this.z === floor)
                this._fallSpeed = 0;
        }
    }

    centerView(): void {
        this.pitch = 0;
    }
}
