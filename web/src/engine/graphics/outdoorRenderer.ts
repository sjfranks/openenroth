import { RgbaImage } from '../../library/image/image.js';
import { FACE_IS_INVISIBLE, FACE_IS_PORTAL, OdmLocation } from '../outdoor/odm.js';
import { gridToWorld } from '../outdoor/outdoorTerrain.js';
import { TileTable } from '../tileTable.js';
import { lookDir, multiply, perspective } from './math.js';

const VERTEX_SHADER = `#version 300 es
in vec3 aPos;
in vec2 aUv;
in float aShade;
uniform mat4 uViewProj;
out vec2 vUv;
out float vShade;
out float vDepth;
void main() {
    gl_Position = uViewProj * vec4(aPos, 1.0);
    vUv = aUv;
    vShade = aShade;
    vDepth = gl_Position.w;
}`;

const FRAGMENT_SHADER = `#version 300 es
precision mediump float;
in vec2 vUv;
in float vShade;
in float vDepth;
uniform sampler2D uTex;
uniform vec3 uFogColor;
uniform vec2 uFog;
out vec4 outColor;
void main() {
    vec4 c = texture(uTex, vUv);
    if (c.a < 0.5)
        discard;
    float fog = clamp((vDepth - uFog.x) / (uFog.y - uFog.x), 0.0, 1.0);
    outColor = vec4(mix(c.rgb * vShade, uFogColor, fog), 1.0);
}`;

/** Floats per vertex: position, uv, shade. */
const STRIDE = 6;

/** Texture name of water, drawn with the `HDWTR*` animation frames instead. */
const WATER_TEXTURE = 'wtrtyl';
const WATER_FRAME_COUNT = 7;

interface Batch {
    /** One texture, or the animation frames of water. */
    textures: WebGLTexture[];
    vao: WebGLVertexArrayObject;
    count: number;
}

export interface Camera {
    x: number;
    y: number;
    z: number;
    /** Radians, 0 looks east, counterclockwise. */
    yaw: number;
    /** Radians, positive looks up. */
    pitch: number;
}

/** Upright sprite quad, bottom center at `(x, y, z)`, in world units. */
export interface Billboard {
    x: number;
    y: number;
    z: number;
    width: number;
    height: number;
    mirror: boolean;
    texture: WebGLTexture;
    /** Status bar text when the billboard is pointed at. */
    label?: string;
}

export type TextureLoader = (name: string) => Promise<RgbaImage | null>;

/** Light comes from the south-east and above, faces turned away get darker. */
function shadeFor(nx: number, ny: number, nz: number): number {
    const lx = 0.4, ly = -0.4, lz = 0.82;
    return 0.55 + 0.45 * Math.max(0, nx * lx + ny * ly + nz * lz);
}

/**
 * WebGL2 renderer for an outdoor location, terrain and models. Geometry is batched by texture once on load.
 */
export class OutdoorRenderer {
    readonly canvas: HTMLCanvasElement;
    private readonly _gl: WebGL2RenderingContext;
    private readonly _program: WebGLProgram;
    private readonly _uViewProj: WebGLUniformLocation;
    private readonly _uFogColor: WebGLUniformLocation;
    private readonly _uFog: WebGLUniformLocation;
    private _batches: Batch[] = [];
    private _billboardVao: WebGLVertexArrayObject | null = null;
    private _sky: { texture: WebGLTexture; width: number; height: number; vao: WebGLVertexArrayObject; buffer: WebGLBuffer } | null = null;
    private _billboardBuffer: WebGLBuffer | null = null;
    private readonly _fallback: WebGLTexture;
    private _viewProj: Float32Array | null = null;
    private _lastCamera: Camera | null = null;

    /**
     * @param width                     Viewport width.
     * @param height                    Viewport height.
     * @param fovX                      Horizontal field of view, in radians.
     */
    constructor(width: number, height: number, private readonly _fovX: number) {
        this.canvas = document.createElement('canvas');
        this.canvas.width = width;
        this.canvas.height = height;
        const gl = this.canvas.getContext('webgl2', { antialias: false, preserveDrawingBuffer: true });
        if (!gl)
            throw new Error('WebGL2 is not supported on this device');
        this._gl = gl;
        this._program = link(gl, VERTEX_SHADER, FRAGMENT_SHADER);
        this._uViewProj = gl.getUniformLocation(this._program, 'uViewProj')!;
        this._uFogColor = gl.getUniformLocation(this._program, 'uFogColor')!;
        this._uFog = gl.getUniformLocation(this._program, 'uFog')!;
        this._fallback = this.upload(new RgbaImage(1, 1, new Uint8ClampedArray([128, 128, 128, 255])));
    }

    /**
     * @param location                  Location to draw.
     * @param tiles                     Tile table, for the terrain texture names.
     * @param loadTexture               Loads a texture from bitmaps.lod, null if it doesn't exist.
     */
    async load(location: OdmLocation, tiles: TileTable, loadTexture: TextureLoader): Promise<void> {
        const groups = new Map<string, { data: number[]; size: [number, number] | null }>();
        const group = (name: string): number[] => {
            let g = groups.get(name);
            if (!g) {
                g = { data: [], size: null };
                groups.set(name, g);
            }
            return g.data;
        };

        // Terrain. Each cell is one tile texture stretched over two triangles.
        for (let gy = 0; gy < 127; gy++) {
            for (let gx = 0; gx < 127; gx++) {
                const name = tiles.tile(location.tileMap[gy * 128 + gx]).textureName.toLowerCase() || 'pending';
                const h = (x: number, y: number): number => 32 * location.heightMap[y * 128 + x];
                const [x0, y0] = gridToWorld(gx, gy);
                const [x1, y1] = gridToWorld(gx + 1, gy + 1);
                const z00 = h(gx, gy), z10 = h(gx + 1, gy), z01 = h(gx, gy + 1), z11 = h(gx + 1, gy + 1);
                const nx = (z00 - z10 + z01 - z11) / 2, ny = (z01 - z00 + z11 - z10) / 2;
                const shade = shadeFor(nx / 512, ny / 512, 1 / Math.hypot(nx / 512, ny / 512, 1));
                const v = (x: number, y: number, z: number, u: number, w: number): number[] => [x, y, z, u, w, shade];
                group(name).push(
                    ...v(x0, y0, z00, 0, 0), ...v(x1, y0, z10, 1, 0), ...v(x1, y1, z11, 1, 1),
                    ...v(x0, y0, z00, 0, 0), ...v(x1, y1, z11, 1, 1), ...v(x0, y1, z01, 0, 1),
                );
            }
        }

        // Models, with texel uvs that are divided by the texture size once the texture is loaded.
        const modelGroups = new Map<string, number[]>();
        for (const model of location.models) {
            for (const face of model.faces) {
                if (face.attributes & (FACE_IS_INVISIBLE | FACE_IS_PORTAL) || face.vertexIds.length < 3)
                    continue;
                const shade = shadeFor(...face.normal);
                const data = modelGroups.get(face.texture.toLowerCase()) ?? [];
                modelGroups.set(face.texture.toLowerCase(), data);
                const vert = (i: number): number[] => {
                    const id = face.vertexIds[i];
                    return [model.vertices[id * 3], model.vertices[id * 3 + 1], model.vertices[id * 3 + 2],
                        face.textureUs[i] + face.textureDeltaU, face.textureVs[i] + face.textureDeltaV, shade];
                };
                for (let i = 1; i + 1 < face.vertexIds.length; i++)
                    data.push(...vert(0), ...vert(i), ...vert(i + 1));
            }
        }

        const names = new Set([...groups.keys(), ...modelGroups.keys()]);
        const textures = new Map<string, (RgbaImage | null)[]>();
        const loadFrames = async (name: string): Promise<(RgbaImage | null)[]> => {
            const load = (n: string) => loadTexture(n).catch(() => null);
            if (name !== WATER_TEXTURE)
                return [await load(name)];
            const frames = await Promise.all(Array.from({ length: WATER_FRAME_COUNT }, (_, i) => load(`hdwtr${String(i).padStart(3, '0')}`)));
            return frames.every(f => f) ? frames : [await load(name)];
        };
        await Promise.all([...names].map(async n => textures.set(n, await loadFrames(n))));

        this.dispose();
        for (const [name, { data }] of groups)
            this.addBatch(textures.get(name) ?? [null], data);
        for (const [name, data] of modelGroups) {
            const images = textures.get(name) ?? [null];
            const w = images[0]?.width ?? 128, h = images[0]?.height ?? 128;
            for (let i = 0; i < data.length; i += STRIDE) {
                data[i + 3] /= w;
                data[i + 4] /= h;
            }
            this.addBatch(images, data);
        }
    }

    /**
     * Uploads a sprite image for `drawBillboards`.
     *
     * @return                          Texture handle.
     */
    uploadSprite(image: RgbaImage): WebGLTexture {
        const texture = this.upload(image);
        const gl = this._gl;
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        return texture;
    }

    /** Sets the sky texture, a bitmap that tiles over a plane above the camera like in `OpenGLRenderer::DrawOutdoorSky`. */
    setSky(image: RgbaImage): void {
        const gl = this._gl;
        const vao = gl.createVertexArray()!;
        gl.bindVertexArray(vao);
        const buffer = gl.createBuffer()!;
        gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
        this.bindAttributes();
        gl.bindVertexArray(null);
        this._sky = { texture: this.upload(image), width: image.width, height: image.height, vao, buffer };
    }

    render(camera: Camera, skyColor: [number, number, number], billboards: Billboard[] = [], timeMs = 0): void {
        const gl = this._gl;
        gl.viewport(0, 0, this.canvas.width, this.canvas.height);
        gl.clearColor(skyColor[0], skyColor[1], skyColor[2], 1);
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
        gl.enable(gl.DEPTH_TEST);
        gl.useProgram(this._program);

        const dir: [number, number, number] = [
            Math.cos(camera.yaw) * Math.cos(camera.pitch),
            Math.sin(camera.yaw) * Math.cos(camera.pitch),
            Math.sin(camera.pitch),
        ];
        const aspect = this.canvas.width / this.canvas.height;
        const proj = perspective(2 * Math.atan(Math.tan(this._fovX / 2) / aspect), aspect, 16, 40000);
        this._viewProj = multiply(proj, lookDir([camera.x, camera.y, camera.z], dir));
        this._lastCamera = camera;
        gl.uniformMatrix4fv(this._uViewProj, false, this._viewProj);
        gl.uniform3f(this._uFogColor, skyColor[0], skyColor[1], skyColor[2]);
        gl.uniform2f(this._uFog, 16000, 38000);

        if (this._sky)
            this.drawSky(camera, timeMs);

        // Seven evenly spaced frames a second, as in `waterAnimationFrame`.
        const waterFrame = Math.floor((timeMs / 1000 % 1) * WATER_FRAME_COUNT);
        for (const batch of this._batches) {
            gl.bindTexture(gl.TEXTURE_2D, batch.textures.length > 1 ? batch.textures[waterFrame] : batch.textures[0]);
            gl.bindVertexArray(batch.vao);
            gl.drawArrays(gl.TRIANGLES, 0, batch.count);
        }
        this.drawBillboards(camera, billboards);
        gl.bindVertexArray(null);
    }

    /**
     * Draws the sky as a large plane above the camera, scrolling with time. Distant parts of the plane fade into the
     * fog color, which hides the plane's edge at the horizon.
     */
    private drawSky(camera: Camera, timeMs: number): void {
        const gl = this._gl;
        const sky = this._sky!;
        const size = 40000, height = 3000;
        const z = camera.z + height;
        const scroll = timeMs / 16;
        const quad: number[] = [];
        const v = (dx: number, dy: number): number[] => {
            const x = camera.x + dx, y = camera.y + dy;
            return [x, y, z, (x / 16 + scroll) / sky.width, (y / 16 + scroll) / sky.height, 1];
        };
        quad.push(...v(-size, -size), ...v(size, -size), ...v(size, size), ...v(-size, -size), ...v(size, size), ...v(-size, size));
        gl.depthMask(false);
        gl.bindVertexArray(sky.vao);
        gl.bindBuffer(gl.ARRAY_BUFFER, sky.buffer);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(quad), gl.DYNAMIC_DRAW);
        gl.bindTexture(gl.TEXTURE_2D, sky.texture);
        gl.drawArrays(gl.TRIANGLES, 0, 6);
        gl.depthMask(true);
    }

    /** Draws upright quads that turn around their vertical axis to face the camera. */
    /**
     * Finds the billboard under a point of the last rendered frame. Billboards are picked by their rectangles, terrain
     * and models in front of them don't hide them.
     *
     * @param billboards                Billboards of the last frame.
     * @param x                         Point x in canvas pixels.
     * @param y                         Point y in canvas pixels.
     * @param maxDepth                  Billboards further away than this along the view direction are not picked.
     * @return                          The closest billboard under the point, or `null`.
     */
    pickBillboard(billboards: readonly Billboard[], x: number, y: number, maxDepth: number): Billboard | null {
        const m = this._viewProj, camera = this._lastCamera;
        if (!m || !camera)
            return null;
        const lx = -Math.sin(camera.yaw), ly = Math.cos(camera.yaw);
        const w = this.canvas.width, h = this.canvas.height;
        let best: Billboard | null = null;
        let bestDepth = maxDepth;
        for (const b of billboards) {
            let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, depth = 0, behind = false;
            for (const [side, top] of [[1, 0], [-1, 0], [1, 1], [-1, 1]]) {
                const px = b.x + lx * side * b.width / 2, py = b.y + ly * side * b.width / 2, pz = b.z + top * b.height;
                const cw = m[3] * px + m[7] * py + m[11] * pz + m[15];
                if (cw <= 0) {
                    behind = true;
                    break;
                }
                const sx = ((m[0] * px + m[4] * py + m[8] * pz + m[12]) / cw + 1) / 2 * w;
                const sy = (1 - (m[1] * px + m[5] * py + m[9] * pz + m[13]) / cw) / 2 * h;
                minX = Math.min(minX, sx);
                maxX = Math.max(maxX, sx);
                minY = Math.min(minY, sy);
                maxY = Math.max(maxY, sy);
                depth = Math.max(depth, cw);
            }
            if (!behind && depth < bestDepth && x >= minX && x <= maxX && y >= minY && y <= maxY) {
                best = b;
                bestDepth = depth;
            }
        }
        return best;
    }

    private drawBillboards(camera: Camera, billboards: Billboard[]): void {
        if (billboards.length === 0)
            return;
        const gl = this._gl;
        const lx = -Math.sin(camera.yaw), ly = Math.cos(camera.yaw); // Camera's left.
        const data = new Float32Array(billboards.length * 6 * STRIDE);
        let o = 0;
        for (const b of billboards) {
            const hw = b.width / 2;
            const x0 = b.x + lx * hw, y0 = b.y + ly * hw;
            const x1 = b.x - lx * hw, y1 = b.y - ly * hw;
            const z0 = b.z, z1 = b.z + b.height;
            const u0 = b.mirror ? 1 : 0, u1 = b.mirror ? 0 : 1;
            const quad = [x0, y0, z1, u0, 0, x1, y1, z1, u1, 0, x1, y1, z0, u1, 1, x0, y0, z1, u0, 0, x1, y1, z0, u1, 1, x0, y0, z0, u0, 1];
            for (let i = 0; i < 6; i++) {
                data.set(quad.slice(i * 5, i * 5 + 5), o);
                data[o + 5] = 1;
                o += STRIDE;
            }
        }
        if (!this._billboardVao) {
            this._billboardVao = gl.createVertexArray()!;
            gl.bindVertexArray(this._billboardVao);
            this._billboardBuffer = gl.createBuffer()!;
            gl.bindBuffer(gl.ARRAY_BUFFER, this._billboardBuffer);
            this.bindAttributes();
        }
        gl.bindVertexArray(this._billboardVao);
        gl.bindBuffer(gl.ARRAY_BUFFER, this._billboardBuffer);
        gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW);
        billboards.forEach((b, i) => {
            gl.bindTexture(gl.TEXTURE_2D, b.texture);
            gl.drawArrays(gl.TRIANGLES, i * 6, 6);
        });
    }

    dispose(): void {
        const gl = this._gl;
        for (const batch of this._batches) {
            gl.deleteVertexArray(batch.vao);
            for (const texture of batch.textures)
                if (texture !== this._fallback)
                    gl.deleteTexture(texture);
        }
        this._batches = [];
    }

    private addBatch(images: (RgbaImage | null)[], data: number[]): void {
        if (data.length === 0)
            return;
        const gl = this._gl;
        const vao = gl.createVertexArray()!;
        gl.bindVertexArray(vao);
        const buffer = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW);
        this.bindAttributes();
        gl.bindVertexArray(null);
        this._batches.push({ textures: images.map(image => image ? this.upload(image) : this._fallback), vao, count: data.length / STRIDE });
    }

    private bindAttributes(): void {
        const gl = this._gl;
        const attrib = (name: string, size: number, offset: number): void => {
            const loc = gl.getAttribLocation(this._program, name);
            gl.enableVertexAttribArray(loc);
            gl.vertexAttribPointer(loc, size, gl.FLOAT, false, STRIDE * 4, offset * 4);
        };
        attrib('aPos', 3, 0);
        attrib('aUv', 2, 3);
        attrib('aShade', 1, 5);
    }

    private upload(image: RgbaImage): WebGLTexture {
        const gl = this._gl;
        const texture = gl.createTexture()!;
        gl.bindTexture(gl.TEXTURE_2D, texture);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, image.width, image.height, 0, gl.RGBA, gl.UNSIGNED_BYTE,
            new Uint8Array(image.pixels.buffer, image.pixels.byteOffset, image.pixels.byteLength));
        gl.generateMipmap(gl.TEXTURE_2D);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
        return texture;
    }
}

function link(gl: WebGL2RenderingContext, vs: string, fs: string): WebGLProgram {
    const compile = (type: number, src: string): WebGLShader => {
        const shader = gl.createShader(type)!;
        gl.shaderSource(shader, src);
        gl.compileShader(shader);
        if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS))
            throw new Error(gl.getShaderInfoLog(shader) ?? 'Shader compilation failed');
        return shader;
    };
    const program = gl.createProgram()!;
    gl.attachShader(program, compile(gl.VERTEX_SHADER, vs));
    gl.attachShader(program, compile(gl.FRAGMENT_SHADER, fs));
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS))
        throw new Error(gl.getProgramInfoLog(program) ?? 'Program linking failed');
    return program;
}
