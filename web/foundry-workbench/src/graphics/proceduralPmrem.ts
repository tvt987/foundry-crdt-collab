import * as THREE from 'three';

export type StudioLightingTheme = 'daylight' | 'obsidian';

interface EnvPanelSpec {
  readonly position: readonly [number, number, number];
  readonly lookAt: readonly [number, number, number];
  readonly size: readonly [number, number];
  readonly colorHex: string;
  readonly intensity: number;
}

function buildPmremFromStudioScene(
  pmrem: THREE.PMREMGenerator,
  zenithHex: string,
  horizonHex: string,
  groundHex: string,
  panels: readonly EnvPanelSpec[],
  sigma = 0.032,
): THREE.WebGLRenderTarget {
  const envScene = new THREE.Scene();
  const disposables: Array<{ dispose(): void }> = [];

  const domeGeo = new THREE.SphereGeometry(48, 28, 18);
  const domeMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uZenith: { value: new THREE.Color(zenithHex) },
      uHorizon: { value: new THREE.Color(horizonHex) },
      uGround: { value: new THREE.Color(groundHex) },
    },
    vertexShader: `
      varying vec3 vWorldDir;
      void main() {
        vWorldDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uZenith;
      uniform vec3 uHorizon;
      uniform vec3 uGround;
      varying vec3 vWorldDir;
      void main() {
        float h = vWorldDir.y;
        vec3 col = h >= 0.0
          ? mix(uHorizon, uZenith, pow(clamp(h, 0.0, 1.0), 0.55))
          : mix(uHorizon * 0.72, uGround, pow(clamp(-h, 0.0, 1.0), 0.45));
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const dome = new THREE.Mesh(domeGeo, domeMat);
  envScene.add(dome);
  disposables.push(domeGeo, domeMat);

  const planeGeo = new THREE.PlaneGeometry(1, 1);
  disposables.push(planeGeo);

  for (const spec of panels) {
    const col = new THREE.Color(spec.colorHex).multiplyScalar(spec.intensity);
    const panelMat = new THREE.MeshBasicMaterial({
      color: col,
      side: THREE.DoubleSide,
      toneMapped: false,
    });
    const mesh = new THREE.Mesh(planeGeo, panelMat);
    mesh.position.set(spec.position[0], spec.position[1], spec.position[2]);
    mesh.scale.set(spec.size[0], spec.size[1], 1);
    mesh.lookAt(spec.lookAt[0], spec.lookAt[1], spec.lookAt[2]);
    envScene.add(mesh);
    disposables.push(panelMat);
  }

  const target = pmrem.fromScene(envScene, sigma);
  for (const item of disposables) {
    item.dispose();
  }
  return target;
}

/**
 * Dual pre-baked PMREM IBL controller:
 * - ClinicalDaylightPMREM (Warm-Porcelain Drafting Daylight, D65 skylight coffer)
 * - ObsidianLabPMREM (Deep Obsidian Night Metrology Studio, overhead linear LED bays)
 * Dirty-checks theme switches so scene.environment is NEVER reassigned inside rAF (Rule 10).
 */
export class DualStudioPmremRig {
  private readonly daylightTarget: THREE.WebGLRenderTarget;
  private readonly obsidianTarget: THREE.WebGLRenderTarget;
  private appliedTheme: StudioLightingTheme | null = null;
  private isDisposed = false;

  public constructor(renderer: THREE.WebGLRenderer) {
    const pmrem = new THREE.PMREMGenerator(renderer);

    this.daylightTarget = buildPmremFromStudioScene(
      pmrem,
      '#cbd9ea',
      '#ede9df',
      '#bab4a8',
      [
        { position: [0, 24, 0], lookAt: [0, 0, 0], size: [30, 30], colorHex: '#ffffff', intensity: 3.1 },
        { position: [22, 13, 10], lookAt: [0, 1.5, 0], size: [18, 11], colorHex: '#fff8ec', intensity: 2.8 },
        { position: [-22, 11, -9], lookAt: [0, 1.5, 0], size: [16, 10], colorHex: '#cce0f7', intensity: 2.0 },
        { position: [0, 6, -24], lookAt: [0, 1.5, 0], size: [26, 6], colorHex: '#e2eaf5', intensity: 1.5 },
      ],
      0.036,
    );

    this.obsidianTarget = buildPmremFromStudioScene(
      pmrem,
      '#060b18',
      '#111d36',
      '#050812',
      [
        { position: [-8, 22, 0], lookAt: [-8, 0, 0], size: [3.4, 28], colorHex: '#d2f0ff', intensity: 4.8 },
        { position: [8, 22, 0], lookAt: [8, 0, 0], size: [3.4, 28], colorHex: '#9edbff', intensity: 4.4 },
        { position: [-20, 7, -12], lookAt: [0, 1.5, 0], size: [18, 4.8], colorHex: '#3b82f6', intensity: 3.1 },
        { position: [20, 6, 12], lookAt: [0, 1.5, 0], size: [14, 4.2], colorHex: '#10b981', intensity: 2.5 },
      ],
      0.022,
    );

    pmrem.dispose();
  }

  public applyTheme(scene: THREE.Scene, renderer: THREE.WebGLRenderer, theme: StudioLightingTheme): boolean {
    if (this.isDisposed || this.appliedTheme === theme) {
      return false;
    }
    this.appliedTheme = theme;
    if (theme === 'daylight') {
      scene.environment = this.daylightTarget.texture;
      scene.environmentIntensity = 0.94;
      renderer.toneMappingExposure = 1.06;
    } else {
      scene.environment = this.obsidianTarget.texture;
      scene.environmentIntensity = 1.02;
      renderer.toneMappingExposure = 1.12;
    }
    return true;
  }

  public dispose(): void {
    if (this.isDisposed) return;
    this.isDisposed = true;
    this.daylightTarget.dispose();
    this.obsidianTarget.dispose();
  }
}
