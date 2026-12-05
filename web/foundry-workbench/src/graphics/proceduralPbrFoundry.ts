import * as THREE from 'three';

export interface DisposableResource {
  dispose(): void;
}

export class DisposableRegistry {
  private readonly resources = new Set<DisposableResource>();
  private trackedTextures = 0;

  public track<T extends DisposableResource>(resource: T): T {
    if (!this.resources.has(resource)) {
      this.resources.add(resource);
      if (resource instanceof THREE.Texture) {
        this.trackedTextures += 1;
      }
    }
    return resource;
  }

  public trackMany(items: readonly DisposableResource[]): void {
    for (const item of items) {
      this.track(item);
    }
  }

  public get count(): number {
    return this.resources.size;
  }

  public get textureCount(): number {
    return this.trackedTextures;
  }

  public disposeAll(): void {
    for (const res of this.resources) {
      res.dispose();
    }
    this.resources.clear();
    this.trackedTextures = 0;
  }
}

export interface PbrTextureStack {
  readonly id: string;
  readonly size: number;
  readonly map: THREE.DataTexture;
  readonly normalMap: THREE.DataTexture;
  readonly roughnessMap: THREE.DataTexture;
  readonly metalnessMap?: THREE.DataTexture;
  setRepeat(rx: number, ry: number): PbrTextureStack;
  dispose(): void;
}

export interface PbrGeneratorOptions {
  readonly size?: 128 | 256 | 512;
  readonly seed?: number;
  readonly repeatX?: number;
  readonly repeatY?: number;
  readonly normalStrength?: number;
  readonly registry?: DisposableRegistry;
}

export type BrushedMetalPreset =
  | 'brushed-titanium'
  | 'anodized-bronze'
  | 'champagne-gold'
  | 'anodized-obsidian';

function hash2DPeriodic(ix: number, iy: number, period: number, seed: number): number {
  const x = ((ix % period) + period) % period;
  const y = ((iy % period) + period) % period;
  let h = (x * 374761393 + y * 668265263 + seed * 1442695041) | 0;
  h = ((h ^ (h >>> 13)) * 1274126177) | 0;
  h = h ^ (h >>> 16);
  return (h >>> 0) / 4294967295;
}

function fade(t: number): number {
  return t * t * t * (t * (t * 6 - 15) + 10);
}

function valueNoisePeriodic(u: number, v: number, freq: number, seed: number): number {
  const period = Math.max(1, Math.round(freq));
  const fx = u * period;
  const fy = v * period;
  const x0 = Math.floor(fx);
  const y0 = Math.floor(fy);
  const tx = fade(fx - x0);
  const ty = fade(fy - y0);

  const v00 = hash2DPeriodic(x0, y0, period, seed);
  const v10 = hash2DPeriodic(x0 + 1, y0, period, seed);
  const v01 = hash2DPeriodic(x0, y0 + 1, period, seed);
  const v11 = hash2DPeriodic(x0 + 1, y0 + 1, period, seed);

  const nx0 = v00 + (v10 - v00) * tx;
  const nx1 = v01 + (v11 - v01) * tx;
  return nx0 + (nx1 - nx0) * ty;
}

function fbmPeriodic(
  u: number,
  v: number,
  baseFreq: number,
  octaves: number,
  seed: number,
  gain = 0.5,
): number {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  let freq = baseFreq;
  for (let i = 0; i < octaves; i++) {
    sum += amp * valueNoisePeriodic(u, v, freq, seed + i * 97);
    norm += amp;
    freq *= 2;
    amp *= gain;
  }
  return norm > 0 ? sum / norm : 0;
}

function clampByte(v: number): number {
  const n = Math.round(v * 255);
  return n < 0 ? 0 : n > 255 ? 255 : n;
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function createRgbaBuffer(size: number): Uint8Array<ArrayBuffer> {
  return new Uint8Array(new ArrayBuffer(size * size * 4));
}

function buildNormalBufferFromHeight(
  height: Float32Array,
  size: number,
  strength: number,
): Uint8Array<ArrayBuffer> {
  // Rule 2 discipline: cap normal strength strictly <= 0.65 to prevent harsh faceted banding
  const clampedStrength = Math.min(0.65, Math.max(0.05, strength));
  const out = createRgbaBuffer(size);
  const mask = size - 1;
  const isPow2 = (size & mask) === 0;
  const sample = (x: number, y: number): number => {
    const wx = isPow2 ? x & mask : ((x % size) + size) % size;
    const wy = isPow2 ? y & mask : ((y % size) + size) % size;
    return height[wy * size + wx];
  };

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const tl = sample(x - 1, y - 1);
      const t = sample(x, y - 1);
      const tr = sample(x + 1, y - 1);
      const l = sample(x - 1, y);
      const r = sample(x + 1, y);
      const bl = sample(x - 1, y + 1);
      const b = sample(x, y + 1);
      const br = sample(x + 1, y + 1);

      const dx = (tr + 2 * r + br - (tl + 2 * l + bl)) * clampedStrength;
      const dy = (bl + 2 * b + br - (tl + 2 * t + tr)) * clampedStrength;
      const nx = -dx;
      const ny = -dy;
      const nz = 1.0;
      const invLen = 1.0 / Math.hypot(nx, ny, nz);

      const idx = (y * size + x) * 4;
      out[idx] = clampByte(nx * invLen * 0.5 + 0.5);
      out[idx + 1] = clampByte(ny * invLen * 0.5 + 0.5);
      out[idx + 2] = clampByte(nz * invLen * 0.5 + 0.5);
      out[idx + 3] = 255;
    }
  }
  return out;
}

function wrapDataTexture(
  data: Uint8Array<ArrayBuffer>,
  size: number,
  colorSpace: THREE.ColorSpace,
  repeatX: number,
  repeatY: number,
): THREE.DataTexture {
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.colorSpace = colorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(Math.max(0.35, repeatX), Math.max(0.35, repeatY));
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

function finalizePbrStack(
  id: string,
  size: number,
  albedoRgba: Uint8Array<ArrayBuffer>,
  height: Float32Array,
  roughRgba: Uint8Array<ArrayBuffer>,
  options: PbrGeneratorOptions,
  metalRgba?: Uint8Array<ArrayBuffer>,
): PbrTextureStack {
  const repeatX = Math.max(0.35, options.repeatX ?? 1);
  const repeatY = Math.max(0.35, options.repeatY ?? 1);
  const normalStrength = Math.min(0.65, options.normalStrength ?? 0.48);

  const normalRgba = buildNormalBufferFromHeight(height, size, normalStrength);
  const map = wrapDataTexture(albedoRgba, size, THREE.SRGBColorSpace, repeatX, repeatY);
  const normalMap = wrapDataTexture(normalRgba, size, THREE.NoColorSpace, repeatX, repeatY);
  const roughnessMap = wrapDataTexture(roughRgba, size, THREE.NoColorSpace, repeatX, repeatY);
  const metalnessMap = metalRgba
    ? wrapDataTexture(metalRgba, size, THREE.NoColorSpace, repeatX, repeatY)
    : undefined;

  const allTex: THREE.DataTexture[] = [map, normalMap, roughnessMap];
  if (metalnessMap) allTex.push(metalnessMap);

  if (options.registry) {
    options.registry.trackMany(allTex);
  }

  const stack: PbrTextureStack = {
    id,
    size,
    map,
    normalMap,
    roughnessMap,
    metalnessMap,
    setRepeat(rx: number, ry: number): PbrTextureStack {
      for (const tex of allTex) {
        tex.repeat.set(Math.max(0.35, rx), Math.max(0.35, ry));
      }
      return stack;
    },
    dispose(): void {
      for (const tex of allTex) {
        tex.dispose();
      }
    },
  };
  return stack;
}

/**
 * Rule 2 World-Space Box-UV Texel Consistency Normalizer.
 * Projects uniform world-scale planar UVs onto top AND vertical side faces of
 * Box/Extrude/Lathe geometries so vertical aprons never stretch or zebra-stripe.
 */
export function applyWorldSpaceBoxUvs(
  geometry: THREE.BufferGeometry,
  texelScale = 0.45,
): THREE.BufferGeometry {
  const pos = geometry.getAttribute('position');
  if (!pos) return geometry;
  if (!geometry.getAttribute('normal')) {
    geometry.computeVertexNormals();
  }
  const norm = geometry.getAttribute('normal');
  const uvs = new Float32Array(pos.count * 2);

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const nx = Math.abs(norm.getX(i));
    const ny = Math.abs(norm.getY(i));
    const nz = Math.abs(norm.getZ(i));

    let u = 0;
    let v = 0;
    if (ny >= nx && ny >= nz) {
      u = x * texelScale;
      v = z * texelScale;
    } else if (nx >= ny && nx >= nz) {
      u = z * texelScale;
      v = y * texelScale;
    } else {
      u = x * texelScale;
      v = y * texelScale;
    }
    uvs[i * 2] = u;
    uvs[i * 2 + 1] = v;
  }

  geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  return geometry;
}

// 1. Honed Warm-Porcelain Travertine (3 textures: map, normal, roughness)
export function createWarmPorcelainTravertinePbr(options: PbrGeneratorOptions = {}): PbrTextureStack {
  const size = options.size ?? 256;
  const seed = options.seed ?? 101;
  const albedo = createRgbaBuffer(size);
  const rough = createRgbaBuffer(size);
  const height = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const warp = fbmPeriodic(u, v, 3, 3, seed, 0.5) * 0.12;
      const strata = 0.5 + 0.35 * Math.sin((v * 8 + warp * 6) * Math.PI * 2);
      const grain = fbmPeriodic(u, v, 10, 3, seed + 31, 0.5);
      const slabU = (u * 2) % 1;
      const slabV = (v * 2) % 1;
      const joint = slabU < 0.008 || slabV < 0.008 ? 1.0 : 0.0;

      const vein = clamp01(strata * 0.55 + grain * 0.45);
      const r = lerp(0.84, 0.94, vein) - joint * 0.1;
      const g = lerp(0.81, 0.91, vein) - joint * 0.1;
      const b = lerp(0.75, 0.85, vein) - joint * 0.09;

      const idx = (y * size + x) * 4;
      albedo[idx] = clampByte(r);
      albedo[idx + 1] = clampByte(g);
      albedo[idx + 2] = clampByte(b);
      albedo[idx + 3] = 255;

      const rb = clampByte(clamp01(0.46 + (1 - vein) * 0.16 + joint * 0.22));
      rough[idx] = rb;
      rough[idx + 1] = rb;
      rough[idx + 2] = rb;
      rough[idx + 3] = 255;

      height[y * size + x] = clamp01(0.56 + (vein - 0.5) * 0.16 - joint * 0.32);
    }
  }

  return finalizePbrStack('warm-porcelain-travertine', size, albedo, height, rough, {
    normalStrength: 0.42,
    ...options,
  });
}

// 2. Brushed Architectural Metals (4 textures each: map, normal, roughness, metalness)
export function createBrushedMetalPbr(
  options: PbrGeneratorOptions & { readonly preset?: BrushedMetalPreset } = {},
): PbrTextureStack {
  const size = options.size ?? 128;
  const seed = options.seed ?? 303;
  const preset = options.preset ?? 'brushed-titanium';

  const palettes: Record<
    BrushedMetalPreset,
    { base: readonly [number, number, number]; metal: number; roughBase: number }
  > = {
    'brushed-titanium': { base: [0.76, 0.78, 0.81], metal: 0.92, roughBase: 0.24 },
    'anodized-bronze': { base: [0.58, 0.45, 0.31], metal: 0.9, roughBase: 0.28 },
    'champagne-gold': { base: [0.86, 0.74, 0.52], metal: 0.95, roughBase: 0.2 },
    'anodized-obsidian': { base: [0.16, 0.2, 0.27], metal: 0.84, roughBase: 0.3 },
  };
  const cfg = palettes[preset];

  const albedo = createRgbaBuffer(size);
  const rough = createRgbaBuffer(size);
  const metal = createRgbaBuffer(size);
  const height = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const streak = fbmPeriodic(u * 10, v * 0.5, 6, 3, seed, 0.5);
      const fine = valueNoisePeriodic(u * 28, v * 2, 4, seed + 41);
      const patina = fbmPeriodic(u, v, 4, 2, seed + 83, 0.5);

      const shade = 0.89 + streak * 0.14 - (1 - patina) * 0.05;
      const idx = (y * size + x) * 4;
      albedo[idx] = clampByte(cfg.base[0] * shade);
      albedo[idx + 1] = clampByte(cfg.base[1] * shade);
      albedo[idx + 2] = clampByte(cfg.base[2] * shade);
      albedo[idx + 3] = 255;

      const rb = clampByte(clamp01(cfg.roughBase + (streak - 0.5) * 0.12 + (fine - 0.5) * 0.06));
      rough[idx] = rb;
      rough[idx + 1] = rb;
      rough[idx + 2] = rb;
      rough[idx + 3] = 255;

      const mb = clampByte(clamp01(cfg.metal - (1 - patina) * 0.06));
      metal[idx] = mb;
      metal[idx + 1] = mb;
      metal[idx + 2] = mb;
      metal[idx + 3] = 255;

      height[y * size + x] = clamp01(0.5 + (streak - 0.5) * 0.24 + (fine - 0.5) * 0.08);
    }
  }

  return finalizePbrStack(
    `brushed-metal-${preset}`,
    size,
    albedo,
    height,
    rough,
    { normalStrength: 0.45, ...options },
    metal,
  );
}

// 3. Precision Optical Metrology Breadboard & Drafting Datum Grid (4 textures)
export function createOpticalDraftingDeckPbr(options: PbrGeneratorOptions = {}): PbrTextureStack {
  const size = options.size ?? 256;
  const seed = options.seed ?? 707;
  const cells = 6;

  const albedo = createRgbaBuffer(size);
  const rough = createRgbaBuffer(size);
  const metal = createRgbaBuffer(size);
  const height = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    const lv = ((v * cells) % 1) - 0.5;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const lu = ((u * cells) % 1) - 0.5;

      const grain = fbmPeriodic(u * 4, v * 4, 6, 3, seed, 0.5);
      const rDist = Math.hypot(lu, lv);
      const hole = rDist < 0.075 ? 1.0 : 0.0;
      const bevel = rDist >= 0.075 && rDist < 0.115 ? 1.0 : 0.0;
      const majorLine = Math.abs(u - 0.5) < 0.008 || Math.abs(v - 0.5) < 0.008 ? 1.0 : 0.0;
      const gridLine = Math.abs(lu) > 0.47 || Math.abs(lv) > 0.47 ? 1.0 : 0.0;

      const baseTone = 0.82 + grain * 0.06;
      const tone = hole
        ? 0.26
        : bevel
          ? 0.9
          : majorLine
            ? 0.62
            : gridLine
              ? 0.72
              : baseTone;

      const idx = (y * size + x) * 4;
      albedo[idx] = clampByte(tone * 0.96);
      albedo[idx + 1] = clampByte(tone * 0.97);
      albedo[idx + 2] = clampByte(tone * 1.0);
      albedo[idx + 3] = 255;

      const rb = clampByte(hole ? 0.68 : bevel ? 0.18 : 0.28 + grain * 0.08);
      rough[idx] = rb;
      rough[idx + 1] = rb;
      rough[idx + 2] = rb;
      rough[idx + 3] = 255;

      const mb = clampByte(hole ? 0.25 : 0.78);
      metal[idx] = mb;
      metal[idx + 1] = mb;
      metal[idx + 2] = mb;
      metal[idx + 3] = 255;

      height[y * size + x] = hole ? 0.12 : bevel ? 0.66 : gridLine ? 0.42 : 0.56;
    }
  }

  return finalizePbrStack(
    'optical-drafting-deck',
    size,
    albedo,
    height,
    rough,
    { normalStrength: 0.52, ...options },
    metal,
  );
}

// 4. Recessed Tombstone Vault Dark Architectural Slate (3 textures)
export function createTombstoneVaultSlatePbr(options: PbrGeneratorOptions = {}): PbrTextureStack {
  const size = options.size ?? 128;
  const seed = options.seed ?? 909;
  const albedo = createRgbaBuffer(size);
  const rough = createRgbaBuffer(size);
  const height = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const n1 = fbmPeriodic(u, v, 6, 3, seed, 0.55);
      const n2 = valueNoisePeriodic(u * 16, v * 16, 4, seed + 53);
      const cellU = (u * 4) % 1;
      const cellV = (v * 4) % 1;
      const groove = cellU < 0.02 || cellV < 0.02 ? 1.0 : 0.0;

      const lum = lerp(0.11, 0.21, n1) * (1 - groove * 0.35);
      const idx = (y * size + x) * 4;
      albedo[idx] = clampByte(lum * 0.94);
      albedo[idx + 1] = clampByte(lum * 1.0);
      albedo[idx + 2] = clampByte(lum * 1.14);
      albedo[idx + 3] = 255;

      const rb = clampByte(clamp01(0.42 + (1 - n1) * 0.22 + groove * 0.18));
      rough[idx] = rb;
      rough[idx + 1] = rb;
      rough[idx + 2] = rb;
      rough[idx + 3] = 255;

      height[y * size + x] = clamp01(0.52 + (n2 - 0.5) * 0.18 - groove * 0.36);
    }
  }

  return finalizePbrStack('tombstone-vault-slate', size, albedo, height, rough, {
    normalStrength: 0.5,
    ...options,
  });
}
