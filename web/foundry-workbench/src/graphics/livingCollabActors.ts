import * as THREE from 'three';
import { DisposableRegistry } from './proceduralPbrFoundry';
import { CollabChoreographyTargets } from '../engines/collabActivityDirector';
import { dampFactor } from './studioStageRuntime';

export interface LivingCollabActorsRig {
  readonly root: THREE.Group;
  readonly clickableActors: readonly THREE.Object3D[];
  update(
    dt: number,
    elapsedSec: number,
    targets: CollabChoreographyTargets,
    options: {
      readonly isDark: boolean;
      readonly converged: boolean;
      readonly healBurst: number;
    },
  ): void;
}

interface EngineerRig {
  readonly stationGroup: THREE.Group;
  readonly torsoGroup: THREE.Group;
  readonly headGroup: THREE.Group;
  readonly leftEyeGroup: THREE.Group;
  readonly rightEyeGroup: THREE.Group;
  readonly leftShoulder: THREE.Group;
  readonly rightShoulder: THREE.Group;
  readonly leftElbow: THREE.Group;
  readonly rightElbow: THREE.Group;
  readonly haloRingMat: THREE.MeshStandardMaterial;
  readonly deskRimMat: THREE.MeshStandardMaterial;
  readonly screenMats: readonly THREE.MeshStandardMaterial[];
  readonly baseStationY: number;
  readonly sideSign: 1 | -1; // -1 = Left (Minh), +1 = Right (Elena)
  readonly baseYaw: number;
  readonly accentColor: THREE.Color;
}

function createMonitorScreenTexture(config: {
  readonly accent: string;
  readonly secondary: string;
  readonly nodeTag: string;
  readonly headerLine: string;
  readonly metricLine: string;
  readonly variant: 'code' | 'dag';
}): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 320;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#0b1426';
    ctx.fillRect(0, 0, 512, 320);

    // Subtle drafting grid
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
    ctx.lineWidth = 1;
    for (let x = 24; x < 512; x += 32) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, 320);
      ctx.stroke();
    }
    for (let y = 24; y < 320; y += 32) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(512, y);
      ctx.stroke();
    }

    // Top bar
    ctx.fillStyle = 'rgba(15, 23, 42, 0.94)';
    ctx.fillRect(0, 0, 512, 46);
    ctx.fillStyle = config.accent;
    ctx.fillRect(0, 0, 10, 46);
    ctx.fillRect(0, 44, 512, 2);

    ctx.fillStyle = config.accent;
    ctx.font = '700 18px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillText(config.nodeTag, 22, 29);

    ctx.fillStyle = '#e2e8f0';
    ctx.font = '600 14px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillText(config.headerLine, 184, 29);

    if (config.variant === 'code') {
      const lineWidths = [260, 195, 320, 240, 160, 290, 215, 335];
      for (let i = 0; i < lineWidths.length; i++) {
        const y = 72 + i * 24;
        ctx.fillStyle = 'rgba(148, 163, 184, 0.42)';
        ctx.fillRect(24, y, 22, 10);
        ctx.fillStyle = i % 3 === 0 ? config.accent : i % 3 === 1 ? '#e2e8f0' : config.secondary;
        ctx.fillRect(58, y, lineWidths[i], 10);
      }
      // Live cursor block
      ctx.fillStyle = '#10b981';
      ctx.fillRect(280, 72 + 5 * 24 - 2, 12, 14);
    } else {
      // Causal DAG / Vector Clock waveform chart
      ctx.strokeStyle = config.accent;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(32, 210);
      ctx.bezierCurveTo(120, 120, 210, 240, 310, 130);
      ctx.bezierCurveTo(380, 90, 420, 150, 476, 112);
      ctx.stroke();

      ctx.strokeStyle = config.secondary;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(32, 165);
      ctx.bezierCurveTo(140, 215, 240, 115, 345, 175);
      ctx.bezierCurveTo(410, 200, 445, 135, 476, 118);
      ctx.stroke();

      const nodes: ReadonlyArray<readonly [number, number, string]> = [
        [72, 186, config.accent],
        [176, 172, config.secondary],
        [278, 152, config.accent],
        [374, 138, '#10b981'],
        [462, 114, '#10b981'],
      ];
      for (const [nx, ny, col] of nodes) {
        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.arc(nx, ny, 9, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2;
        ctx.stroke();
      }
    }

    // Bottom status bar
    ctx.fillStyle = 'rgba(15, 23, 42, 0.92)';
    ctx.fillRect(0, 274, 512, 46);
    ctx.fillStyle = '#10b981';
    ctx.fillRect(18, 290, 10, 10);
    ctx.fillStyle = '#f8fafc';
    ctx.font = '700 15px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillText(config.metricLine, 38, 301);

    // Border glow frame
    ctx.strokeStyle = config.accent;
    ctx.lineWidth = 4;
    ctx.strokeRect(2, 2, 508, 316);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

function createKeyboardDeckTexture(accentHex: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, 256, 128);
    ctx.strokeStyle = accentHex;
    ctx.lineWidth = 3;
    ctx.strokeRect(3, 3, 250, 122);

    for (let row = 0; row < 4; row++) {
      for (let col = 0; col < 12; col++) {
        const kx = 14 + col * 19;
        const ky = 18 + row * 22;
        const active = (row + col) % 5 === 0;
        ctx.fillStyle = active ? accentHex : '#334155';
        ctx.fillRect(kx, ky, 14, 14);
      }
    }
    ctx.fillStyle = accentHex;
    ctx.fillRect(72, 104, 112, 10);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createNameplateTexture(
  name: string,
  subtitle: string,
  accentHex: string,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 120;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, 512, 120);
    ctx.fillStyle = accentHex;
    ctx.fillRect(0, 0, 18, 120);
    ctx.strokeStyle = accentHex;
    ctx.lineWidth = 4;
    ctx.strokeRect(2, 2, 508, 116);

    ctx.fillStyle = '#f8fafc';
    ctx.font = '800 32px system-ui, -apple-system, Segoe UI, sans-serif';
    ctx.fillText(name, 34, 54);

    ctx.fillStyle = accentHex;
    ctx.font = '700 21px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillText(subtitle, 34, 92);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

function createPartitionShieldTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, 512, 256);

    const grad = ctx.createLinearGradient(0, 0, 0, 256);
    grad.addColorStop(0, 'rgba(245, 158, 11, 0.34)');
    grad.addColorStop(0.5, 'rgba(217, 119, 6, 0.16)');
    grad.addColorStop(1, 'rgba(245, 158, 11, 0.36)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 512, 256);

    // Technical diagonal lattice lines
    ctx.strokeStyle = 'rgba(251, 191, 36, 0.58)';
    ctx.lineWidth = 2;
    for (let x = -256; x < 768; x += 28) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x + 256, 256);
      ctx.stroke();
    }

    // Horizontal scanlines
    ctx.fillStyle = 'rgba(254, 243, 199, 0.25)';
    for (let y = 16; y < 256; y += 24) {
      ctx.fillRect(0, y, 512, 2);
    }

    // Center telemetry banner
    ctx.fillStyle = 'rgba(120, 53, 15, 0.84)';
    ctx.fillRect(66, 102, 380, 52);
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 3;
    ctx.strokeRect(66, 102, 380, 52);
    ctx.fillStyle = '#fef3c7';
    ctx.font = '800 20px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.textAlign = 'center';
    ctx.fillText('OFFLINE PARTITION // 0ms LOCAL', 256, 135);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function buildSculptedCollaboratorStation(params: {
  readonly registry: DisposableRegistry;
  readonly isSoftware: boolean;
  readonly titaniumMat: THREE.MeshStandardMaterial;
  readonly goldMat: THREE.MeshStandardMaterial;
  readonly obsidianMat: THREE.MeshStandardMaterial;
  readonly name: string;
  readonly subtitle: string;
  readonly replicaId: 'SGN' | 'SFO';
  readonly sideSign: 1 | -1;
  readonly position: readonly [number, number, number];
  readonly baseYaw: number;
  readonly accentHex: string;
  readonly secondaryAccentHex: string;
  readonly skinHex: string;
  readonly hairHex: string;
  readonly blazerHex: string;
  readonly shirtHex: string;
  readonly pantsHex: string;
  readonly lipHex: string;
  readonly irisHex: string;
  readonly hairStyle: 'minh-swept' | 'elena-bun';
}): EngineerRig {
  const reg = params.registry;
  const cast = !params.isSoftware;
  const stationGroup = new THREE.Group();
  stationGroup.position.set(params.position[0], params.position[1], params.position[2]);
  stationGroup.rotation.y = params.baseYaw;
  stationGroup.userData = { tvtHeroSubject: true, replicaId: params.replicaId };

  // Materials
  const skinMat = reg.track(
    new THREE.MeshStandardMaterial({
      color: params.skinHex,
      roughness: 0.54,
      metalness: 0.02,
    }),
  );
  const hairMat = reg.track(
    new THREE.MeshStandardMaterial({
      color: params.hairHex,
      roughness: 0.58,
      metalness: 0.06,
    }),
  );
  const blazerMat = reg.track(
    new THREE.MeshStandardMaterial({
      color: params.blazerHex,
      roughness: 0.48,
      metalness: 0.08,
    }),
  );
  const shirtMat = reg.track(
    new THREE.MeshStandardMaterial({
      color: params.shirtHex,
      roughness: 0.62,
      metalness: 0.02,
    }),
  );
  const pantsMat = reg.track(
    new THREE.MeshStandardMaterial({
      color: params.pantsHex,
      roughness: 0.64,
      metalness: 0.05,
    }),
  );
  const scleraMat = reg.track(
    new THREE.MeshStandardMaterial({
      color: '#ffffff',
      emissive: '#f8fafc',
      emissiveIntensity: 0.16,
      roughness: 0.18,
      metalness: 0.02,
    }),
  );
  const irisMat = reg.track(
    new THREE.MeshStandardMaterial({
      color: params.irisHex,
      roughness: 0.16,
      metalness: 0.12,
    }),
  );
  const catchlightMat = reg.track(new THREE.MeshBasicMaterial({ color: '#ffffff' }));
  const mouthMat = reg.track(
    new THREE.MeshStandardMaterial({
      color: params.lipHex,
      roughness: 0.42,
      metalness: 0.04,
    }),
  );
  const glassDeckMat = reg.track(
    new THREE.MeshStandardMaterial({
      color: '#dbeafe',
      emissive: params.accentHex,
      emissiveIntensity: 0.08,
      roughness: 0.12,
      metalness: 0.2,
      transparent: true,
      opacity: 0.48,
    }),
  );
  const deskRimMat = reg.track(
    new THREE.MeshStandardMaterial({
      color: params.accentHex,
      emissive: params.accentHex,
      emissiveIntensity: 0.72,
      roughness: 0.24,
      metalness: 0.65,
    }),
  );
  const haloRingMat = reg.track(
    new THREE.MeshStandardMaterial({
      color: params.accentHex,
      emissive: params.accentHex,
      emissiveIntensity: 0.68,
      roughness: 0.22,
      metalness: 0.72,
    }),
  );

  // 1. Floating Glass Workstation Platform + Levitation Halo
  const basePlate = new THREE.Mesh(
    reg.track(new THREE.CylinderGeometry(1.54, 1.44, 0.11, 24)),
    params.obsidianMat,
  );
  basePlate.position.set(0, 0.0, 0.18);
  basePlate.receiveShadow = true;
  basePlate.userData.replicaId = params.replicaId;
  stationGroup.add(basePlate);

  const glassFloor = new THREE.Mesh(
    reg.track(new THREE.CylinderGeometry(1.42, 1.42, 0.04, 24)),
    glassDeckMat,
  );
  glassFloor.position.set(0, 0.07, 0.18);
  glassFloor.userData.tvtIgnoreSightline = true;
  stationGroup.add(glassFloor);

  const baseHalo = new THREE.Mesh(
    reg.track(new THREE.TorusGeometry(1.56, 0.045, 12, 48)),
    haloRingMat,
  );
  baseHalo.rotation.x = Math.PI / 2;
  baseHalo.position.set(0, 0.02, 0.18);
  stationGroup.add(baseHalo);

  // 2. Cantilevered Architectural Studio Chair
  const chairPedestal = new THREE.Mesh(
    reg.track(new THREE.CylinderGeometry(0.11, 0.16, 0.64, 16)),
    params.titaniumMat,
  );
  chairPedestal.position.set(0, 0.36, -0.32);
  stationGroup.add(chairPedestal);

  const chairSeat = new THREE.Mesh(
    reg.track(new THREE.BoxGeometry(0.84, 0.11, 0.72)),
    params.obsidianMat,
  );
  chairSeat.position.set(0, 0.71, -0.26);
  chairSeat.castShadow = cast;
  stationGroup.add(chairSeat);

  const chairBack = new THREE.Mesh(
    reg.track(new THREE.BoxGeometry(0.76, 0.88, 0.1)),
    params.obsidianMat,
  );
  chairBack.position.set(0, 1.24, -0.62);
  chairBack.rotation.x = -0.14;
  chairBack.castShadow = cast;
  stationGroup.add(chairBack);

  const chairTrim = new THREE.Mesh(
    reg.track(new THREE.BoxGeometry(0.78, 0.05, 0.12)),
    deskRimMat,
  );
  chairTrim.position.set(0, 1.66, -0.68);
  stationGroup.add(chairTrim);

  // 3. Sculpted Floating Glass Desk + Glowing Keyboard Console + Dual Displays
  const deskGroup = new THREE.Group();
  stationGroup.add(deskGroup);

  const deskLegGeo = reg.track(new THREE.CylinderGeometry(0.055, 0.07, 1.22, 12));
  for (const lx of [-0.86, 0.86] as const) {
    const leg = new THREE.Mesh(deskLegGeo, params.titaniumMat);
    leg.position.set(lx, 0.63, 0.62);
    leg.rotation.x = 0.08;
    deskGroup.add(leg);
  }

  const deskTop = new THREE.Mesh(
    reg.track(new THREE.BoxGeometry(2.1, 0.07, 0.88)),
    glassDeckMat,
  );
  deskTop.position.set(0, 1.24, 0.64);
  deskTop.userData.tvtIgnoreSightline = true;
  deskGroup.add(deskTop);

  const deskFrontEdge = new THREE.Mesh(
    reg.track(new THREE.BoxGeometry(2.14, 0.055, 0.06)),
    deskRimMat,
  );
  deskFrontEdge.position.set(0, 1.24, 1.07);
  deskGroup.add(deskFrontEdge);

  const deskBackEdge = new THREE.Mesh(
    reg.track(new THREE.BoxGeometry(2.14, 0.055, 0.06)),
    params.titaniumMat,
  );
  deskBackEdge.position.set(0, 1.24, 0.21);
  deskGroup.add(deskBackEdge);

  const kbTex = reg.track(createKeyboardDeckTexture(params.accentHex));
  const kbMat = reg.track(
    new THREE.MeshStandardMaterial({
      map: kbTex,
      emissive: params.accentHex,
      emissiveMap: kbTex,
      emissiveIntensity: 0.45,
      roughness: 0.28,
      metalness: 0.25,
    }),
  );
  const keyboardPad = new THREE.Mesh(reg.track(new THREE.BoxGeometry(0.86, 0.025, 0.34)), kbMat);
  keyboardPad.position.set(0, 1.29, 0.44);
  deskGroup.add(keyboardPad);

  // Dual Glowing Displays (Positioned cleanly below chin line so face is 100% open!)
  const screenTexLeft = reg.track(
    createMonitorScreenTexture({
      accent: params.accentHex,
      secondary: params.secondaryAccentHex,
      nodeTag: params.replicaId === 'SGN' ? 'SG-NODE' : 'EU-NODE',
      headerLine: params.replicaId === 'SGN' ? 'RGA/YATA' : 'LWW-CAD',
      metricLine: '0ms LOCAL-FIRST // DELTA TX',
      variant: 'code',
    }),
  );
  const screenTexRight = reg.track(
    createMonitorScreenTexture({
      accent: params.accentHex,
      secondary: '#10b981',
      nodeTag: 'HLC-DAG',
      headerLine: 'VECTOR CLOCK',
      metricLine: 'SEC CONVERGENCE VERIFIED',
      variant: 'dag',
    }),
  );

  const screenMats: THREE.MeshStandardMaterial[] = [];
  const monitorConfigs: ReadonlyArray<{
    readonly x: number;
    readonly yaw: number;
    readonly tex: THREE.CanvasTexture;
  }> = [
    { x: -0.62, yaw: 0.34, tex: screenTexLeft },
    { x: 0.62, yaw: -0.34, tex: screenTexRight },
  ];

  const monitorFrameGeo = reg.track(new THREE.BoxGeometry(0.86, 0.52, 0.045));
  const monitorScreenGeo = reg.track(new THREE.PlaneGeometry(0.79, 0.45));
  const standGeo = reg.track(new THREE.CylinderGeometry(0.032, 0.042, 0.2, 10));

  for (const mc of monitorConfigs) {
    const monGroup = new THREE.Group();
    monGroup.position.set(mc.x, 1.54, 0.84);
    monGroup.rotation.y = mc.yaw;
    monGroup.rotation.x = -0.14;

    const stand = new THREE.Mesh(standGeo, params.titaniumMat);
    stand.position.set(0, -0.29, -0.02);
    monGroup.add(stand);

    const frame = new THREE.Mesh(monitorFrameGeo, params.obsidianMat);
    frame.castShadow = cast;
    monGroup.add(frame);

    const screenMat = reg.track(
      new THREE.MeshStandardMaterial({
        map: mc.tex,
        emissive: '#ffffff',
        emissiveMap: mc.tex,
        emissiveIntensity: 0.62,
        roughness: 0.2,
        metalness: 0.1,
      }),
    );
    screenMats.push(screenMat);

    // Front screen (visible from camera 3/4 view AND facing collaborator!)
    const screenFront = new THREE.Mesh(monitorScreenGeo, screenMat);
    screenFront.position.z = -0.026;
    screenFront.rotation.y = Math.PI;
    monGroup.add(screenFront);

    // Outer holographic translucent echo on the back face so viewers see live telemetry cleanly!
    const screenBack = new THREE.Mesh(monitorScreenGeo, screenMat);
    screenBack.position.z = 0.026;
    monGroup.add(screenBack);

    deskGroup.add(monGroup);
  }

  // Front Workstation Architectural Nameplate Plaque
  const plaqueTex = reg.track(createNameplateTexture(params.name, params.subtitle, params.accentHex));
  const plaqueMat = reg.track(
    new THREE.MeshStandardMaterial({
      map: plaqueTex,
      emissive: '#ffffff',
      emissiveMap: plaqueTex,
      emissiveIntensity: 0.24,
      roughness: 0.3,
      metalness: 0.14,
    }),
  );
  const plaque = new THREE.Mesh(reg.track(new THREE.BoxGeometry(1.88, 0.44, 0.05)), plaqueMat);
  plaque.position.set(0, 0.64, 1.12);
  plaque.rotation.x = -0.26;
  plaque.userData.replicaId = params.replicaId;
  deskGroup.add(plaque);

  // 4. Sculpted Expressive 3D Human Collaborator
  const humanGroup = new THREE.Group();
  humanGroup.position.set(0, 0.0, -0.22);
  stationGroup.add(humanGroup);

  // Seated hips & tailored trousers
  const pelvis = new THREE.Mesh(reg.track(new THREE.BoxGeometry(0.68, 0.26, 0.46)), pantsMat);
  pelvis.position.set(0, 0.86, 0.02);
  pelvis.castShadow = cast;
  humanGroup.add(pelvis);

  const thighGeo = reg.track(new THREE.CapsuleGeometry(0.135, 0.44, 8, 12));
  const shinGeo = reg.track(new THREE.CapsuleGeometry(0.11, 0.46, 8, 12));
  const shoeGeo = reg.track(new THREE.BoxGeometry(0.2, 0.11, 0.34));
  for (const sx of [-0.18, 0.18] as const) {
    const thigh = new THREE.Mesh(thighGeo, pantsMat);
    thigh.rotation.x = Math.PI / 2 - 0.12;
    thigh.position.set(sx, 0.82, 0.34);
    humanGroup.add(thigh);

    const shin = new THREE.Mesh(shinGeo, pantsMat);
    shin.position.set(sx, 0.42, 0.56);
    humanGroup.add(shin);

    const shoe = new THREE.Mesh(shoeGeo, params.obsidianMat);
    shoe.position.set(sx, 0.13, 0.64);
    humanGroup.add(shoe);
  }

  // Animated Upper Body / Torso Pivot (for natural breathing & forward focus lean)
  const torsoGroup = new THREE.Group();
  torsoGroup.position.set(0, 0.96, 0.0);
  humanGroup.add(torsoGroup);

  // Tailored Blazer Torso (sculpted rounded trapezoid silhouette)
  const chest = new THREE.Mesh(
    reg.track(new THREE.CylinderGeometry(0.41, 0.34, 0.94, 18)),
    blazerMat,
  );
  chest.scale.set(1.16, 1.0, 0.68);
  chest.position.set(0, 0.48, 0.0);
  chest.castShadow = cast;
  chest.userData.replicaId = params.replicaId;
  torsoGroup.add(chest);

  // Inner Crisp Collar / Tee Panel on Front Chest
  const innerShirt = new THREE.Mesh(
    reg.track(new THREE.CylinderGeometry(0.19, 0.13, 0.84, 14)),
    shirtMat,
  );
  innerShirt.scale.set(1.0, 1.0, 0.52);
  innerShirt.position.set(0, 0.5, 0.18);
  torsoGroup.add(innerShirt);

  // Sculpted Lapels & Studio Collar Accent
  const lapelGeo = reg.track(new THREE.BoxGeometry(0.13, 0.66, 0.07));
  for (const side of [-1, 1] as const) {
    const lapel = new THREE.Mesh(lapelGeo, blazerMat);
    lapel.position.set(side * 0.19, 0.56, 0.25);
    lapel.rotation.z = side * -0.18;
    lapel.rotation.y = side * 0.22;
    torsoGroup.add(lapel);
  }

  // Accent Pin / Trim on Jacket
  const collarTrim = new THREE.Mesh(
    reg.track(new THREE.TorusGeometry(0.24, 0.048, 10, 20, Math.PI * 1.15)),
    params.hairStyle === 'minh-swept' ? blazerMat : params.goldMat,
  );
  collarTrim.rotation.x = Math.PI / 2 + 0.22;
  collarTrim.rotation.z = Math.PI * 0.92;
  collarTrim.position.set(0, 0.94, -0.02);
  torsoGroup.add(collarTrim);

  const badgePin = new THREE.Mesh(
    reg.track(new THREE.BoxGeometry(0.11, 0.045, 0.03)),
    deskRimMat,
  );
  badgePin.position.set(0.24, 0.68, 0.29);
  torsoGroup.add(badgePin);

  // Neck
  const neck = new THREE.Mesh(reg.track(new THREE.CylinderGeometry(0.12, 0.145, 0.24, 16)), skinMat);
  neck.position.set(0, 1.06, 0.02);
  torsoGroup.add(neck);

  // 5. EXPRESSIVE SCULPTED 3D HEAD (Open bright smiling face, hair tilted strictly back!)
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 1.48, 0.04);
  torsoGroup.add(headGroup);

  const cranium = new THREE.Mesh(reg.track(new THREE.SphereGeometry(0.38, 24, 20)), skinMat);
  cranium.scale.set(0.94, 1.06, 0.96);
  cranium.castShadow = cast;
  cranium.userData.replicaId = params.replicaId;
  headGroup.add(cranium);

  // Ears
  const earGeo = reg.track(new THREE.SphereGeometry(0.072, 12, 10));
  for (const side of [-1, 1] as const) {
    const ear = new THREE.Mesh(earGeo, skinMat);
    ear.scale.set(0.55, 1.15, 0.85);
    ear.position.set(side * 0.355, -0.01, -0.02);
    headGroup.add(ear);
  }

  // Sleek Studio Wireless Comms Earpiece (high-craft engineer touch)
  const earpiece = new THREE.Mesh(
    reg.track(new THREE.CylinderGeometry(0.03, 0.03, 0.08, 10)),
    deskRimMat,
  );
  earpiece.rotation.z = Math.PI / 2;
  earpiece.position.set(-params.sideSign * 0.375, -0.02, 0.02);
  headGroup.add(earpiece);

  // CRITICAL HAIR RULE: thetaLength = Math.PI * 0.48 <= 0.5*PI, tilted back -0.58 at z = -0.095!
  // Mathematically leaves forehead, eyebrows, eyes, nose, and smiling mouth 100% OPEN & BRIGHT!
  const hairCapGeo = reg.track(
    new THREE.SphereGeometry(0.41, 22, 16, 0, Math.PI * 2, 0, Math.PI * 0.48),
  );
  const hairCap = new THREE.Mesh(hairCapGeo, hairMat);
  hairCap.position.set(0, 0.05, -0.095);
  hairCap.rotation.x = -0.58;
  hairCap.castShadow = cast;
  headGroup.add(hairCap);

  // Back-of-head hair shell (strictly behind z = -0.08)
  const hairBack = new THREE.Mesh(
    reg.track(new THREE.SphereGeometry(0.36, 18, 14, 0, Math.PI * 2, 0, Math.PI * 0.55)),
    hairMat,
  );
  hairBack.position.set(0, -0.02, -0.11);
  hairBack.rotation.x = -Math.PI * 0.58;
  headGroup.add(hairBack);

  if (params.hairStyle === 'minh-swept') {
    // Stylish swept-back architectural crest on crown (strictly behind hairline)
    const topWave = new THREE.Mesh(reg.track(new THREE.SphereGeometry(0.24, 16, 12)), hairMat);
    topWave.scale.set(1.18, 0.46, 1.08);
    topWave.position.set(0.03, 0.34, -0.07);
    topWave.rotation.x = -0.34;
    topWave.rotation.z = -0.12;
    headGroup.add(topWave);
  } else {
    // Elena: sculpted swept-back studio bun + champagne-gold hair pin ring + tucked side waves
    const bun = new THREE.Mesh(reg.track(new THREE.SphereGeometry(0.19, 16, 14)), hairMat);
    bun.position.set(0, 0.07, -0.42);
    headGroup.add(bun);

    const hairPinRing = new THREE.Mesh(
      reg.track(new THREE.TorusGeometry(0.17, 0.022, 8, 22)),
      params.goldMat,
    );
    hairPinRing.position.set(0, 0.07, -0.35);
    headGroup.add(hairPinRing);

    const sideWaveGeo = reg.track(new THREE.SphereGeometry(0.13, 12, 10));
    for (const side of [-1, 1] as const) {
      const sw = new THREE.Mesh(sideWaveGeo, hairMat);
      sw.scale.set(0.68, 1.38, 1.12);
      sw.position.set(side * 0.31, 0.03, -0.16);
      headGroup.add(sw);
    }
  }

  // 3D EXPRESSIVE EYES (White sclera + rich dark iris + bright white catchlight!)
  const scleraGeo = reg.track(new THREE.SphereGeometry(0.062, 14, 12));
  const irisGeo = reg.track(new THREE.SphereGeometry(0.039, 12, 10));
  const catchGeo = reg.track(new THREE.SphereGeometry(0.015, 8, 8));

  const buildEye = (xOffset: number): THREE.Group => {
    const eyeGroup = new THREE.Group();
    eyeGroup.position.set(xOffset, 0.025, 0.332);

    const sclera = new THREE.Mesh(scleraGeo, scleraMat);
    sclera.scale.set(1.08, 0.94, 0.62);
    eyeGroup.add(sclera);

    const iris = new THREE.Mesh(irisGeo, irisMat);
    iris.scale.set(1.0, 1.0, 0.56);
    iris.position.set(0, 0, 0.026);
    eyeGroup.add(iris);

    const catchlight = new THREE.Mesh(catchGeo, catchlightMat);
    catchlight.position.set(0.015, 0.016, 0.044);
    eyeGroup.add(catchlight);

    return eyeGroup;
  };

  const leftEyeGroup = buildEye(0.125);
  const rightEyeGroup = buildEye(-0.125);
  headGroup.add(leftEyeGroup, rightEyeGroup);

  // Arched Expressive Eyebrows
  const browGeo = reg.track(new THREE.TorusGeometry(0.072, 0.015, 8, 14, Math.PI * 0.72));
  for (const side of [-1, 1] as const) {
    const brow = new THREE.Mesh(browGeo, hairMat);
    brow.position.set(side * 0.125, 0.068, 0.342);
    brow.rotation.z = Math.PI * 0.14 + side * -0.08;
    brow.rotation.y = side * 0.22;
    headGroup.add(brow);
  }

  // Sculpted Nose
  const nose = new THREE.Mesh(reg.track(new THREE.SphereGeometry(0.04, 10, 10)), skinMat);
  nose.scale.set(0.84, 1.12, 0.96);
  nose.position.set(0, -0.048, 0.372);
  headGroup.add(nose);

  // Warm Open Smiling Mouth (upward U-arc)
  const smile = new THREE.Mesh(
    reg.track(new THREE.TorusGeometry(0.088, 0.016, 8, 16, Math.PI * 0.72)),
    mouthMat,
  );
  smile.position.set(0, -0.098, 0.345);
  smile.rotation.z = Math.PI + Math.PI * 0.14;
  headGroup.add(smile);

  // 6. Articulated Arms & Typing Hands
  const upperArmGeo = reg.track(new THREE.CapsuleGeometry(0.1, 0.38, 8, 12));
  const forearmGeo = reg.track(new THREE.CapsuleGeometry(0.082, 0.36, 8, 12));
  const handGeo = reg.track(new THREE.BoxGeometry(0.12, 0.055, 0.16));

  const buildArm = (side: -1 | 1): { shoulder: THREE.Group; elbow: THREE.Group } => {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * 0.46, 0.78, 0.02);

    const upperArm = new THREE.Mesh(upperArmGeo, blazerMat);
    upperArm.position.set(0, -0.22, 0.08);
    upperArm.rotation.x = -0.42;
    upperArm.rotation.z = side * -0.12;
    upperArm.castShadow = cast;
    shoulder.add(upperArm);

    const elbow = new THREE.Group();
    elbow.position.set(side * -0.06, -0.41, 0.24);
    shoulder.add(elbow);

    const forearm = new THREE.Mesh(forearmGeo, blazerMat);
    forearm.position.set(side * -0.08, 0.01, 0.22);
    forearm.rotation.x = Math.PI / 2 - 0.1;
    forearm.rotation.z = side * 0.28;
    forearm.castShadow = cast;
    elbow.add(forearm);

    const hand = new THREE.Mesh(handGeo, skinMat);
    hand.position.set(side * -0.17, 0.0, 0.42);
    hand.rotation.y = side * -0.2;
    elbow.add(hand);

    torsoGroup.add(shoulder);
    return { shoulder, elbow };
  };

  const leftArm = buildArm(1);
  const rightArm = buildArm(-1);

  return {
    stationGroup,
    torsoGroup,
    headGroup,
    leftEyeGroup,
    rightEyeGroup,
    leftShoulder: leftArm.shoulder,
    rightShoulder: rightArm.shoulder,
    leftElbow: leftArm.elbow,
    rightElbow: rightArm.elbow,
    haloRingMat,
    deskRimMat,
    screenMats,
    baseStationY: params.position[1],
    sideSign: params.sideSign,
    baseYaw: params.baseYaw,
    accentColor: new THREE.Color(params.accentHex),
  };
}

export function createLivingCollabActors(options: {
  readonly registry: DisposableRegistry;
  readonly isSoftware: boolean;
  readonly titaniumMat: THREE.MeshStandardMaterial;
  readonly bronzeMat: THREE.MeshStandardMaterial;
  readonly goldMat: THREE.MeshStandardMaterial;
  readonly obsidianMat: THREE.MeshStandardMaterial;
}): LivingCollabActorsRig {
  const reg = options.registry;
  const root = new THREE.Group();
  root.userData.tvtHeroSubject = true;

  // -------------------------------------------------------------------------
  // 1. Two Sculpted Distributed Collaborator Avatars on Floating Glass Desks
  // -------------------------------------------------------------------------
  const minh = buildSculptedCollaboratorStation({
    registry: reg,
    isSoftware: options.isSoftware,
    titaniumMat: options.titaniumMat,
    goldMat: options.goldMat,
    obsidianMat: options.obsidianMat,
    name: 'ARCHITECT MINH · SG',
    subtitle: 'SGN EDGE // CYAN DELTA STREAM',
    replicaId: 'SGN',
    sideSign: -1,
    position: [-8.15, 0.45, 1.95],
    baseYaw: 0.52,
    accentHex: '#06b6d4',
    secondaryAccentHex: '#38bdf8',
    skinHex: '#eab996',
    hairHex: '#231b18',
    blazerHex: '#1d4ed8',
    shirtHex: '#f8fafc',
    pantsHex: '#1e293b',
    lipHex: '#b95b51',
    irisHex: '#152038',
    hairStyle: 'minh-swept',
  });

  const elena = buildSculptedCollaboratorStation({
    registry: reg,
    isSoftware: options.isSoftware,
    titaniumMat: options.titaniumMat,
    goldMat: options.goldMat,
    obsidianMat: options.obsidianMat,
    name: 'LEAD ELENA · EU',
    subtitle: 'EU STUDIO // GOLD DELTA STREAM',
    replicaId: 'SFO',
    sideSign: 1,
    position: [8.45, 0.45, 1.95],
    baseYaw: -0.52,
    accentHex: '#f59e0b',
    secondaryAccentHex: '#fb923c',
    skinHex: '#f3cab0',
    hairHex: '#6c3822',
    blazerHex: '#dc5341',
    shirtHex: '#fff7ed',
    pantsHex: '#292524',
    lipHex: '#c8555b',
    irisHex: '#17404c',
    hairStyle: 'elena-bun',
  });

  root.add(minh.stationGroup, elena.stationGroup);

  // -------------------------------------------------------------------------
  // 2. Central Vector-Clock Convergence Halo & SEC Convergence Ring
  // -------------------------------------------------------------------------
  const nexusCenter = new THREE.Vector3(0.15, 3.35, 0.15);
  const nexusGroup = new THREE.Group();
  nexusGroup.position.copy(nexusCenter);
  nexusGroup.userData.tvtIgnoreSightline = true;
  root.add(nexusGroup);

  const secRingMat = reg.track(
    new THREE.MeshStandardMaterial({
      color: '#10b981',
      emissive: '#10b981',
      emissiveIntensity: 0.72,
      roughness: 0.18,
      metalness: 0.78,
    }),
  );
  const secOuterRing = new THREE.Mesh(
    reg.track(new THREE.TorusGeometry(1.14, 0.072, 16, 64)),
    secRingMat,
  );
  secOuterRing.rotation.x = 0.34;
  nexusGroup.add(secOuterRing);

  const vcTickRing = new THREE.Mesh(
    reg.track(new THREE.TorusGeometry(0.84, 0.036, 12, 48)),
    options.goldMat,
  );
  vcTickRing.rotation.x = 0.34;
  nexusGroup.add(vcTickRing);

  // 8 Vector-Clock Pips batched into 1 InstancedMesh
  const tickPipGeo = reg.track(new THREE.BoxGeometry(0.06, 0.16, 0.06));
  const tickPips = new THREE.InstancedMesh(tickPipGeo, secRingMat, 8);
  const pipDummy = new THREE.Object3D();
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    pipDummy.position.set(Math.cos(a) * 0.84, Math.sin(a) * 0.84, 0);
    pipDummy.rotation.set(0, 0, a - Math.PI / 2);
    pipDummy.updateMatrix();
    tickPips.setMatrixAt(i, pipDummy.matrix);
  }
  tickPips.instanceMatrix.needsUpdate = true;
  vcTickRing.add(tickPips);

  const coreMat = reg.track(
    new THREE.MeshStandardMaterial({
      color: '#34d399',
      emissive: '#10b981',
      emissiveIntensity: 0.85,
      roughness: 0.12,
      metalness: 0.6,
    }),
  );
  const secCore = new THREE.Mesh(reg.track(new THREE.OctahedronGeometry(0.36, 0)), coreMat);
  nexusGroup.add(secCore);

  // Expanding Auto-Heal Sync Burst Shockwave Ring
  const burstRingMat = reg.track(
    new THREE.MeshBasicMaterial({
      color: '#059669',
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
    }),
  );
  const burstRing = new THREE.Mesh(
    reg.track(new THREE.TorusGeometry(1.0, 0.082, 10, 48)),
    burstRingMat,
  );
  burstRing.rotation.x = 0.34;
  nexusGroup.add(burstRing);

  // -------------------------------------------------------------------------
  // 3. Live Glowing CRDT Delta-Merge Arcs (3 Cyan + 3 Gold) & 48 Batched Packets
  // -------------------------------------------------------------------------
  const minhOrigin = new THREE.Vector3(-7.35, 2.38, 1.95);
  const elenaOrigin = new THREE.Vector3(7.65, 2.38, 1.95);

  const minhArcCurves: THREE.QuadraticBezierCurve3[] = [
    new THREE.QuadraticBezierCurve3(
      minhOrigin.clone(),
      new THREE.Vector3(-3.6, 4.45, 0.85),
      nexusCenter.clone(),
    ),
    new THREE.QuadraticBezierCurve3(
      minhOrigin.clone().add(new THREE.Vector3(0.15, -0.18, -0.35)),
      new THREE.Vector3(-3.8, 3.65, -0.65),
      nexusCenter.clone().add(new THREE.Vector3(-0.2, -0.12, -0.15)),
    ),
    new THREE.QuadraticBezierCurve3(
      minhOrigin.clone().add(new THREE.Vector3(0.15, -0.22, 0.25)),
      new THREE.Vector3(-3.5, 3.15, 1.55),
      nexusCenter.clone().add(new THREE.Vector3(-0.18, -0.18, 0.18)),
    ),
  ];

  const elenaArcCurves: THREE.QuadraticBezierCurve3[] = [
    new THREE.QuadraticBezierCurve3(
      elenaOrigin.clone(),
      new THREE.Vector3(3.9, 4.45, 0.85),
      nexusCenter.clone(),
    ),
    new THREE.QuadraticBezierCurve3(
      elenaOrigin.clone().add(new THREE.Vector3(-0.15, -0.18, -0.35)),
      new THREE.Vector3(4.1, 3.65, -0.65),
      nexusCenter.clone().add(new THREE.Vector3(0.2, -0.12, -0.15)),
    ),
    new THREE.QuadraticBezierCurve3(
      elenaOrigin.clone().add(new THREE.Vector3(-0.15, -0.22, 0.25)),
      new THREE.Vector3(3.8, 3.15, 1.55),
      nexusCenter.clone().add(new THREE.Vector3(0.18, -0.18, 0.18)),
    ),
  ];

  const cyanArcMat = reg.track(
    new THREE.MeshBasicMaterial({
      color: '#0284c7',
      transparent: true,
      opacity: 0.68,
      depthWrite: false,
    }),
  );
  const goldArcMat = reg.track(
    new THREE.MeshBasicMaterial({
      color: '#ea580c',
      transparent: true,
      opacity: 0.68,
      depthWrite: false,
    }),
  );

  const deltaArcsGroup = new THREE.Group();
  deltaArcsGroup.userData.tvtIgnoreSightline = true;
  root.add(deltaArcsGroup);

  minhArcCurves.forEach((curve, idx) => {
    const r = idx === 0 ? 0.056 : 0.034;
    const mesh = new THREE.Mesh(reg.track(new THREE.TubeGeometry(curve, 36, r, 10, false)), cyanArcMat);
    mesh.userData.tvtIgnoreSightline = true;
    deltaArcsGroup.add(mesh);
  });

  elenaArcCurves.forEach((curve, idx) => {
    const r = idx === 0 ? 0.056 : 0.034;
    const mesh = new THREE.Mesh(reg.track(new THREE.TubeGeometry(curve, 36, r, 10, false)), goldArcMat);
    mesh.userData.tvtIgnoreSightline = true;
    deltaArcsGroup.add(mesh);
  });

  // 48 Batched Glowing Delta Packets (24 Cyan Minh + 24 Gold Elena -> 1 InstancedMesh!)
  // MeshBasicMaterial preserves 100% pure saturated per-instanceColor without white emissive washout!
  const PACKET_COUNT = 48;
  const packetGeo = reg.track(new THREE.OctahedronGeometry(0.185, 0));
  packetGeo.scale(1.42, 0.82, 0.82);
  const packetMat = reg.track(
    new THREE.MeshBasicMaterial({
      color: '#ffffff',
    }),
  );
  const packetInstanced = new THREE.InstancedMesh(packetGeo, packetMat, PACKET_COUNT);
  packetInstanced.userData.tvtIgnoreSightline = true;
  root.add(packetInstanced);

  // -------------------------------------------------------------------------
  // 4. Emerald Convergence Crown Linking Both Desks (Bit-Identical / Merge)
  // -------------------------------------------------------------------------
  const crownCurve = new THREE.QuadraticBezierCurve3(
    new THREE.Vector3(-8.0, 2.95, 1.85),
    new THREE.Vector3(0.15, 5.25, 0.15),
    new THREE.Vector3(8.3, 2.95, 1.85),
  );
  const crownMat = reg.track(
    new THREE.MeshBasicMaterial({
      color: '#059669',
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
    }),
  );
  const crownMesh = new THREE.Mesh(
    reg.track(new THREE.TubeGeometry(crownCurve, 52, 0.088, 12, false)),
    crownMat,
  );
  crownMesh.userData.tvtIgnoreSightline = true;
  root.add(crownMesh);

  // -------------------------------------------------------------------------
  // 5. Sleek Amber Offline Partition Shield (Vertical Divider Between Desks)
  // -------------------------------------------------------------------------
  const shieldGroup = new THREE.Group();
  shieldGroup.position.set(0.15, 2.05, 0.55);
  shieldGroup.userData.tvtIgnoreSightline = true;
  root.add(shieldGroup);

  const shieldTex = reg.track(createPartitionShieldTexture());
  const shieldPlaneMat = reg.track(
    new THREE.MeshBasicMaterial({
      map: shieldTex,
      transparent: true,
      opacity: 0.0,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );
  const shieldPlane = new THREE.Mesh(
    reg.track(new THREE.PlaneGeometry(5.6, 3.2)),
    shieldPlaneMat,
  );
  shieldPlane.rotation.y = Math.PI / 2;
  shieldPlane.userData.tvtIgnoreSightline = true;
  shieldGroup.add(shieldPlane);

  const shieldBeamMat = reg.track(
    new THREE.MeshStandardMaterial({
      color: '#f59e0b',
      emissive: '#d97706',
      emissiveIntensity: 0.85,
      roughness: 0.25,
      metalness: 0.72,
    }),
  );
  const shieldTopBeam = new THREE.Mesh(
    reg.track(new THREE.BoxGeometry(0.11, 0.09, 5.72)),
    shieldBeamMat,
  );
  shieldTopBeam.position.y = 1.62;
  const shieldBotBeam = new THREE.Mesh(
    reg.track(new THREE.BoxGeometry(0.11, 0.09, 5.72)),
    shieldBeamMat,
  );
  shieldBotBeam.position.y = -1.62;
  const shieldFrontPost = new THREE.Mesh(
    reg.track(new THREE.CylinderGeometry(0.055, 0.065, 3.3, 12)),
    options.bronzeMat,
  );
  shieldFrontPost.position.z = 2.86;
  const shieldBackPost = new THREE.Mesh(
    reg.track(new THREE.CylinderGeometry(0.055, 0.065, 3.3, 12)),
    options.bronzeMat,
  );
  shieldBackPost.position.z = -2.86;
  shieldGroup.add(shieldTopBeam, shieldBotBeam, shieldFrontPost, shieldBackPost);
  shieldGroup.visible = false;

  // -------------------------------------------------------------------------
  // Pre-Allocated Scratch State (ZERO per-frame allocations!)
  // -------------------------------------------------------------------------
  const scratchDummy = new THREE.Object3D();
  const scratchStreamPos = new THREE.Vector3();
  const scratchStreamNext = new THREE.Vector3();
  const scratchOrbitPos = new THREE.Vector3();
  const scratchFinalPos = new THREE.Vector3();
  const scratchCol = new THREE.Color();
  const colCyan = new THREE.Color('#0284c7');
  const colGold = new THREE.Color('#ea580c');
  const colEmerald = new THREE.Color('#059669');
  const colAmber = new THREE.Color('#d97706');
  const minhQueueCenter = new THREE.Vector3(-8.0, 2.72, 1.95);
  const elenaQueueCenter = new THREE.Vector3(8.3, 2.72, 1.95);

  let smoothLocalQueue = 0;
  let smoothShield = 0;
  let smoothCrown = 0;
  let smoothRingGlow = 0.58;
  let smoothCelebrate = 0;
  let smoothLookCenter = 0.28;
  let packetPhase = 0;

  const animateEngineer = (
    eng: EngineerRig,
    elapsedSec: number,
    tempo: number,
    lookCenter: number,
    celebrate: number,
    isDark: boolean,
    phaseOffset: number,
  ) => {
    // Gentle levitation float of glass workstation
    eng.stationGroup.position.y =
      eng.baseStationY + Math.sin(elapsedSec * 1.35 + phaseOffset) * 0.055;

    // Natural breathing on torso
    const breath = Math.sin(elapsedSec * 2.1 + phaseOffset);
    eng.torsoGroup.position.y = 0.96 + breath * 0.015;
    eng.torsoGroup.rotation.x = 0.08 * (1 - celebrate * 0.7) + breath * 0.015;

    // Expressive head glance between dual displays and central Chronology Loom
    const scanYaw = Math.sin(elapsedSec * 0.95 + phaseOffset) * 0.16;
    const centerLookYaw = eng.sideSign * -0.26 * lookCenter;
    const nodPitch = celebrate > 0.15 ? Math.sin(elapsedSec * 3.6 + phaseOffset) * 0.12 * celebrate : 0;
    eng.headGroup.rotation.y = scanYaw * (1 - lookCenter * 0.55) + centerLookYaw;
    eng.headGroup.rotation.x = 0.08 * (1 - lookCenter * 0.7) - 0.04 * celebrate + nodPitch;
    eng.headGroup.rotation.z = Math.sin(elapsedSec * 0.7 + phaseOffset) * 0.04;

    // Natural periodic eye blink (~every 3.7s)
    const blinkCycle = (elapsedSec + phaseOffset * 1.1) % 3.7;
    const blinkScaleY =
      blinkCycle > 3.56 && blinkCycle < 3.67
        ? Math.max(0.12, Math.abs(blinkCycle - 3.615) / 0.055)
        : 1.0;
    eng.leftEyeGroup.scale.y = blinkScaleY;
    eng.rightEyeGroup.scale.y = blinkScaleY;

    // Independent left/right typing rhythm + celebratory sync wave in Bit-Identical
    const typeL = Math.sin(elapsedSec * (5.8 * tempo) + phaseOffset);
    const typeR = Math.sin(elapsedSec * (6.3 * tempo) + phaseOffset + 1.9);

    eng.leftShoulder.rotation.x = -0.06 + typeL * 0.045;
    eng.rightShoulder.rotation.x = -0.06 + typeR * 0.045;
    eng.leftElbow.rotation.x = typeL * 0.11;
    eng.rightElbow.rotation.x = typeR * 0.11;

    // Inner arm gives subtle confident confirmation lift during Bit-Identical
    if (celebrate > 0.02) {
      const innerShoulder = eng.sideSign < 0 ? eng.leftShoulder : eng.rightShoulder;
      const innerElbow = eng.sideSign < 0 ? eng.leftElbow : eng.rightElbow;
      innerShoulder.rotation.x -= celebrate * 0.36;
      innerElbow.rotation.x -= celebrate * (0.42 + Math.sin(elapsedSec * 4.2 + phaseOffset) * 0.09);
    }

    // Dynamic accent glow shifts smoothly to emerald when locked Bit-Identical
    scratchCol.copy(eng.accentColor).lerp(colEmerald, smoothCrown * 0.85);
    eng.haloRingMat.color.copy(scratchCol);
    eng.haloRingMat.emissive.copy(scratchCol);
    eng.haloRingMat.emissiveIntensity = (isDark ? 1.1 : 0.68) + smoothCrown * 0.45;
    eng.deskRimMat.color.copy(scratchCol);
    eng.deskRimMat.emissive.copy(scratchCol);
    eng.deskRimMat.emissiveIntensity = (isDark ? 1.05 : 0.65) + smoothCrown * 0.4;

    const screenIntensity = isDark ? 0.85 : 0.58;
    for (const sm of eng.screenMats) {
      sm.emissiveIntensity = screenIntensity + Math.sin(elapsedSec * 3.0 + phaseOffset) * 0.05;
    }
  };

  const update = (
    dt: number,
    elapsedSec: number,
    targets: CollabChoreographyTargets,
    stateOpts: { readonly isDark: boolean; readonly converged: boolean; readonly healBurst: number },
  ) => {
    const alpha = dt > 0 ? dampFactor(6.2, dt) : 0.45;

    smoothLocalQueue += (targets.localQueueMode - smoothLocalQueue) * alpha;
    smoothShield += (targets.partitionShieldStrength - smoothShield) * alpha;
    smoothCrown += (targets.convergenceCrownStrength - smoothCrown) * alpha;
    smoothRingGlow += (targets.convergenceRingGlow - smoothRingGlow) * alpha;
    smoothCelebrate += (targets.celebrateLevel - smoothCelebrate) * alpha;
    smoothLookCenter += (targets.minhLookAtCenter - smoothLookCenter) * alpha;

    packetPhase = (packetPhase + Math.max(0.008, dt) * targets.deltaFlowRate * 0.52) % 1000;

    // 1. Animate Minh & Elena
    animateEngineer(
      minh,
      elapsedSec,
      targets.minhTypingTempo,
      smoothLookCenter,
      smoothCelebrate,
      stateOpts.isDark,
      0.0,
    );
    animateEngineer(
      elena,
      elapsedSec,
      targets.elenaTypingTempo,
      smoothLookCenter,
      smoothCelebrate,
      stateOpts.isDark,
      1.65,
    );

    // 2. Central SEC Convergence Halo & Auto-Heal Sync Burst
    nexusGroup.position.y = nexusCenter.y + Math.sin(elapsedSec * 1.9) * 0.08;
    secOuterRing.rotation.z = elapsedSec * (0.45 + smoothRingGlow * 0.55);
    vcTickRing.rotation.z = -elapsedSec * (0.75 + smoothRingGlow * 0.5);
    secCore.rotation.y = elapsedSec * 1.25;
    secCore.rotation.x = Math.sin(elapsedSec * 1.4) * 0.35;

    const ringScale = 0.94 + smoothRingGlow * 0.18 + Math.sin(elapsedSec * 3.2) * 0.025;
    secOuterRing.scale.setScalar(ringScale);

    scratchCol.copy(colAmber).lerp(colEmerald, Math.min(1, smoothRingGlow * 1.25));
    secRingMat.color.copy(scratchCol);
    secRingMat.emissive.copy(scratchCol);
    secRingMat.emissiveIntensity = (stateOpts.isDark ? 1.25 : 0.72) * (0.35 + smoothRingGlow * 0.9);
    coreMat.color.copy(scratchCol);
    coreMat.emissive.copy(scratchCol);
    coreMat.emissiveIntensity = (stateOpts.isDark ? 1.35 : 0.8) * (0.4 + smoothRingGlow * 0.95);

    const activeBurst = Math.max(targets.autoHealBurstPulse, stateOpts.healBurst);
    if (activeBurst > 0.02) {
      burstRing.visible = true;
      const expand = (elapsedSec * 1.15) % 1.0;
      burstRing.scale.setScalar(1.05 + expand * 2.85);
      burstRingMat.opacity = (1.0 - expand * 0.72) * 0.85 * Math.min(1, activeBurst * 1.35);
    } else {
      burstRing.visible = false;
      burstRingMat.opacity = 0;
    }

    // 3. Delta-Merge Arcs & 48 Batched Delta Packets
    const arcOpacity = (stateOpts.isDark ? 0.78 : 0.64) * (1 - smoothLocalQueue * 0.84);
    cyanArcMat.opacity = arcOpacity;
    goldArcMat.opacity = arcOpacity;

    const visiblePackets = Math.max(
      12,
      Math.round(PACKET_COUNT * Math.min(1, targets.deltaBurstDensity)),
    );

    for (let i = 0; i < PACKET_COUNT; i++) {
      const isMinh = i < 24;
      const localIdx = isMinh ? i : i - 24;
      const laneIdx = localIdx % 3;
      const perLaneIdx = Math.floor(localIdx / 3);
      const isActive = localIdx < Math.ceil(visiblePackets / 2);

      if (!isActive) {
        scratchDummy.position.set(0, -50, 0);
        scratchDummy.scale.setScalar(0.001);
        scratchDummy.updateMatrix();
        packetInstanced.setMatrixAt(i, scratchDummy.matrix);
        continue;
      }

      const curve = isMinh ? minhArcCurves[laneIdx] : elenaArcCurves[laneIdx];
      const u = (packetPhase + perLaneIdx / 8 + laneIdx * 0.19) % 1.0;
      curve.getPoint(u, scratchStreamPos);
      curve.getPoint(Math.min(0.999, u + 0.02), scratchStreamNext);

      // Local-first 0ms queue orbit above each engineer's desk when partitioned
      const orbitAngle = elapsedSec * (isMinh ? 2.1 : -2.1) + (localIdx / 24) * Math.PI * 2;
      const orbitR = 0.92 + (laneIdx - 1) * 0.22;
      const qCenter = isMinh ? minhQueueCenter : elenaQueueCenter;
      scratchOrbitPos.set(
        qCenter.x + Math.cos(orbitAngle) * orbitR,
        qCenter.y + Math.sin(orbitAngle * 2.0 + laneIdx) * 0.26,
        qCenter.z + Math.sin(orbitAngle) * orbitR * 0.72,
      );

      scratchFinalPos.copy(scratchStreamPos).lerp(scratchOrbitPos, smoothLocalQueue);

      scratchDummy.position.copy(scratchFinalPos);
      if (smoothLocalQueue < 0.5) {
        scratchDummy.lookAt(scratchStreamNext);
      } else {
        scratchDummy.rotation.set(orbitAngle * 0.5, orbitAngle, 0);
      }
      const pulseScale = 0.92 + Math.sin(u * Math.PI) * 0.38;
      scratchDummy.scale.setScalar(pulseScale);
      scratchDummy.updateMatrix();
      packetInstanced.setMatrixAt(i, scratchDummy.matrix);

      // Packets blend smoothly into emerald upon entering central SEC convergence ring!
      const baseCol = isMinh ? colCyan : colGold;
      const mergeTint =
        smoothLocalQueue < 0.35
          ? Math.max(smoothCrown * 0.65, u > 0.78 ? ((u - 0.78) / 0.22) * 0.85 : 0)
          : 0;
      scratchCol.copy(baseCol).lerp(colEmerald, mergeTint);
      packetInstanced.setColorAt(i, scratchCol);
    }
    packetInstanced.instanceMatrix.needsUpdate = true;
    if (packetInstanced.instanceColor) packetInstanced.instanceColor.needsUpdate = true;

    // 4. Emerald Convergence Crown Linking Both Desks
    crownMesh.visible = smoothCrown > 0.03;
    crownMat.opacity = smoothCrown * (stateOpts.isDark ? 0.88 : 0.82);

    // 5. Amber Offline Partition Shield
    shieldGroup.visible = smoothShield > 0.025;
    if (shieldGroup.visible) {
      const shimmer = 0.88 + Math.sin(elapsedSec * 6.5) * 0.12;
      shieldGroup.position.y = -1.6 + smoothShield * 3.65;
      shieldPlaneMat.opacity = smoothShield * 0.42 * shimmer;
      shieldBeamMat.emissiveIntensity = (stateOpts.isDark ? 1.2 : 0.78) * shimmer;
    }
  };

  return {
    root,
    clickableActors: [minh.stationGroup, elena.stationGroup],
    update,
  };
}
