import * as THREE from 'three';

// ---------------------------------------------------------------------------
// 1. AirlockGateShockwaveGLSL
// Frosted vermilion architectural Partition Shutter barrier between replica lanes
// with Fresnel glass sheen, diagonal optical louvers, hex-lattice containment,
// and expanding radial shockwave ring on Sever Network Links.
// ---------------------------------------------------------------------------

export const AIRLOCK_GATE_VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;

  void main() {
    vUv = uv;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    vWorldNormal = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

export const AIRLOCK_GATE_FRAGMENT_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uPartitionLevel;
  uniform float uShockProgress;
  uniform vec3 uPrimaryColor;
  uniform vec3 uAccentColor;
  uniform float uDarkMode;

  varying vec2 vUv;
  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;

  float hexEdge(vec2 p) {
    p *= vec2(18.0, 7.0);
    vec2 r = vec2(1.0, 1.7320508);
    vec2 h = r * 0.5;
    vec2 a = mod(p, r) - h;
    vec2 b = mod(p - h, r) - h;
    vec2 gv = dot(a, a) < dot(b, b) ? a : b;
    float edge = max(abs(gv.x), dot(abs(gv), normalize(r)));
    return smoothstep(0.41, 0.49, edge);
  }

  void main() {
    if (uPartitionLevel < 0.01) discard;

    vec3 N = normalize(gl_FrontFacing ? vWorldNormal : -vWorldNormal);
    vec3 V = normalize(cameraPosition - vWorldPos);
    float fresnel = pow(1.0 - max(abs(dot(N, V)), 0.001), 2.2);

    // Architectural frosted-glass diagonal optical louver bands
    float diag = abs(sin((vUv.x * 26.0 + vUv.y * 5.0) * 3.14159 - uTime * 1.1));
    float louvers = smoothstep(0.84, 0.96, diag);

    // Perimeter machined shutter bevel glow
    float edgeX = min(vUv.x, 1.0 - vUv.x);
    float edgeY = min(vUv.y, 1.0 - vUv.y);
    float frameRim = 1.0 - smoothstep(0.012, 0.055, min(edgeX * 2.2, edgeY));

    // Hex containment lattice & expanding shockwave pulse
    float hex = hexEdge(vUv);
    float centerDist = length((vUv - vec2(0.5, 0.45)) * vec2(2.4, 1.0));
    float waveFront = exp(-pow((centerDist - uShockProgress * 1.45) * 8.5, 2.0)) * (1.0 - smoothstep(0.75, 1.0, uShockProgress));
    float scanLine = 0.5 + 0.5 * sin(vUv.y * 28.0 - uTime * 4.2);

    vec3 baseCol = mix(uPrimaryColor, uAccentColor, fresnel * 0.65 + frameRim * 0.55 + waveFront * 0.85);
    vec3 litCol = baseCol * (0.78 + 0.35 * uDarkMode + hex * 0.48 + louvers * 0.25 + scanLine * 0.08);
    litCol += uAccentColor * (frameRim * 0.65 + waveFront * 1.55);

    float alpha = clamp(
      (0.24 + fresnel * 0.34 + frameRim * 0.44 + hex * 0.16 + waveFront * 0.32) * uPartitionLevel,
      0.0,
      0.86
    );

    gl_FragColor = vec4(litCol, alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export function createAirlockGateMaterial(): THREE.ShaderMaterial {
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    vertexShader: AIRLOCK_GATE_VERTEX_SHADER,
    fragmentShader: AIRLOCK_GATE_FRAGMENT_SHADER,
    uniforms: {
      uTime: { value: 0 },
      uPartitionLevel: { value: 1.0 },
      uShockProgress: { value: 0.0 },
      uPrimaryColor: { value: new THREE.Color('#dc2626') },
      uAccentColor: { value: new THREE.Color('#fb923c') },
      uDarkMode: { value: 0.0 },
    },
  });
  mat.userData.tvtCustomShader = 'AirlockGateShockwaveGLSL';
  return mat;
}

// ---------------------------------------------------------------------------
// 2. GossipMergeWaveGLSL
// Luminous emerald anti-entropy convergence arch & radial CRDT auto-merge wave
// locking SGN, TYO, and SFO monoliths into identical SHA-256 on Heal Partition.
// ---------------------------------------------------------------------------

export const GOSSIP_MERGE_VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;

  void main() {
    vUv = uv;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    vWorldNormal = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

export const GOSSIP_MERGE_FRAGMENT_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uMergeStrength;
  uniform float uPulseBurst;
  uniform float uIsDisk;
  uniform vec3 uPrimaryColor;
  uniform vec3 uAccentColor;

  varying vec2 vUv;
  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;

  void main() {
    if (uMergeStrength < 0.01) discard;

    vec3 N = normalize(vWorldNormal);
    vec3 V = normalize(cameraPosition - vWorldPos);
    float fresnel = pow(1.0 - max(abs(dot(N, V)), 0.001), 2.0);

    vec3 col = uPrimaryColor;
    float alpha = 0.0;

    if (uIsDisk > 0.5) {
      // Radial deterministic CRDT auto-merge wave expanding across the drafting deck
      vec2 centered = (vUv - vec2(0.5)) * 2.0;
      float r = length(centered);
      float ringRadius = fract(uTime * 0.42) * 1.15;
      float wave1 = exp(-pow((r - ringRadius) * 11.0, 2.0));
      float wave2 = exp(-pow((r - fract(ringRadius + 0.5) * 1.15) * 14.0, 2.0)) * 0.65;
      float burstRing = exp(-pow((r - (1.0 - uPulseBurst) * 1.35) * 9.0, 2.0)) * uPulseBurst * 1.8;
      float edgeFade = smoothstep(1.0, 0.72, r) * smoothstep(0.04, 0.14, r);
      float gridRing = smoothstep(0.92, 0.99, abs(sin(r * 18.8495)));

      float intensity = (wave1 + wave2 + burstRing + gridRing * 0.25) * edgeFade;
      col = mix(uPrimaryColor, uAccentColor, clamp(burstRing + wave1 * 0.6, 0.0, 1.0)) * (1.1 + burstRing * 1.4);
      alpha = clamp(intensity * uMergeStrength * (0.42 + uPulseBurst * 0.5), 0.0, 0.85);
    } else {
      // Counter-propagating emerald gossip packets streaming through the convergence arch
      float flowA = fract(vUv.x * 3.0 - uTime * 1.25);
      float flowB = fract(vUv.x * 3.0 + uTime * 1.05);
      float packetA = smoothstep(0.0, 0.78, flowA) * smoothstep(1.0, 0.86, flowA);
      float packetB = smoothstep(0.0, 0.78, flowB) * smoothstep(1.0, 0.86, flowB);
      float core = max(packetA, packetB * 0.82);

      col = mix(uPrimaryColor, uAccentColor, clamp(core + uPulseBurst * 0.45, 0.0, 1.0));
      col *= 0.92 + core * 1.45 + fresnel * 0.55 + uPulseBurst * 0.8;
      alpha = clamp((0.36 + core * 0.54 + fresnel * 0.22) * uMergeStrength, 0.0, 0.94);
    }

    gl_FragColor = vec4(col, alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export function createGossipMergeWaveMaterial(isDisk = false): THREE.ShaderMaterial {
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    vertexShader: GOSSIP_MERGE_VERTEX_SHADER,
    fragmentShader: GOSSIP_MERGE_FRAGMENT_SHADER,
    uniforms: {
      uTime: { value: 0 },
      uMergeStrength: { value: 0.0 },
      uPulseBurst: { value: 0.0 },
      uIsDisk: { value: isDisk ? 1.0 : 0.0 },
      uPrimaryColor: { value: new THREE.Color('#059669') },
      uAccentColor: { value: new THREE.Color('#34d399') },
    },
  });
  mat.userData.tvtCustomShader = isDisk ? 'GossipMergeWaveGLSL:Disk' : 'GossipMergeWaveGLSL';
  return mat;
}

// ---------------------------------------------------------------------------
// 3. SectionCutawayGLSL
// Smooth architectural section cutaway exposing the recessed Lamport / Vector-Clock
// Tombstone Vault beneath the brushed-titanium drafting deck, with solid architectural
// poche hatching and warm brushed-brass beveled cut edge.
// ---------------------------------------------------------------------------

export const SECTION_CUTAWAY_VERTEX_SHADER = /* glsl */ `
  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;
  varying vec2 vUv;

  void main() {
    vUv = uv;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    vWorldNormal = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

export const SECTION_CUTAWAY_FRAGMENT_SHADER = /* glsl */ `
  uniform float uCutActive;
  uniform float uCutWindowHalfX;
  uniform float uCutWindowHalfZ;
  uniform vec3 uBaseColor;
  uniform vec3 uPocheColor;
  uniform vec3 uRimColor;
  uniform vec3 uSunDirection;
  uniform vec3 uSunColor;
  uniform vec3 uAmbientColor;

  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;
  varying vec2 vUv;

  void main() {
    // Rectangular cutaway window centered over the recessed Tombstone Vault (x in [-4.8, 4.2], z in [-2.6, 2.6])
    vec2 rel = vec2(abs(vWorldPos.x + 0.3) - uCutWindowHalfX, abs(vWorldPos.z) - uCutWindowHalfZ);
    float signedBoxDist = max(rel.x, rel.y);

    if (uCutActive > 0.05 && signedBoxDist < 0.0) {
      discard;
    }

    vec3 N = normalize(gl_FrontFacing ? vWorldNormal : -vWorldNormal);
    vec3 V = normalize(cameraPosition - vWorldPos);
    vec3 L = normalize(uSunDirection);

    float rimMask = uCutActive > 0.05 ? (1.0 - smoothstep(0.0, 0.24, signedBoxDist)) * uCutActive : 0.0;

    // Subtle precision drafting hairline grid baked cleanly on the titanium shroud
    vec2 gx = abs(fract(vWorldPos.xz * 0.8 + 0.5) - 0.5) / max(fwidth(vWorldPos.xz * 0.8), vec2(0.001));
    float gridLine = 1.0 - min(min(gx.x, gx.y), 1.0);

    vec3 col;
    if (!gl_FrontFacing && uCutActive > 0.05) {
      float hatch = 0.9 + 0.1 * sin((vWorldPos.x + vWorldPos.z) * 18.0);
      col = mix(uPocheColor * hatch, uRimColor * 1.18, rimMask * 0.88);
    } else {
      float diff = max(dot(N, L), 0.0);
      vec3 H = normalize(V + L);
      float spec = pow(max(dot(N, H), 0.0), 42.0) * 0.26;
      float hemi = 0.5 + 0.5 * N.y;

      vec3 surface = mix(uBaseColor, uBaseColor * 0.86, gridLine * 0.35);
      vec3 lit = surface * (uAmbientColor * (0.52 + 0.42 * hemi) + uSunColor * diff * 0.78) + uSunColor * spec;
      col = mix(lit, uRimColor * 1.22, rimMask);
    }

    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export function createSectionCutawayMaterial(): THREE.ShaderMaterial {
  const mat = new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    vertexShader: SECTION_CUTAWAY_VERTEX_SHADER,
    fragmentShader: SECTION_CUTAWAY_FRAGMENT_SHADER,
    uniforms: {
      uCutActive: { value: 0.0 },
      uCutWindowHalfX: { value: 0.01 },
      uCutWindowHalfZ: { value: 0.01 },
      uBaseColor: { value: new THREE.Color('#dfe4ec') },
      uPocheColor: { value: new THREE.Color('#1e293b') },
      uRimColor: { value: new THREE.Color('#d4a052') },
      uSunDirection: { value: new THREE.Vector3(0.55, 0.72, 0.42).normalize() },
      uSunColor: { value: new THREE.Color('#fff9ee') },
      uAmbientColor: { value: new THREE.Color('#c8d4e6') },
    },
  });
  mat.userData.tvtCustomShader = 'SectionCutawayGLSL';
  return mat;
}

// ---------------------------------------------------------------------------
// 4. CausalLatticeBeamGLSL
// Optical-glass waveguide & live multiplayer cursor telemetry pulse shader
// driving synchronized Lamport/HLC light streams along SGN/TYO/SFO lanes.
// ---------------------------------------------------------------------------

export const CAUSAL_LATTICE_VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;

  void main() {
    vUv = uv;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    vWorldNormal = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

export const CAUSAL_LATTICE_FRAGMENT_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uPartitioned;
  uniform float uConverged;
  uniform vec3 uLaneColor;
  uniform vec3 uConvergedColor;
  uniform float uCursorU;

  varying vec2 vUv;
  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;

  void main() {
    vec3 N = normalize(vWorldNormal);
    vec3 V = normalize(cameraPosition - vWorldPos);
    float fresnel = pow(1.0 - max(abs(dot(N, V)), 0.001), 2.4);

    // Dual optical pulse trains & live multiplayer cursor glow spot
    float speed = mix(0.32, 0.14, uPartitioned);
    float wave = fract(vUv.x * 4.0 - uTime * speed);
    float pulse = smoothstep(0.0, 0.82, wave) * smoothstep(1.0, 0.88, wave);

    float cursorDist = abs(vUv.x - uCursorU);
    float cursorBeacon = exp(-cursorDist * cursorDist * 190.0);

    // Millimeter drafting ticks along the glass rail
    float ticks = smoothstep(0.91, 0.98, abs(sin(vUv.x * 94.2477)));
    float centerRibbon = 1.0 - smoothstep(0.08, 0.42, abs(vUv.y - 0.5));

    vec3 activeTint = mix(uLaneColor, uConvergedColor, uConverged * 0.72);
    vec3 col = activeTint * (0.48 + centerRibbon * 0.55 + pulse * 0.95 + fresnel * 0.55);
    col += vec3(0.95, 0.98, 1.0) * (cursorBeacon * 1.15 + ticks * 0.18);

    float alpha = clamp(0.28 + centerRibbon * 0.25 + pulse * 0.3 + cursorBeacon * 0.45 + fresnel * 0.25, 0.15, 0.9);
    gl_FragColor = vec4(col, alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export function createCausalLatticeBeamMaterial(laneColorHex: string): THREE.ShaderMaterial {
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    vertexShader: CAUSAL_LATTICE_VERTEX_SHADER,
    fragmentShader: CAUSAL_LATTICE_FRAGMENT_SHADER,
    uniforms: {
      uTime: { value: 0 },
      uPartitioned: { value: 1.0 },
      uConverged: { value: 0.0 },
      uLaneColor: { value: new THREE.Color(laneColorHex) },
      uConvergedColor: { value: new THREE.Color('#059669') },
      uCursorU: { value: 0.65 },
    },
  });
  mat.userData.tvtCustomShader = 'CausalLatticeBeamGLSL';
  return mat;
}

// ---------------------------------------------------------------------------
// 5. StudioBackdropCycloramaGLSL
// Smooth seamless architectural studio cyclorama dome shifting cleanly between
// Daylight Warm-Porcelain Blueprint and Deep Obsidian Metrology Lab.
// ---------------------------------------------------------------------------

export const STUDIO_CYCLORAMA_VERTEX_SHADER = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = normalize(position);
    vec4 wp = modelMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

export const STUDIO_CYCLORAMA_FRAGMENT_SHADER = /* glsl */ `
  uniform vec3 uZenithColor;
  uniform vec3 uHorizonColor;
  uniform vec3 uGroundColor;
  uniform vec3 uAccentHaloColor;
  uniform float uHaloStrength;

  varying vec3 vDir;

  void main() {
    vec3 d = normalize(vDir);
    float y = d.y;
    vec3 col = y >= 0.0
      ? mix(uHorizonColor, uZenithColor, pow(clamp(y, 0.0, 1.0), 0.62))
      : mix(uHorizonColor, uGroundColor, pow(clamp(-y, 0.0, 1.0), 0.45));

    // Soft studio overhead softbox bounce halo
    float halo = exp(-pow(y - 0.22, 2.0) * 14.0) * (0.55 + 0.45 * clamp(-d.z, 0.0, 1.0));
    col += uAccentHaloColor * halo * uHaloStrength;

    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export function createStudioCycloramaMaterial(): THREE.ShaderMaterial {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    vertexShader: STUDIO_CYCLORAMA_VERTEX_SHADER,
    fragmentShader: STUDIO_CYCLORAMA_FRAGMENT_SHADER,
    uniforms: {
      uZenithColor: { value: new THREE.Color('#d9e3f0') },
      uHorizonColor: { value: new THREE.Color('#f1ede4') },
      uGroundColor: { value: new THREE.Color('#e2ddd2') },
      uAccentHaloColor: { value: new THREE.Color('#ffffff') },
      uHaloStrength: { value: 0.14 },
    },
  });
  mat.userData.tvtCustomShader = 'StudioBackdropCycloramaGLSL';
  return mat;
}
