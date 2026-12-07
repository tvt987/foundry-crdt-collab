import * as THREE from 'three';
import { DisposableRegistry } from './proceduralPbrFoundry';
import { CollabChoreographyTargets } from '../engines/collabActivityDirector';
import { dampFactor } from './studioStageRuntime';

export interface HorologicalLoomAutomataRig {
  readonly root: THREE.Group;
  readonly clickableActors: readonly THREE.Object3D[];
  readonly metadata: {
    readonly shuttleNames: readonly [string, string];
    readonly clockworkGearCount: number;
    readonly deltaPacketCount: number;
    readonly hasPartitionBlastDoors: boolean;
    readonly hasVectorClockPendulums: boolean;
    readonly hasSha256Seal: boolean;
  };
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

interface WeavingShuttleRig {
  readonly gantryGroup: THREE.Group;
  readonly shuttleGroup: THREE.Group;
  readonly bobbinMesh: THREE.Mesh;
  readonly beaconGimbal: THREE.Mesh;
  readonly beaconCore: THREE.Mesh;
  readonly beaconMat: THREE.MeshStandardMaterial;
  readonly filamentMat: THREE.MeshStandardMaterial;
  readonly railStripMat: THREE.MeshStandardMaterial;
  readonly laserBeamMesh: THREE.Mesh;
  readonly laserBeamMat: THREE.MeshBasicMaterial;
  readonly laserEmitterLocal: THREE.Vector3;
  readonly weaveTargetLocal: THREE.Vector3;
  readonly replicaId: 'SGN' | 'SFO';
  readonly sideSign: -1 | 1;
  readonly baseAccent: THREE.Color;
  readonly secondaryAccent: THREE.Color;
}

interface PendulumArmRig {
  readonly pivotGroup: THREE.Group;
  readonly bobCoreMat: THREE.MeshStandardMaterial;
  readonly bobLocalOffset: THREE.Vector3;
  readonly phaseBeamMesh: THREE.Mesh;
  readonly phaseBeamMat: THREE.MeshBasicMaterial;
  readonly sideSign: -1 | 1;
  readonly baseAccent: THREE.Color;
}

interface ClockworkGearSlot {
  readonly parent: THREE.Object3D;
  readonly localPos: THREE.Vector3;
  readonly localRot: THREE.Euler;
  readonly scale: number;
  readonly ratio: number;
  readonly phaseOffset: number;
  readonly kind: 'bridge' | 'door' | 'railA' | 'railB';
}

function createFallbackColorTexture(hex: string): THREE.DataTexture {
  const c = new THREE.Color(hex);
  const data = new Uint8Array([
    Math.round(c.r * 255),
    Math.round(c.g * 255),
    Math.round(c.b * 255),
    255,
  ]);
  const tex = new THREE.DataTexture(data, 1, 1, THREE.RGBAFormat);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createWalnutWoodTexture(): THREE.DataTexture {
  const size = 128;
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const v = y / size;
      const wave =
        Math.sin(u * Math.PI * 14 + Math.sin(v * Math.PI * 4) * 1.4) * 0.5 +
        Math.sin(u * Math.PI * 30 + v * Math.PI * 2) * 0.25;
      const grain = Math.max(0, Math.min(1, 0.5 + wave * 0.32));
      const r = Math.round(78 + grain * 42);
      const g = Math.round(48 + grain * 27);
      const b = Math.round(29 + grain * 17);
      const idx = (y * size + x) * 4;
      data[idx] = r;
      data[idx + 1] = g;
      data[idx + 2] = b;
      data[idx + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createShuttlePlaqueTexture(
  title: string,
  subtitle: string,
  accentHex: string,
): THREE.Texture {
  if (typeof document === 'undefined') {
    return createFallbackColorTexture(accentHex);
  }
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#151923';
    ctx.fillRect(0, 0, 512, 128);
    ctx.fillStyle = accentHex;
    ctx.fillRect(0, 0, 18, 128);
    ctx.strokeStyle = '#d4a052';
    ctx.lineWidth = 4;
    ctx.strokeRect(3, 3, 506, 122);

    ctx.fillStyle = '#f8f5ec';
    ctx.font = '800 32px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillText(title, 36, 56);

    ctx.fillStyle = accentHex;
    ctx.font = '700 21px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillText(subtitle, 36, 98);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

function createBlastDoorChevronTexture(sideLabel: string): THREE.Texture {
  if (typeof document === 'undefined') {
    return createFallbackColorTexture('#d97706');
  }
  const canvas = document.createElement('canvas');
  canvas.width = 384;
  canvas.height = 384;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#141821';
    ctx.fillRect(0, 0, 384, 384);

    // Machined brushed-steel inset panel
    ctx.fillStyle = '#1e2433';
    ctx.fillRect(16, 16, 352, 352);

    // Bold glowing amber/crimson isolation hazard chevrons
    ctx.save();
    ctx.beginPath();
    ctx.rect(24, 36, 336, 96);
    ctx.rect(24, 252, 336, 96);
    ctx.clip();
    for (let x = -384; x < 768; x += 56) {
      ctx.fillStyle = '#f59e0b';
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x + 28, 0);
      ctx.lineTo(x + 28 + 140, 384);
      ctx.lineTo(x + 140, 384);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = '#dc2626';
      ctx.beginPath();
      ctx.moveTo(x + 28, 0);
      ctx.lineTo(x + 36, 0);
      ctx.lineTo(x + 36 + 140, 384);
      ctx.lineTo(x + 28 + 140, 384);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    // Center obsidian telemetry faceplate
    ctx.fillStyle = '#0f141e';
    ctx.fillRect(26, 144, 332, 96);
    ctx.strokeStyle = '#d4a052';
    ctx.lineWidth = 5;
    ctx.strokeRect(26, 144, 332, 96);

    ctx.fillStyle = '#fbbf24';
    ctx.font = '800 28px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.textAlign = 'center';
    ctx.fillText('AIR-GAP LOCK', 192, 184);

    ctx.fillStyle = '#f8fafc';
    ctx.font = '700 20px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillText(sideLabel, 192, 220);

    // Outer satin brass border
    ctx.strokeStyle = '#c89b45';
    ctx.lineWidth = 10;
    ctx.strokeRect(5, 5, 374, 374);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

function createEscapementDialTexture(): THREE.Texture {
  if (typeof document === 'undefined') {
    return createFallbackColorTexture('#f4f0e6');
  }
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    // Deep Swiss guilloche obsidian-and-ivory horological dial
    ctx.fillStyle = '#111622';
    ctx.fillRect(0, 0, 512, 512);

    const cx = 256;
    const cy = 256;

    // Outer alabaster chapter ring
    ctx.beginPath();
    ctx.arc(cx, cy, 232, 0, Math.PI * 2);
    ctx.fillStyle = '#f5f1e6';
    ctx.fill();

    // Inner obsidian escapement well
    ctx.beginPath();
    ctx.arc(cx, cy, 174, 0, Math.PI * 2);
    ctx.fillStyle = '#121826';
    ctx.fill();

    // Brass chapter rings
    ctx.strokeStyle = '#c89b45';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(cx, cy, 230, 0, Math.PI * 2);
    ctx.stroke();

    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(cx, cy, 174, 0, Math.PI * 2);
    ctx.stroke();

    // 24 precision horological ticks
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      const major = i % 3 === 0;
      const r0 = major ? 182 : 196;
      const r1 = 222;
      ctx.strokeStyle = major ? '#1e293b' : '#64748b';
      ctx.lineWidth = major ? 6 : 2.5;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
      ctx.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
      ctx.stroke();
    }

    // Inner emerald/gold metrology hairline
    ctx.strokeStyle = '#10b981';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(cx, cy, 134, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = '#f8f5ec';
    ctx.font = '800 52px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.textAlign = 'center';
    ctx.fillText('SHA-256', cx, cy - 18);

    ctx.fillStyle = '#10b981';
    ctx.font = '800 32px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillText('SEC LOCK', cx, cy + 48);

    ctx.fillStyle = '#d4a052';
    ctx.font = '700 22px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillText('VECTOR-CLOCK', cx, cy + 92);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Custom beveled 12-tooth spoked Swiss horological spur gear geometry
 * used across all 14 counter-rotating clockwork gears in 1 InstancedMesh.
 */
function createHorologicalSpurGearGeometry(): THREE.ExtrudeGeometry {
  const teeth = 12;
  const outerR = 0.36;
  const rootR = 0.285;
  const shape = new THREE.Shape();

  for (let i = 0; i < teeth; i++) {
    const base = (i / teeth) * Math.PI * 2;
    const step = (Math.PI * 2) / teeth;
    const a0 = base;
    const a1 = base + step * 0.16;
    const a2 = base + step * 0.44;
    const a3 = base + step * 0.6;
    const p0x = Math.cos(a0) * rootR;
    const p0y = Math.sin(a0) * rootR;
    if (i === 0) {
      shape.moveTo(p0x, p0y);
    } else {
      shape.lineTo(p0x, p0y);
    }
    shape.lineTo(Math.cos(a1) * outerR, Math.sin(a1) * outerR);
    shape.lineTo(Math.cos(a2) * outerR, Math.sin(a2) * outerR);
    shape.lineTo(Math.cos(a3) * rootR, Math.sin(a3) * rootR);
  }
  shape.closePath();

  // Center arbor hole
  const hubHole = new THREE.Path();
  hubHole.absarc(0, 0, 0.068, 0, Math.PI * 2, true);
  shape.holes.push(hubHole);

  // 4 sculpted horological spoke cutouts
  const spokeCount = 4;
  for (let s = 0; s < spokeCount; s++) {
    const startA = (s / spokeCount) * Math.PI * 2 + 0.19;
    const endA = ((s + 1) / spokeCount) * Math.PI * 2 - 0.19;
    const rIn = 0.115;
    const rOut = 0.225;
    const cutout = new THREE.Path();
    cutout.moveTo(Math.cos(startA) * rIn, Math.sin(startA) * rIn);
    cutout.lineTo(Math.cos(startA) * rOut, Math.sin(startA) * rOut);
    cutout.absarc(0, 0, rOut, startA, endA, false);
    cutout.lineTo(Math.cos(endA) * rIn, Math.sin(endA) * rIn);
    cutout.absarc(0, 0, rIn, endA, startA, true);
    shape.holes.push(cutout);
  }

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.055,
    bevelEnabled: true,
    bevelThickness: 0.011,
    bevelSize: 0.009,
    bevelSegments: 2,
    curveSegments: 8,
  });
  geo.translate(0, 0, -0.0275);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Custom streamlined aerodynamic Jacquard weaving-loom boat-shuttle hull
 * (double-pointed spindle aligned along local Z travel axis).
 */
function createWeavingShuttleBodyGeometry(): THREE.LatheGeometry {
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(0.0, -0.96),
    new THREE.Vector2(0.09, -0.82),
    new THREE.Vector2(0.21, -0.58),
    new THREE.Vector2(0.295, -0.28),
    new THREE.Vector2(0.315, 0.0),
    new THREE.Vector2(0.295, 0.28),
    new THREE.Vector2(0.21, 0.58),
    new THREE.Vector2(0.09, 0.82),
    new THREE.Vector2(0.0, 0.96),
  ];
  const geo = new THREE.LatheGeometry(pts, 24);
  geo.rotateX(Math.PI / 2);
  geo.scale(0.92, 0.66, 1.0);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Heavy lenticular Swiss horological pendulum bob weight geometry.
 */
function createPendulumBobGeometry(): THREE.LatheGeometry {
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(0.0, -0.11),
    new THREE.Vector2(0.16, -0.095),
    new THREE.Vector2(0.3, -0.048),
    new THREE.Vector2(0.34, 0.0),
    new THREE.Vector2(0.3, 0.048),
    new THREE.Vector2(0.16, 0.095),
    new THREE.Vector2(0.0, 0.11),
  ];
  const geo = new THREE.LatheGeometry(pts, 28);
  geo.rotateX(Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

function buildWeavingShuttleGantry(params: {
  readonly registry: DisposableRegistry;
  readonly isSoftware: boolean;
  readonly titaniumMat: THREE.MeshStandardMaterial;
  readonly bronzeMat: THREE.MeshStandardMaterial;
  readonly goldMat: THREE.MeshStandardMaterial;
  readonly obsidianMat: THREE.MeshStandardMaterial;
  readonly walnutMat: THREE.MeshStandardMaterial;
  readonly alabasterMat: THREE.MeshStandardMaterial;
  readonly shuttleHullGeo: THREE.BufferGeometry;
  readonly replicaId: 'SGN' | 'SFO';
  readonly sideSign: -1 | 1;
  readonly position: readonly [number, number, number];
  readonly yaw: number;
  readonly title: string;
  readonly subtitle: string;
  readonly accentHex: string;
  readonly secondaryHex: string;
  readonly gearSlots: ClockworkGearSlot[];
}): WeavingShuttleRig {
  const reg = params.registry;
  const cast = !params.isSoftware;

  const gantryGroup = new THREE.Group();
  gantryGroup.position.set(params.position[0], params.position[1], params.position[2]);
  gantryGroup.rotation.y = params.yaw;
  gantryGroup.userData = { tvtHeroSubject: true, replicaId: params.replicaId };

  const RAIL_Y = 1.72;
  const RAIL_HALF_SPAN = 3.16;
  const RAIL_HALF_SEP = 0.26;

  // 1. Sculpted Grounded Walnut & Gunmetal End Piers (low sleek front cap so shuttle is 100% unobstructed!)
  const footGeo = reg.track(new THREE.BoxGeometry(1.02, 0.14, 0.94));
  const pierCoreGeo = reg.track(new THREE.BoxGeometry(0.68, 2.52, 0.58));
  const pierWalnutGeo = reg.track(new THREE.BoxGeometry(0.76, 2.1, 0.4));
  const pierCapGeo = reg.track(new THREE.BoxGeometry(0.86, 0.16, 0.7));
  const finialGeo = reg.track(new THREE.CylinderGeometry(0.055, 0.125, 0.36, 16));

  for (const zSign of [-1, 1] as const) {
    const pz = zSign * RAIL_HALF_SPAN;

    const foot = new THREE.Mesh(footGeo, params.goldMat);
    foot.position.set(0, -0.95, pz);
    foot.receiveShadow = true;
    foot.userData.replicaId = params.replicaId;
    gantryGroup.add(foot);

    const pierCore = new THREE.Mesh(pierCoreGeo, params.obsidianMat);
    pierCore.position.set(0, 0.34, pz);
    pierCore.castShadow = cast;
    pierCore.receiveShadow = true;
    pierCore.userData.replicaId = params.replicaId;
    gantryGroup.add(pierCore);

    const walnutInlay = new THREE.Mesh(pierWalnutGeo, params.walnutMat);
    walnutInlay.position.set(0, 0.34, pz);
    walnutInlay.userData.replicaId = params.replicaId;
    gantryGroup.add(walnutInlay);

    const cap = new THREE.Mesh(pierCapGeo, params.goldMat);
    cap.position.set(0, RAIL_Y - 0.08, pz);
    cap.userData.replicaId = params.replicaId;
    gantryGroup.add(cap);

    // Sculpted brass finial only on rear pier so front sightline to shuttle stays 100% open!
    if (zSign < 0) {
      const finial = new THREE.Mesh(finialGeo, params.goldMat);
      finial.position.set(0, RAIL_Y + 0.22, pz);
      gantryGroup.add(finial);
    }

    // Register tension pulley gear mounted on outer cheek of each pier (batched in InstancedMesh!)
    params.gearSlots.push({
      parent: gantryGroup,
      localPos: new THREE.Vector3(params.sideSign * 0.42, RAIL_Y - 0.16, pz),
      localRot: new THREE.Euler(0, Math.PI / 2, 0),
      scale: 0.86,
      ratio: zSign * 1.4,
      phaseOffset: zSign * 0.4,
      kind: params.sideSign < 0 ? 'railA' : 'railB',
    });
  }

  // 2. Elevated Twin Precision Brushed-Brass Guide-Rails & Walnut Structural Viaduct Beam
  const viaductBeam = new THREE.Mesh(
    reg.track(new THREE.BoxGeometry(0.5, 0.24, RAIL_HALF_SPAN * 2)),
    params.walnutMat,
  );
  viaductBeam.position.set(0, RAIL_Y - 0.26, 0);
  viaductBeam.castShadow = cast;
  viaductBeam.userData.replicaId = params.replicaId;
  gantryGroup.add(viaductBeam);

  const viaductBrassSpine = new THREE.Mesh(
    reg.track(new THREE.BoxGeometry(0.6, 0.08, RAIL_HALF_SPAN * 2 + 0.12)),
    params.bronzeMat,
  );
  viaductBrassSpine.position.set(0, RAIL_Y - 0.12, 0);
  gantryGroup.add(viaductBrassSpine);

  const railRodGeo = reg.track(
    new THREE.CylinderGeometry(0.058, 0.058, RAIL_HALF_SPAN * 2 + 0.18, 18),
  );
  for (const xSign of [-1, 1] as const) {
    const rod = new THREE.Mesh(railRodGeo, params.goldMat);
    rod.rotation.x = Math.PI / 2;
    rod.position.set(xSign * RAIL_HALF_SEP, RAIL_Y, 0);
    rod.castShadow = cast;
    gantryGroup.add(rod);
  }

  // Luminous Inner Guide-Rail Status Filament Strip
  const railStripMat = reg.track(
    new THREE.MeshStandardMaterial({
      color: params.accentHex,
      emissive: params.accentHex,
      emissiveIntensity: 0.86,
      roughness: 0.2,
      metalness: 0.55,
    }),
  );
  const railStrip = new THREE.Mesh(
    reg.track(new THREE.BoxGeometry(0.055, 0.058, RAIL_HALF_SPAN * 1.9)),
    railStripMat,
  );
  railStrip.position.set(-params.sideSign * 0.28, RAIL_Y - 0.24, 0);
  gantryGroup.add(railStrip);

  // Front Engraved Horological Nameplate Plaque (positioned cleanly below shuttle rail!)
  const plaqueTex = reg.track(
    createShuttlePlaqueTexture(params.title, params.subtitle, params.accentHex),
  );
  const plaqueMat = reg.track(
    new THREE.MeshStandardMaterial({
      map: plaqueTex,
      emissive: '#ffffff',
      emissiveMap: plaqueTex,
      emissiveIntensity: 0.24,
      roughness: 0.3,
      metalness: 0.16,
    }),
  );
  const plaque = new THREE.Mesh(reg.track(new THREE.BoxGeometry(1.78, 0.44, 0.06)), plaqueMat);
  plaque.position.set(0, 0.36, RAIL_HALF_SPAN + 0.36);
  plaque.rotation.x = -0.22;
  plaque.userData.replicaId = params.replicaId;
  gantryGroup.add(plaque);

  // 3. Autonomous Aerodynamic Horological Brass-and-Ceramic Weaving Shuttle (Hero 1.32x scale!)
  const shuttleGroup = new THREE.Group();
  shuttleGroup.position.set(0, RAIL_Y + 0.34, 0.45);
  shuttleGroup.scale.setScalar(1.32);
  shuttleGroup.userData.replicaId = params.replicaId;
  gantryGroup.add(shuttleGroup);

  // Rich Two-Tone Ceramic Cowling Material (Deep Indigo or Deep Emerald Ceramic — high contrast!)
  const cowlingMat = reg.track(
    new THREE.MeshStandardMaterial({
      color: params.sideSign < 0 ? '#1e3a8a' : '#065f46',
      emissive: params.accentHex,
      emissiveIntensity: 0.14,
      roughness: 0.22,
      metalness: 0.32,
    }),
  );

  // Gunmetal linear roller-bearing clamp yoke gripping twin brass rails
  const yokeBlock = new THREE.Mesh(
    reg.track(new THREE.BoxGeometry(0.62, 0.22, 0.94)),
    params.obsidianMat,
  );
  yokeBlock.position.set(0, -0.22, 0);
  yokeBlock.castShadow = cast;
  yokeBlock.userData.replicaId = params.replicaId;
  shuttleGroup.add(yokeBlock);

  const bearingGeo = reg.track(new THREE.CylinderGeometry(0.088, 0.088, 1.0, 14));
  for (const xSign of [-1, 1] as const) {
    const bearing = new THREE.Mesh(bearingGeo, params.titaniumMat);
    bearing.rotation.x = Math.PI / 2;
    bearing.position.set(xSign * (RAIL_HALF_SEP / 1.32), -0.26, 0);
    shuttleGroup.add(bearing);
  }

  // Sculpted Deep-Ceramic Aerodynamic Boat-Shuttle Fuselage + Warm Alabaster Side Ribbons
  const hullMesh = new THREE.Mesh(params.shuttleHullGeo, cowlingMat);
  hullMesh.castShadow = cast;
  hullMesh.userData.replicaId = params.replicaId;
  shuttleGroup.add(hullMesh);

  const sideFairingGeo = reg.track(new THREE.BoxGeometry(0.59, 0.08, 1.06));
  const sideFairing = new THREE.Mesh(sideFairingGeo, params.alabasterMat);
  sideFairing.position.set(0, 0.02, 0);
  shuttleGroup.add(sideFairing);

  // Machined Satin-Brass Tip Cones Fore & Aft + Rib Collars
  const tipGeo = reg.track(new THREE.ConeGeometry(0.16, 0.42, 20));
  for (const zSign of [-1, 1] as const) {
    const tip = new THREE.Mesh(tipGeo, params.goldMat);
    tip.rotation.x = zSign > 0 ? Math.PI / 2 : -Math.PI / 2;
    tip.position.set(0, 0, zSign * 0.98);
    shuttleGroup.add(tip);

    const collar = new THREE.Mesh(
      reg.track(new THREE.TorusGeometry(0.295, 0.042, 12, 28)),
      params.goldMat,
    );
    collar.scale.set(0.92, 0.68, 1.0);
    collar.position.set(0, 0, zSign * 0.38);
    shuttleGroup.add(collar);
  }

  // Open Top Bobbin Saddle & Spinning Luminous Optical-Filament Bobbin Spool
  const saddleGeo = reg.track(new THREE.BoxGeometry(0.54, 0.14, 0.72));
  const saddle = new THREE.Mesh(saddleGeo, params.obsidianMat);
  saddle.position.set(0, 0.19, 0);
  shuttleGroup.add(saddle);

  const filamentMat = reg.track(
    new THREE.MeshStandardMaterial({
      color: params.secondaryHex,
      emissive: params.secondaryHex,
      emissiveIntensity: 0.98,
      roughness: 0.16,
      metalness: 0.35,
    }),
  );

  const bobbinMesh = new THREE.Mesh(
    reg.track(new THREE.CylinderGeometry(0.165, 0.165, 0.54, 18)),
    filamentMat,
  );
  bobbinMesh.rotation.x = Math.PI / 2;
  bobbinMesh.position.set(0, 0.34, 0);
  bobbinMesh.userData.replicaId = params.replicaId;
  shuttleGroup.add(bobbinMesh);

  // Bobbin brass end flanges + longitudinal optical stripe ribs so spin is crystal clear
  const flangeGeo = reg.track(new THREE.CylinderGeometry(0.22, 0.22, 0.042, 18));
  for (const fOff of [-0.26, 0.26] as const) {
    const fl = new THREE.Mesh(flangeGeo, params.goldMat);
    fl.position.set(0, fOff, 0);
    bobbinMesh.add(fl);
  }
  const ribGeo = reg.track(new THREE.BoxGeometry(0.042, 0.48, 0.042));
  for (let r = 0; r < 4; r++) {
    const a = (r / 4) * Math.PI * 2;
    const rib = new THREE.Mesh(ribGeo, params.goldMat);
    rib.position.set(Math.cos(a) * 0.165, 0, Math.sin(a) * 0.165);
    bobbinMesh.add(rib);
  }

  // Articulated Inward Optical-Fiber Laser Needle Arm (pointing toward central Loom)
  const inwardDir = -params.sideSign;
  const armBracket = new THREE.Mesh(
    reg.track(new THREE.BoxGeometry(0.56, 0.105, 0.15)),
    params.goldMat,
  );
  armBracket.position.set(inwardDir * 0.44, 0.17, 0);
  shuttleGroup.add(armBracket);

  const emitterBarrel = new THREE.Mesh(
    reg.track(new THREE.CylinderGeometry(0.06, 0.088, 0.32, 14)),
    params.bronzeMat,
  );
  emitterBarrel.rotation.z = inwardDir * -Math.PI * 0.42;
  emitterBarrel.position.set(inwardDir * 0.72, 0.12, 0);
  shuttleGroup.add(emitterBarrel);

  const emitterLens = new THREE.Mesh(
    reg.track(new THREE.SphereGeometry(0.072, 12, 10)),
    filamentMat,
  );
  emitterLens.position.set(inwardDir * 0.84, 0.08, 0);
  shuttleGroup.add(emitterLens);

  // Operation-Stamp Beacon (Rotating Brass Micro-Gimbal + Glowing Octahedron)
  const beaconMat = reg.track(
    new THREE.MeshStandardMaterial({
      color: params.secondaryHex,
      emissive: params.secondaryHex,
      emissiveIntensity: 1.0,
      roughness: 0.14,
      metalness: 0.45,
    }),
  );
  const beaconStem = new THREE.Mesh(
    reg.track(new THREE.CylinderGeometry(0.036, 0.052, 0.38, 12)),
    params.goldMat,
  );
  beaconStem.position.set(0, 0.52, 0);
  shuttleGroup.add(beaconStem);

  const beaconGimbal = new THREE.Mesh(
    reg.track(new THREE.TorusGeometry(0.27, 0.032, 10, 28)),
    params.goldMat,
  );
  beaconGimbal.position.set(0, 0.84, 0);
  shuttleGroup.add(beaconGimbal);

  const beaconCore = new THREE.Mesh(reg.track(new THREE.OctahedronGeometry(0.16, 0)), beaconMat);
  beaconCore.position.set(0, 0.84, 0);
  beaconCore.userData.replicaId = params.replicaId;
  shuttleGroup.add(beaconCore);

  // Dynamic Luminous Optical Weaving Laser Needle Beam (unit cylinder oriented each frame, 0 GC)
  const laserBeamMat = reg.track(
    new THREE.MeshBasicMaterial({
      color: params.accentHex,
      transparent: true,
      opacity: 0.88,
      depthWrite: false,
    }),
  );
  const laserGeo = reg.track(new THREE.CylinderGeometry(0.032, 0.058, 1.0, 10));
  laserGeo.rotateX(Math.PI / 2);
  const laserBeamMesh = new THREE.Mesh(laserGeo, laserBeamMat);
  laserBeamMesh.userData.tvtIgnoreSightline = true;
  gantryGroup.add(laserBeamMesh);

  return {
    gantryGroup,
    shuttleGroup,
    bobbinMesh,
    beaconGimbal,
    beaconCore,
    beaconMat,
    filamentMat,
    railStripMat,
    laserBeamMesh,
    laserBeamMat,
    laserEmitterLocal: new THREE.Vector3(inwardDir * 0.84 * 1.32, 0.08 * 1.32, 0),
    weaveTargetLocal: new THREE.Vector3(inwardDir * 3.15, 0.95, 0),
    replicaId: params.replicaId,
    sideSign: params.sideSign,
    baseAccent: new THREE.Color(params.accentHex),
    secondaryAccent: new THREE.Color(params.secondaryHex),
  };
}

export function createHorologicalLoomAutomata(options: {
  readonly registry: DisposableRegistry;
  readonly isSoftware: boolean;
  readonly titaniumMat: THREE.MeshStandardMaterial;
  readonly bronzeMat: THREE.MeshStandardMaterial;
  readonly goldMat: THREE.MeshStandardMaterial;
  readonly obsidianMat: THREE.MeshStandardMaterial;
}): HorologicalLoomAutomataRig {
  const reg = options.registry;
  const cast = !options.isSoftware;
  const root = new THREE.Group();
  root.userData.tvtHeroSubject = true;

  // Bespoke Horological Palette Materials (Warm Walnut + Alabaster Ceramic + Brushed Brass)
  const walnutTex = reg.track(createWalnutWoodTexture());
  const walnutMat = reg.track(
    new THREE.MeshStandardMaterial({
      map: walnutTex,
      roughness: 0.56,
      metalness: 0.06,
    }),
  );
  const alabasterMat = reg.track(
    new THREE.MeshStandardMaterial({
      color: '#f5f1e7',
      roughness: 0.24,
      metalness: 0.08,
    }),
  );
  const gearMetalMat = reg.track(
    new THREE.MeshStandardMaterial({
      color: '#ffffff',
      roughness: 0.24,
      metalness: 0.88,
    }),
  );

  const shuttleHullGeo = reg.track(createWeavingShuttleBodyGeometry());
  const gearSlots: ClockworkGearSlot[] = [];

  // -------------------------------------------------------------------------
  // 1. Primary Hero Actors: Twin Autonomous Brass Weaving-Loom Shuttles
  //    (Replica-A Indigo/Gold Shuttle & Replica-B Emerald/Brass Shuttle)
  // -------------------------------------------------------------------------
  const shuttleA = buildWeavingShuttleGantry({
    registry: reg,
    isSoftware: options.isSoftware,
    titaniumMat: options.titaniumMat,
    bronzeMat: options.bronzeMat,
    goldMat: options.goldMat,
    obsidianMat: options.obsidianMat,
    walnutMat,
    alabasterMat,
    shuttleHullGeo,
    replicaId: 'SGN',
    sideSign: -1,
    position: [-8.02, 0.0, 0.25],
    yaw: 0.16,
    title: 'REPLICA-A · SGN',
    subtitle: 'RGA WEAVE SHUTTLE // INDIGO',
    accentHex: '#2563eb',
    secondaryHex: '#06b6d4',
    gearSlots,
  });

  const shuttleB = buildWeavingShuttleGantry({
    registry: reg,
    isSoftware: options.isSoftware,
    titaniumMat: options.titaniumMat,
    bronzeMat: options.bronzeMat,
    goldMat: options.goldMat,
    obsidianMat: options.obsidianMat,
    walnutMat,
    alabasterMat,
    shuttleHullGeo,
    replicaId: 'SFO',
    sideSign: 1,
    position: [8.25, 0.0, 0.25],
    yaw: -0.16,
    title: 'REPLICA-B · SFO',
    subtitle: 'LWW WEAVE SHUTTLE // EMERALD',
    accentHex: '#059669',
    secondaryHex: '#10b981',
    gearSlots,
  });

  root.add(shuttleA.gantryGroup, shuttleB.gantryGroup);

  // -------------------------------------------------------------------------
  // 2. Sculpted Rear Walnut & Obsidian Horological Bridge Piers (Zero Front Occlusion!)
  // -------------------------------------------------------------------------
  const bridgeCenterX = 0.15;
  const bridgeGroup = new THREE.Group();
  bridgeGroup.userData.tvtHeroSubject = true;
  root.add(bridgeGroup);

  const rearPierX = [-3.15, 3.45] as const;
  const rearPierZ = -4.25;
  const pierTowerGeo = reg.track(new THREE.BoxGeometry(0.54, 5.72, 0.54));
  const pierWalnutStripGeo = reg.track(new THREE.BoxGeometry(0.6, 5.1, 0.3));
  const pierPlinthFootGeo = reg.track(new THREE.BoxGeometry(0.84, 0.18, 0.84));
  const pierBrassCrownGeo = reg.track(new THREE.BoxGeometry(0.72, 0.16, 0.72));

  for (const px of rearPierX) {
    const foot = new THREE.Mesh(pierPlinthFootGeo, options.goldMat);
    foot.position.set(px, -0.93, rearPierZ);
    bridgeGroup.add(foot);

    const tower = new THREE.Mesh(pierTowerGeo, options.obsidianMat);
    tower.position.set(px, 1.88, rearPierZ);
    tower.castShadow = cast;
    bridgeGroup.add(tower);

    const inlay = new THREE.Mesh(pierWalnutStripGeo, walnutMat);
    inlay.position.set(px, 1.88, rearPierZ);
    bridgeGroup.add(inlay);

    const crown = new THREE.Mesh(pierBrassCrownGeo, options.goldMat);
    crown.position.set(px, 4.78, rearPierZ);
    bridgeGroup.add(crown);

    // Sweeping brushed-brass cantilever arch supporting the upper Metrology Bridge
    const upperArchCurve = new THREE.QuadraticBezierCurve3(
      new THREE.Vector3(px, 4.62, rearPierZ + 0.15),
      new THREE.Vector3(px, 5.02, -2.55),
      new THREE.Vector3(px, 4.62, -1.1),
    );
    const upperArch = new THREE.Mesh(
      reg.track(new THREE.TubeGeometry(upperArchCurve, 22, 0.095, 10, false)),
      options.goldMat,
    );
    bridgeGroup.add(upperArch);

    // Lower bronze structural strut bracing the Air-Gap Blast-Door housing
    const lowerStrutCurve = new THREE.QuadraticBezierCurve3(
      new THREE.Vector3(px, 2.55, rearPierZ + 0.15),
      new THREE.Vector3(px * 0.78, 2.95, -2.25),
      new THREE.Vector3(bridgeCenterX + (px < 0 ? -1.85 : 1.85), 2.9, -0.58),
    );
    const lowerStrut = new THREE.Mesh(
      reg.track(new THREE.TubeGeometry(lowerStrutCurve, 20, 0.075, 10, false)),
      options.bronzeMat,
    );
    bridgeGroup.add(lowerStrut);
  }

  // -------------------------------------------------------------------------
  // 3. Interactive Fault-Injection Hero Actor:
  //    Mechanical Network-Partition Blast-Doors & Air-Gap Isolation Gate
  // -------------------------------------------------------------------------
  const gateGroup = new THREE.Group();
  gateGroup.position.set(bridgeCenterX, 2.9, -0.55);
  gateGroup.userData = { tvtHeroSubject: true, isPartitionGate: true };
  bridgeGroup.add(gateGroup);

  // Heavy Brushed-Brass & Obsidian Portal Frame (lintel, threshold & armored cheek pockets)
  const gateLintel = new THREE.Mesh(
    reg.track(new THREE.BoxGeometry(4.52, 0.22, 0.68)),
    options.obsidianMat,
  );
  gateLintel.position.set(0, 0.88, 0);
  gateLintel.userData.isPartitionGate = true;
  gateGroup.add(gateLintel);

  const gateLintelBrass = new THREE.Mesh(
    reg.track(new THREE.BoxGeometry(4.64, 0.085, 0.74)),
    options.goldMat,
  );
  gateLintelBrass.position.set(0, 1.0, 0);
  gateLintelBrass.userData.isPartitionGate = true;
  gateGroup.add(gateLintelBrass);

  const gateThreshold = new THREE.Mesh(
    reg.track(new THREE.BoxGeometry(4.52, 0.2, 0.68)),
    options.obsidianMat,
  );
  gateThreshold.position.set(0, -0.88, 0);
  gateThreshold.userData.isPartitionGate = true;
  gateGroup.add(gateThreshold);

  const gateThresholdBrass = new THREE.Mesh(
    reg.track(new THREE.BoxGeometry(4.64, 0.075, 0.74)),
    options.bronzeMat,
  );
  gateThresholdBrass.position.set(0, -0.99, 0);
  gateThresholdBrass.userData.isPartitionGate = true;
  gateGroup.add(gateThresholdBrass);

  // Armored Recessed Cheek Pockets on Left & Right (wider pockets cleanly conceal open doors)
  const cheekPocketGeo = reg.track(new THREE.BoxGeometry(0.86, 1.96, 0.74));
  const cheekWalnutGeo = reg.track(new THREE.BoxGeometry(0.92, 1.5, 0.44));
  for (const s of [-1, 1] as const) {
    const pocket = new THREE.Mesh(cheekPocketGeo, options.obsidianMat);
    pocket.position.set(s * 2.02, 0, 0);
    pocket.userData.isPartitionGate = true;
    gateGroup.add(pocket);

    const inlay = new THREE.Mesh(cheekWalnutGeo, walnutMat);
    inlay.position.set(s * 2.02, 0, 0);
    inlay.userData.isPartitionGate = true;
    gateGroup.add(inlay);

    // 4 Blast-Door Rack-and-Pinion Drive Gears (2 per cheek pocket, batched in InstancedMesh!)
    for (const yS of [-1, 1] as const) {
      gearSlots.push({
        parent: gateGroup,
        localPos: new THREE.Vector3(s * 1.66, yS * 0.84, 0.36),
        localRot: new THREE.Euler(0, 0, 0),
        scale: 0.58,
        ratio: s * yS * 2.2,
        phaseOffset: s * 0.5,
        kind: 'door',
      });
    }
  }

  // Twin Top & Bottom Brushed-Brass Hydraulic Slide Rods inside Portal
  const slideRodGeo = reg.track(new THREE.CylinderGeometry(0.036, 0.036, 3.32, 12));
  for (const yOff of [-0.68, 0.68] as const) {
    const rod = new THREE.Mesh(slideRodGeo, options.goldMat);
    rod.rotation.z = Math.PI / 2;
    rod.position.set(0, yOff, 0.24);
    gateGroup.add(rod);
  }

  // Luminous Optical Bridge Conduit Aperture + Emerald Merge Surge Ring inside Open Portal
  const opticalPortalMat = reg.track(
    new THREE.MeshStandardMaterial({
      color: '#06b6d4',
      emissive: '#06b6d4',
      emissiveIntensity: 0.95,
      roughness: 0.16,
      metalness: 0.65,
    }),
  );
  const opticalPortalRing = new THREE.Mesh(
    reg.track(new THREE.TorusGeometry(0.58, 0.055, 14, 42)),
    opticalPortalMat,
  );
  opticalPortalRing.position.set(0, 0, 0);
  opticalPortalRing.userData.tvtIgnoreSightline = true;
  gateGroup.add(opticalPortalRing);

  const opticalSurgeBeamMat = reg.track(
    new THREE.MeshBasicMaterial({
      color: '#10b981',
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
    }),
  );
  const opticalSurgeBeam = new THREE.Mesh(
    reg.track(new THREE.CylinderGeometry(0.18, 0.18, 3.6, 16, 1, true)),
    opticalSurgeBeamMat,
  );
  opticalSurgeBeam.rotation.z = Math.PI / 2;
  opticalSurgeBeam.userData.tvtIgnoreSightline = true;
  gateGroup.add(opticalSurgeBeam);

  // Expanding Auto-Heal Emerald Shockwave Ring centered on Optical Bridge
  const burstRingMat = reg.track(
    new THREE.MeshBasicMaterial({
      color: '#10b981',
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
    }),
  );
  const burstRing = new THREE.Mesh(
    reg.track(new THREE.TorusGeometry(0.75, 0.075, 10, 48)),
    burstRingMat,
  );
  burstRing.userData.tvtIgnoreSightline = true;
  gateGroup.add(burstRing);

  // Portal Lintel Status Lamp Bar (Amber/Crimson when sealed, Emerald/Cyan when open)
  const gateLampMat = reg.track(
    new THREE.MeshStandardMaterial({
      color: '#10b981',
      emissive: '#10b981',
      emissiveIntensity: 0.9,
      roughness: 0.2,
      metalness: 0.4,
    }),
  );
  const gateLampBar = new THREE.Mesh(
    reg.track(new THREE.BoxGeometry(2.6, 0.085, 0.1)),
    gateLampMat,
  );
  gateLampBar.position.set(0, 0.87, 0.32);
  gateLampBar.userData.isPartitionGate = true;
  gateGroup.add(gateLampBar);

  // Twin Articulated Brushed-Brass & Obsidian Split-Channel Blast-Door Leaves
  const chevronLeftTex = reg.track(createBlastDoorChevronTexture('REPLICA-A SPLIT'));
  const chevronRightTex = reg.track(createBlastDoorChevronTexture('REPLICA-B SPLIT'));

  const chevronGlowMat = reg.track(
    new THREE.MeshStandardMaterial({
      color: '#f59e0b',
      emissive: '#ea580c',
      emissiveIntensity: 0.85,
      roughness: 0.22,
      metalness: 0.38,
    }),
  );

  const doorBodyGeo = reg.track(new THREE.BoxGeometry(1.3, 1.44, 0.3));
  const doorFaceGeo = reg.track(new THREE.PlaneGeometry(1.16, 1.3));
  const toothGeo = reg.track(new THREE.BoxGeometry(0.14, 0.18, 0.26));
  const pistonGeo = reg.track(new THREE.CylinderGeometry(0.055, 0.055, 0.95, 12));
  const chevronBarGeo = reg.track(new THREE.BoxGeometry(0.86, 0.068, 0.045));
  const doorFaceMats: THREE.MeshStandardMaterial[] = [];

  const buildDoorLeaf = (side: -1 | 1, tex: THREE.Texture): THREE.Group => {
    const leaf = new THREE.Group();
    leaf.userData.isPartitionGate = true;

    const body = new THREE.Mesh(doorBodyGeo, options.obsidianMat);
    body.castShadow = cast;
    body.userData.isPartitionGate = true;
    leaf.add(body);

    // Front & back high-contrast chevron plates (dim when retracted open, flare bright when slammed!)
    const faceMat = reg.track(
      new THREE.MeshStandardMaterial({
        map: tex,
        emissive: '#ffffff',
        emissiveMap: tex,
        emissiveIntensity: 0.16,
        roughness: 0.28,
        metalness: 0.22,
      }),
    );
    doorFaceMats.push(faceMat);
    const frontFace = new THREE.Mesh(doorFaceGeo, faceMat);
    frontFace.position.z = 0.156;
    frontFace.userData.isPartitionGate = true;
    leaf.add(frontFace);

    const backFace = new THREE.Mesh(doorFaceGeo, faceMat);
    backFace.position.z = -0.156;
    backFace.rotation.y = Math.PI;
    backFace.userData.isPartitionGate = true;
    leaf.add(backFace);

    // Sculpted 3D Raised Glowing Amber/Crimson Isolation Chevron Bars on Front Face
    for (const yBar of [-0.46, 0.46] as const) {
      const bar = new THREE.Mesh(chevronBarGeo, chevronGlowMat);
      bar.position.set(0, yBar, 0.175);
      bar.rotation.z = side * 0.2;
      bar.userData.isPartitionGate = true;
      leaf.add(bar);
    }

    // Interlocking Machined Brushed-Brass Gear Teeth along Center Meeting Seam
    const innerX = -side * 0.67;
    const toothYs = side < 0 ? [-0.42, 0.0, 0.42] : [-0.21, 0.21];
    for (const ty of toothYs) {
      const tooth = new THREE.Mesh(toothGeo, options.goldMat);
      tooth.position.set(innerX, ty, 0);
      tooth.userData.isPartitionGate = true;
      leaf.add(tooth);
    }

    // Satin-Brass Hydraulic Actuator Piston Rod anchored to outer edge
    const piston = new THREE.Mesh(pistonGeo, options.goldMat);
    piston.rotation.z = Math.PI / 2;
    piston.position.set(side * 0.85, 0, 0);
    piston.userData.isPartitionGate = true;
    leaf.add(piston);

    return leaf;
  };

  const leftDoorLeaf = buildDoorLeaf(-1, chevronLeftTex);
  const rightDoorLeaf = buildDoorLeaf(1, chevronRightTex);
  leftDoorLeaf.position.x = -1.48;
  rightDoorLeaf.position.x = 1.48;
  gateGroup.add(leftDoorLeaf, rightDoorLeaf);

  // -------------------------------------------------------------------------
  // 4. Synchronizing Precision Instrument:
  //    Obsidian-and-Brass Metrology Bridge, Vector-Clock Pendulum Arms,
  //    Counter-Rotating InstancedMesh Clockwork Gears & Crowning SHA-256 Seal
  // -------------------------------------------------------------------------
  const metrologyGroup = new THREE.Group();
  metrologyGroup.position.set(bridgeCenterX, 4.56, -1.08);
  metrologyGroup.userData.tvtHeroSubject = true;
  bridgeGroup.add(metrologyGroup);

  // Sculpted Obsidian-and-Brass Metrology Crossbeam with Walnut Gallery Inlay (generous pendulum clearance!)
  const metroBeam = new THREE.Mesh(
    reg.track(new THREE.BoxGeometry(7.5, 0.34, 0.56)),
    options.obsidianMat,
  );
  metroBeam.castShadow = cast;
  metrologyGroup.add(metroBeam);

  const metroWalnutTrim = new THREE.Mesh(
    reg.track(new THREE.BoxGeometry(7.18, 0.14, 0.62)),
    walnutMat,
  );
  metroWalnutTrim.position.y = 0.02;
  metrologyGroup.add(metroWalnutTrim);

  const metroBrassTop = new THREE.Mesh(
    reg.track(new THREE.BoxGeometry(7.62, 0.075, 0.64)),
    options.goldMat,
  );
  metroBrassTop.position.y = 0.2;
  metrologyGroup.add(metroBrassTop);

  const metroBrassBot = new THREE.Mesh(
    reg.track(new THREE.BoxGeometry(7.62, 0.065, 0.62)),
    options.bronzeMat,
  );
  metroBrassBot.position.y = -0.19;
  metrologyGroup.add(metroBrassBot);

  // Register 6 Meshing Counter-Rotating Horological Clockwork Gears along Metrology Bridge
  const bridgeGearSpecs: ReadonlyArray<{
    readonly x: number;
    readonly y: number;
    readonly z: number;
    readonly scale: number;
    readonly ratio: number;
    readonly phase: number;
  }> = [
    { x: -2.2, y: 0.05, z: 0.34, scale: 0.86, ratio: 1.0, phase: 0.0 },
    { x: -1.52, y: 0.18, z: 0.36, scale: 1.05, ratio: -0.82, phase: 0.26 },
    { x: -0.86, y: 0.08, z: 0.35, scale: 0.78, ratio: 1.15, phase: 0.12 },
    { x: 0.86, y: 0.08, z: 0.35, scale: 0.78, ratio: -1.15, phase: 0.12 },
    { x: 1.52, y: 0.18, z: 0.36, scale: 1.05, ratio: 0.82, phase: 0.26 },
    { x: 2.2, y: 0.05, z: 0.34, scale: 0.86, ratio: -1.0, phase: 0.0 },
  ];
  for (const g of bridgeGearSpecs) {
    gearSlots.push({
      parent: metrologyGroup,
      localPos: new THREE.Vector3(g.x, g.y, g.z),
      localRot: new THREE.Euler(0, 0, 0),
      scale: g.scale,
      ratio: g.ratio,
      phaseOffset: g.phase,
      kind: 'bridge',
    });
  }

  // Central SHA-256 Convergence Escapement Chronometer Dial
  const escapementHub = new THREE.Group();
  escapementHub.position.set(0, 0.18, 0.18);
  metrologyGroup.add(escapementHub);

  const escapementHousing = new THREE.Mesh(
    reg.track(new THREE.CylinderGeometry(0.82, 0.88, 0.36, 36)),
    options.obsidianMat,
  );
  escapementHousing.rotation.x = Math.PI / 2;
  escapementHub.add(escapementHousing);

  const escapementBezel = new THREE.Mesh(
    reg.track(new THREE.TorusGeometry(0.84, 0.075, 16, 48)),
    options.goldMat,
  );
  escapementBezel.position.z = 0.18;
  escapementHub.add(escapementBezel);

  const dialTex = reg.track(createEscapementDialTexture());
  const dialMat = reg.track(
    new THREE.MeshStandardMaterial({
      map: dialTex,
      emissive: '#ffffff',
      emissiveMap: dialTex,
      emissiveIntensity: 0.28,
      roughness: 0.22,
      metalness: 0.18,
    }),
  );
  const dialFace = new THREE.Mesh(reg.track(new THREE.CircleGeometry(0.76, 36)), dialMat);
  dialFace.position.z = 0.195;
  escapementHub.add(dialFace);

  // Rotating SEC Convergence Halo Ring & 8 Vector-Clock Pips surrounding the Escapement Dial
  const secRingMat = reg.track(
    new THREE.MeshStandardMaterial({
      color: '#10b981',
      emissive: '#10b981',
      emissiveIntensity: 0.78,
      roughness: 0.18,
      metalness: 0.78,
    }),
  );
  const secOuterRing = new THREE.Mesh(
    reg.track(new THREE.TorusGeometry(1.06, 0.052, 14, 56)),
    secRingMat,
  );
  secOuterRing.position.z = 0.14;
  escapementHub.add(secOuterRing);

  const vcTickRing = new THREE.Group();
  vcTickRing.position.z = 0.23;
  escapementHub.add(vcTickRing);

  const tickPipGeo = reg.track(new THREE.BoxGeometry(0.055, 0.14, 0.05));
  const tickPips = new THREE.InstancedMesh(tickPipGeo, secRingMat, 8);
  const pipDummy = new THREE.Object3D();
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    pipDummy.position.set(Math.cos(a) * 0.64, Math.sin(a) * 0.64, 0);
    pipDummy.rotation.set(0, 0, a - Math.PI / 2);
    pipDummy.updateMatrix();
    tickPips.setMatrixAt(i, pipDummy.matrix);
  }
  tickPips.instanceMatrix.needsUpdate = true;
  vcTickRing.add(tickPips);

  // Central Rotating Escapement Needle Hand
  const dialHand = new THREE.Mesh(
    reg.track(new THREE.BoxGeometry(0.042, 0.62, 0.03)),
    options.goldMat,
  );
  dialHand.position.set(0, 0.16, 0.24);
  const dialHandPivot = new THREE.Group();
  dialHandPivot.add(dialHand);
  escapementHub.add(dialHandPivot);

  // Crowning Identical SHA-256 Seal Medallion atop Escapement
  const sealGroup = new THREE.Group();
  sealGroup.position.set(0, 1.24, 0.14);
  metrologyGroup.add(sealGroup);

  const sealPedestal = new THREE.Mesh(
    reg.track(new THREE.CylinderGeometry(0.1, 0.18, 0.34, 16)),
    options.goldMat,
  );
  sealPedestal.position.y = -0.24;
  sealGroup.add(sealPedestal);

  const sealCoreMat = reg.track(
    new THREE.MeshStandardMaterial({
      color: '#34d399',
      emissive: '#10b981',
      emissiveIntensity: 0.92,
      roughness: 0.14,
      metalness: 0.62,
    }),
  );
  const sealCrystal = new THREE.Mesh(
    reg.track(new THREE.OctahedronGeometry(0.32, 0)),
    sealCoreMat,
  );
  sealGroup.add(sealCrystal);

  const sealHaloRing = new THREE.Mesh(
    reg.track(new THREE.TorusGeometry(0.48, 0.044, 14, 44)),
    options.goldMat,
  );
  sealGroup.add(sealHaloRing);

  const sealLockWingGeo = reg.track(new THREE.TorusGeometry(0.62, 0.032, 10, 28, Math.PI * 0.58));
  const sealLeftWing = new THREE.Mesh(sealLockWingGeo, secRingMat);
  sealLeftWing.rotation.z = Math.PI * 0.71;
  const sealRightWing = new THREE.Mesh(sealLockWingGeo, secRingMat);
  sealRightWing.rotation.z = -Math.PI * 0.29;
  sealGroup.add(sealLeftWing, sealRightWing);

  // Twin Articulated Brass Vector-Clock Pendulum / Governor Arms (Outboard on Metrology Bridge)
  const bobGeo = reg.track(createPendulumBobGeometry());
  const bobBezelGeo = reg.track(new THREE.TorusGeometry(0.36, 0.044, 12, 32));
  const rodGeo = reg.track(new THREE.CylinderGeometry(0.028, 0.028, 1.54, 10));
  const forkGeo = reg.track(new THREE.TorusGeometry(0.17, 0.038, 10, 20));
  const phaseBeamGeo = reg.track(new THREE.CylinderGeometry(0.044, 0.044, 1.0, 10));
  phaseBeamGeo.rotateX(Math.PI / 2);

  const buildPendulumArm = (
    xOffset: number,
    sideSign: -1 | 1,
    accentHex: string,
  ): PendulumArmRig => {
    const pivotGroup = new THREE.Group();
    pivotGroup.position.set(xOffset, -0.06, 0.16);
    metrologyGroup.add(pivotGroup);

    // Jeweled brass pivot gimbal
    const pivotFork = new THREE.Mesh(forkGeo, options.goldMat);
    pivotGroup.add(pivotFork);

    const pivotPin = new THREE.Mesh(
      reg.track(new THREE.CylinderGeometry(0.065, 0.065, 0.26, 14)),
      options.obsidianMat,
    );
    pivotPin.rotation.x = Math.PI / 2;
    pivotGroup.add(pivotPin);

    // Twin parallel gridiron brass temperature-compensated pendulum rods
    for (const rx of [-0.075, 0.075] as const) {
      const rod = new THREE.Mesh(rodGeo, options.goldMat);
      rod.position.set(rx, -0.78, 0);
      pivotGroup.add(rod);
    }

    const crossCollar = new THREE.Mesh(
      reg.track(new THREE.BoxGeometry(0.24, 0.07, 0.09)),
      options.obsidianMat,
    );
    crossCollar.position.set(0, -0.82, 0);
    pivotGroup.add(crossCollar);

    // Heavy Sculpted Lenticular Brass Pendulum Bob Weight
    const bobY = -1.56;
    const bob = new THREE.Mesh(bobGeo, options.goldMat);
    bob.position.set(0, bobY, 0);
    bob.castShadow = cast;
    pivotGroup.add(bob);

    const bobBezel = new THREE.Mesh(bobBezelGeo, options.bronzeMat);
    bobBezel.position.set(0, bobY, 0);
    pivotGroup.add(bobBezel);

    // Optical Phase Crystal Core embedded in Pendulum Bob
    const bobCoreMat = reg.track(
      new THREE.MeshStandardMaterial({
        color: accentHex,
        emissive: accentHex,
        emissiveIntensity: 1.05,
        roughness: 0.14,
        metalness: 0.45,
      }),
    );
    const bobCore = new THREE.Mesh(
      reg.track(new THREE.OctahedronGeometry(0.21, 0)),
      bobCoreMat,
    );
    bobCore.position.set(0, bobY, 0.07);
    pivotGroup.add(bobCore);

    // Dynamic Optical Phase Beam connecting Pendulum Bob Crystal -> Escapement Hub
    const phaseBeamMat = reg.track(
      new THREE.MeshBasicMaterial({
        color: accentHex,
        transparent: true,
        opacity: 0.86,
        depthWrite: false,
      }),
    );
    const phaseBeamMesh = new THREE.Mesh(phaseBeamGeo, phaseBeamMat);
    phaseBeamMesh.userData.tvtIgnoreSightline = true;
    metrologyGroup.add(phaseBeamMesh);

    return {
      pivotGroup,
      bobCoreMat,
      bobLocalOffset: new THREE.Vector3(0, bobY, 0.07),
      phaseBeamMesh,
      phaseBeamMat,
      sideSign,
      baseAccent: new THREE.Color(accentHex),
    };
  };

  const pendulumA = buildPendulumArm(-3.16, -1, '#0284c7');
  const pendulumB = buildPendulumArm(3.16, 1, '#059669');

  // -------------------------------------------------------------------------
  // 5. Batched Counter-Rotating Brass Clockwork Gears (14 Gears in 1 InstancedMesh!)
  // -------------------------------------------------------------------------
  const spurGearGeo = reg.track(createHorologicalSpurGearGeometry());
  const clockworkGears = new THREE.InstancedMesh(spurGearGeo, gearMetalMat, gearSlots.length);
  clockworkGears.castShadow = cast;
  clockworkGears.userData.tvtHeroSubject = true;
  root.add(clockworkGears);

  const colGearGold = new THREE.Color('#e2b659');
  const colGearBronze = new THREE.Color('#b87c42');
  for (let i = 0; i < gearSlots.length; i++) {
    clockworkGears.setColorAt(i, i % 2 === 0 ? colGearGold : colGearBronze);
  }
  if (clockworkGears.instanceColor) clockworkGears.instanceColor.needsUpdate = true;

  // -------------------------------------------------------------------------
  // 6. Live Optical Weaving Arcs & 48 Batched Delta-Thread Packets (1 InstancedMesh!)
  // -------------------------------------------------------------------------
  const portalCenterWorld = new THREE.Vector3(bridgeCenterX, 2.9, -0.55);
  const shuttleAOrigin = new THREE.Vector3(-7.42, 2.55, 0.25);
  const shuttleBOrigin = new THREE.Vector3(7.65, 2.55, 0.25);

  const replicaAArcCurves: THREE.QuadraticBezierCurve3[] = [
    new THREE.QuadraticBezierCurve3(
      shuttleAOrigin.clone(),
      new THREE.Vector3(-3.8, 4.05, -0.25),
      portalCenterWorld.clone().add(new THREE.Vector3(-0.08, 0.16, 0.04)),
    ),
    new THREE.QuadraticBezierCurve3(
      shuttleAOrigin.clone().add(new THREE.Vector3(-0.1, -0.2, -0.95)),
      new THREE.Vector3(-3.9, 3.45, -1.1),
      portalCenterWorld.clone().add(new THREE.Vector3(-0.08, 0.0, -0.14)),
    ),
    new THREE.QuadraticBezierCurve3(
      shuttleAOrigin.clone().add(new THREE.Vector3(0.12, -0.18, 0.95)),
      new THREE.Vector3(-3.6, 3.25, 0.65),
      portalCenterWorld.clone().add(new THREE.Vector3(-0.08, -0.16, 0.14)),
    ),
  ];

  const replicaBArcCurves: THREE.QuadraticBezierCurve3[] = [
    new THREE.QuadraticBezierCurve3(
      shuttleBOrigin.clone(),
      new THREE.Vector3(4.1, 4.05, -0.25),
      portalCenterWorld.clone().add(new THREE.Vector3(0.08, 0.16, 0.04)),
    ),
    new THREE.QuadraticBezierCurve3(
      shuttleBOrigin.clone().add(new THREE.Vector3(0.1, -0.2, -0.95)),
      new THREE.Vector3(4.2, 3.45, -1.1),
      portalCenterWorld.clone().add(new THREE.Vector3(0.08, 0.0, -0.14)),
    ),
    new THREE.QuadraticBezierCurve3(
      shuttleBOrigin.clone().add(new THREE.Vector3(-0.12, -0.18, 0.95)),
      new THREE.Vector3(3.9, 3.25, 0.65),
      portalCenterWorld.clone().add(new THREE.Vector3(0.08, -0.16, 0.14)),
    ),
  ];

  const indigoArcMat = reg.track(
    new THREE.MeshBasicMaterial({
      color: '#0284c7',
      transparent: true,
      opacity: 0.64,
      depthWrite: false,
    }),
  );
  const emeraldArcMat = reg.track(
    new THREE.MeshBasicMaterial({
      color: '#059669',
      transparent: true,
      opacity: 0.64,
      depthWrite: false,
    }),
  );

  const deltaArcsGroup = new THREE.Group();
  deltaArcsGroup.userData.tvtIgnoreSightline = true;
  root.add(deltaArcsGroup);

  replicaAArcCurves.forEach((curve, idx) => {
    const r = idx === 0 ? 0.052 : 0.03;
    const mesh = new THREE.Mesh(
      reg.track(new THREE.TubeGeometry(curve, 36, r, 10, false)),
      indigoArcMat,
    );
    mesh.userData.tvtIgnoreSightline = true;
    deltaArcsGroup.add(mesh);
  });

  replicaBArcCurves.forEach((curve, idx) => {
    const r = idx === 0 ? 0.052 : 0.03;
    const mesh = new THREE.Mesh(
      reg.track(new THREE.TubeGeometry(curve, 36, r, 10, false)),
      emeraldArcMat,
    );
    mesh.userData.tvtIgnoreSightline = true;
    deltaArcsGroup.add(mesh);
  });

  // 48 Batched Luminous Optical Delta Packets (24 Replica-A Indigo/Cyan + 24 Replica-B Emerald/Gold)
  const PACKET_COUNT = 48;
  const packetGeo = reg.track(new THREE.OctahedronGeometry(0.175, 0));
  packetGeo.scale(1.48, 0.8, 0.8);
  const packetMat = reg.track(new THREE.MeshBasicMaterial({ color: '#ffffff' }));
  const packetInstanced = new THREE.InstancedMesh(packetGeo, packetMat, PACKET_COUNT);
  packetInstanced.userData.tvtIgnoreSightline = true;
  root.add(packetInstanced);

  // Emerald Convergence Crown Arch uniting both Shuttle Gantries through the Identical SHA-256 Seal
  const crownCurve = new THREE.QuadraticBezierCurve3(
    new THREE.Vector3(-7.95, 2.9, 0.25),
    new THREE.Vector3(bridgeCenterX, 6.42, -0.95),
    new THREE.Vector3(8.2, 2.9, 0.25),
  );
  const crownMat = reg.track(
    new THREE.MeshBasicMaterial({
      color: '#10b981',
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
    }),
  );
  const crownMesh = new THREE.Mesh(
    reg.track(new THREE.TubeGeometry(crownCurve, 56, 0.082, 12, false)),
    crownMat,
  );
  crownMesh.userData.tvtIgnoreSightline = true;
  root.add(crownMesh);

  // -------------------------------------------------------------------------
  // Pre-Allocated Scratch State (ZERO Per-Frame Allocations!)
  // -------------------------------------------------------------------------
  const scratchDummy = new THREE.Object3D();
  const scratchVecA = new THREE.Vector3();
  const scratchVecB = new THREE.Vector3();
  const scratchVecC = new THREE.Vector3();
  const scratchStreamPos = new THREE.Vector3();
  const scratchStreamNext = new THREE.Vector3();
  const scratchOrbitPos = new THREE.Vector3();
  const scratchFinalPos = new THREE.Vector3();
  const scratchQuat = new THREE.Quaternion();
  const scratchScale = new THREE.Vector3();
  const scratchMat4 = new THREE.Matrix4();
  const scratchLocalMat = new THREE.Matrix4();
  const scratchInvRoot = new THREE.Matrix4();
  const scratchCol = new THREE.Color();

  const colIndigoCyan = new THREE.Color('#0284c7');
  const colEmerald = new THREE.Color('#059669');
  const colBrightEmerald = new THREE.Color('#10b981');
  const colAmber = new THREE.Color('#f59e0b');
  const colCrimson = new THREE.Color('#dc2626');
  const colGoldAccent = new THREE.Color('#d97706');

  const queueCenterA = new THREE.Vector3(-7.85, 2.75, 0.25);
  const queueCenterB = new THREE.Vector3(8.1, 2.75, 0.25);
  const escapementHubLocal = new THREE.Vector3(0, 0.18, 0.24);

  let smoothLocalQueue = 0;
  let smoothDoorClosure = 0;
  let smoothCrown = 0;
  let smoothRingGlow = 0.58;
  let smoothPhaseSpread = 0.24;
  let smoothSealLock = 0.2;
  let smoothGearSpeed = 1.0;

  let shuttleAPhase = 0.35;
  let shuttleBPhase = 1.75;
  let gearPhase = 0;
  let doorGearAccum = 0;
  let packetPhase = 0;

  const scratchUnitZ = new THREE.Vector3(0, 0, 1);
  const scratchBeamDir = new THREE.Vector3();

  const orientBeamBetween = (
    beam: THREE.Mesh,
    fromPt: THREE.Vector3,
    toPt: THREE.Vector3,
    thicknessScale: number,
  ) => {
    scratchBeamDir.subVectors(toPt, fromPt);
    const dist = scratchBeamDir.length();
    if (dist < 1e-4) {
      beam.visible = false;
      return;
    }
    beam.visible = true;
    beam.position.copy(fromPt).add(toPt).multiplyScalar(0.5);
    scratchBeamDir.divideScalar(dist);
    beam.quaternion.setFromUnitVectors(scratchUnitZ, scratchBeamDir);
    beam.scale.set(thicknessScale, thicknessScale, dist);
  };

  const animateShuttle = (
    rig: WeavingShuttleRig,
    shuttlePhase: number,
    prevZ: number,
    elapsedSec: number,
    isDark: boolean,
    phaseOffset: number,
  ): number => {
    // Smooth reciprocating loom stroke biased slightly forward (+0.52) so both shuttles remain hero foreground stars!
    const strokeAmp = 1.62 * (1 - smoothSealLock * 0.72) * (1 - smoothLocalQueue * 0.22);
    const nextZ = 0.52 + Math.sin(shuttlePhase) * strokeAmp;
    const velocity = nextZ - prevZ;
    rig.shuttleGroup.position.z = nextZ;

    // Bobbin spool spins rapidly proportional to shuttle stroke velocity + continuous weave hum
    rig.bobbinMesh.rotation.y += Math.abs(velocity) * 2.8 + 0.08 * smoothGearSpeed;

    // Operation-stamp beacon rotates & pulses on weave stroke
    rig.beaconGimbal.rotation.y = elapsedSec * (1.8 + smoothRingGlow * 0.9) + phaseOffset;
    rig.beaconGimbal.rotation.x = Math.sin(elapsedSec * 2.2 + phaseOffset) * 0.45;
    rig.beaconCore.rotation.y = -elapsedSec * 2.4 + phaseOffset;
    const stampPulse = 0.88 + Math.sin(elapsedSec * 6.5 + phaseOffset) * 0.16;
    rig.beaconCore.scale.setScalar(stampPulse + smoothSealLock * 0.15);

    // Dynamic accent color: shifts amber on offline split, locks pure emerald on SHA-256 convergence
    scratchCol.copy(rig.secondaryAccent);
    if (smoothLocalQueue > 0.02) {
      scratchCol.lerp(colAmber, smoothLocalQueue * 0.72);
    }
    if (smoothSealLock > 0.02) {
      scratchCol.lerp(colBrightEmerald, smoothSealLock * 0.9);
    }
    rig.beaconMat.color.copy(scratchCol);
    rig.beaconMat.emissive.copy(scratchCol);
    rig.beaconMat.emissiveIntensity = (isDark ? 1.35 : 0.92) + smoothSealLock * 0.35;

    rig.filamentMat.color.copy(scratchCol);
    rig.filamentMat.emissive.copy(scratchCol);
    rig.filamentMat.emissiveIntensity = isDark ? 1.25 : 0.88;

    rig.railStripMat.color.copy(scratchCol);
    rig.railStripMat.emissive.copy(scratchCol);
    rig.railStripMat.emissiveIntensity = isDark ? 1.1 : 0.72;

    // Live Optical Weaving Laser Needle Beam aimed straight into the active DAG ribbon frontier!
    scratchVecA.copy(rig.shuttleGroup.position).add(rig.laserEmitterLocal);
    scratchVecB.set(
      rig.weaveTargetLocal.x,
      0.86 + Math.sin(elapsedSec * 3.1 + phaseOffset) * 0.24,
      nextZ * 0.72,
    );
    orientBeamBetween(rig.laserBeamMesh, scratchVecA, scratchVecB, 0.85 + smoothRingGlow * 0.3);
    rig.laserBeamMat.color.copy(scratchCol);
    rig.laserBeamMat.opacity = (isDark ? 0.84 : 0.68) * (0.75 + Math.sin(elapsedSec * 8 + phaseOffset) * 0.2);

    return nextZ;
  };

  let prevShuttleAZ = 0;
  let prevShuttleBZ = 0;

  const update = (
    dt: number,
    elapsedSec: number,
    targets: CollabChoreographyTargets,
    stateOpts: { readonly isDark: boolean; readonly converged: boolean; readonly healBurst: number },
  ) => {
    const safeDt = Math.max(0.0, Math.min(0.05, dt));
    const alpha = safeDt > 0 ? dampFactor(6.4, safeDt) : 0.45;
    const doorAlpha = safeDt > 0 ? dampFactor(9.5, safeDt) : 0.55;

    const prevDoorClosure = smoothDoorClosure;
    smoothLocalQueue += (targets.localQueueMode - smoothLocalQueue) * alpha;
    smoothDoorClosure += (targets.blastDoorClosure - smoothDoorClosure) * doorAlpha;
    smoothCrown += (targets.convergenceCrownStrength - smoothCrown) * alpha;
    smoothRingGlow += (targets.convergenceRingGlow - smoothRingGlow) * alpha;
    smoothPhaseSpread += (targets.pendulumPhaseSpread - smoothPhaseSpread) * alpha;
    smoothSealLock += (targets.sha256SealLock - smoothSealLock) * alpha;
    smoothGearSpeed += (targets.clockworkGearSpeed - smoothGearSpeed) * alpha;

    const step = Math.max(0.008, safeDt);
    shuttleAPhase = (shuttleAPhase + step * targets.shuttleATempo * 1.15) % (Math.PI * 200);
    shuttleBPhase = (shuttleBPhase + step * targets.shuttleBTempo * 1.15) % (Math.PI * 200);
    gearPhase = (gearPhase + step * smoothGearSpeed * 1.35) % (Math.PI * 200);
    doorGearAccum += (smoothDoorClosure - prevDoorClosure) * 8.5;
    packetPhase = (packetPhase + step * targets.deltaFlowRate * 0.54) % 1000;

    // 1. Animate Twin Autonomous Brass Weaving-Loom Shuttles
    prevShuttleAZ = animateShuttle(shuttleA, shuttleAPhase, prevShuttleAZ, elapsedSec, stateOpts.isDark, 0.0);
    prevShuttleBZ = animateShuttle(shuttleB, shuttleBPhase, prevShuttleBZ, elapsedSec, stateOpts.isDark, 1.85);

    // 2. Animate Mechanical Network-Partition Blast-Doors & Optical Bridge Surge
    const doorOffset = 1.68 - smoothDoorClosure * 1.03; // 1.68 (retracted into pockets) -> 0.65 (slammed flush!)
    leftDoorLeaf.position.x = -doorOffset;
    rightDoorLeaf.position.x = doorOffset;

    const alertShimmer = 0.82 + Math.sin(elapsedSec * 7.5) * 0.18;
    scratchCol.copy(colAmber).lerp(colCrimson, smoothDoorClosure * 0.42);
    chevronGlowMat.color.copy(scratchCol);
    chevronGlowMat.emissive.copy(scratchCol);
    chevronGlowMat.emissiveIntensity =
      (stateOpts.isDark ? 1.4 : 0.9) * (0.14 + smoothDoorClosure * 1.05) * alertShimmer;
    for (const fm of doorFaceMats) {
      fm.emissiveIntensity = (stateOpts.isDark ? 0.68 : 0.48) * (0.18 + smoothDoorClosure * 0.95);
    }

    // Lintel status bar shifts smoothly: Amber-Crimson (sealed) <-> Emerald-Cyan (open)
    scratchCol.copy(colBrightEmerald).lerp(colAmber, smoothDoorClosure);
    gateLampMat.color.copy(scratchCol);
    gateLampMat.emissive.copy(scratchCol);
    gateLampMat.emissiveIntensity = (stateOpts.isDark ? 1.3 : 0.88) * alertShimmer;

    // Center Optical Bridge Aperture Ring & Merge Surge Beam
    const portalOpen = Math.max(0, 1 - smoothDoorClosure * 1.15);
    opticalPortalRing.visible = portalOpen > 0.04;
    opticalPortalRing.rotation.z = elapsedSec * (0.9 + smoothRingGlow * 0.8);
    opticalPortalRing.scale.setScalar(0.85 + portalOpen * 0.22);
    scratchCol.copy(colIndigoCyan).lerp(colBrightEmerald, Math.max(smoothSealLock, smoothCrown));
    opticalPortalMat.color.copy(scratchCol);
    opticalPortalMat.emissive.copy(scratchCol);
    opticalPortalMat.emissiveIntensity = (stateOpts.isDark ? 1.35 : 0.92) * portalOpen;

    const activeBurst = Math.max(targets.autoHealBurstPulse, stateOpts.healBurst);
    const surgeStrength = portalOpen * Math.max(activeBurst, smoothCrown * 0.52);
    opticalSurgeBeam.visible = surgeStrength > 0.03;
    opticalSurgeBeamMat.opacity = Math.min(0.72, surgeStrength * 0.78);
    opticalSurgeBeam.scale.set(0.65 + surgeStrength * 0.6, 1.0, 0.65 + surgeStrength * 0.6);

    if (activeBurst > 0.02 && portalOpen > 0.2) {
      burstRing.visible = true;
      const expand = (elapsedSec * 1.25) % 1.0;
      burstRing.scale.setScalar(0.95 + expand * 3.1);
      burstRingMat.opacity = (1.0 - expand * 0.74) * 0.86 * Math.min(1, activeBurst * 1.35);
    } else {
      burstRing.visible = false;
      burstRingMat.opacity = 0;
    }

    // 3. Animate Synchronized Vector-Clock Pendulum Arms & SHA-256 Convergence Escapement
    // Out-of-phase in amber during offline divergence -> dead-lock harmonic emerald synchrony on convergence!
    const syncAngle = Math.sin(elapsedSec * 2.15) * (0.28 + (1 - smoothSealLock) * 0.08);
    const driftAngleA = Math.sin(elapsedSec * 2.85 + 0.4) * 0.45;
    const driftAngleB = Math.sin(elapsedSec * 1.78 + 2.35) * 0.45;

    const angleA = syncAngle + (driftAngleA - syncAngle) * smoothPhaseSpread;
    const angleB = syncAngle + (driftAngleB - syncAngle) * smoothPhaseSpread;

    pendulumA.pivotGroup.rotation.z = angleA;
    pendulumB.pivotGroup.rotation.z = angleB;

    const updatePendulumOptics = (arm: PendulumArmRig, angle: number) => {
      // Shift bob crystal & optical phase beam: Amber (out-of-phase drift) -> Emerald (harmonic lock)
      scratchCol.copy(arm.baseAccent);
      if (smoothPhaseSpread > 0.35) {
        const amberT = Math.min(1, (smoothPhaseSpread - 0.35) / 0.65);
        scratchCol.lerp(colAmber, amberT * 0.92);
      }
      if (smoothSealLock > 0.05) {
        scratchCol.lerp(colBrightEmerald, smoothSealLock * 0.95);
      }
      arm.bobCoreMat.color.copy(scratchCol);
      arm.bobCoreMat.emissive.copy(scratchCol);
      arm.bobCoreMat.emissiveIntensity = (stateOpts.isDark ? 1.4 : 0.95) + smoothSealLock * 0.35;

      // Compute pendulum bob position cleanly in metrologyGroup local frame (0 allocations!)
      const len = -arm.bobLocalOffset.y;
      scratchVecA.set(
        arm.pivotGroup.position.x + Math.sin(angle) * len,
        arm.pivotGroup.position.y - Math.cos(angle) * len,
        arm.pivotGroup.position.z + arm.bobLocalOffset.z,
      );
      orientBeamBetween(
        arm.phaseBeamMesh,
        scratchVecA,
        escapementHubLocal,
        0.85 + smoothSealLock * 0.45,
      );
      arm.phaseBeamMat.color.copy(scratchCol);
      arm.phaseBeamMat.opacity =
        (stateOpts.isDark ? 0.86 : 0.72) * (0.72 + smoothSealLock * 0.28);
    };

    updatePendulumOptics(pendulumA, angleA);
    updatePendulumOptics(pendulumB, angleB);

    // Central Escapement Dial Ring, Vector-Clock Pips & Crowning Identical SHA-256 Seal
    secOuterRing.rotation.z = elapsedSec * (0.45 + smoothRingGlow * 0.65);
    vcTickRing.rotation.z = -elapsedSec * (0.68 + smoothRingGlow * 0.55);
    dialHandPivot.rotation.z = -elapsedSec * (1.1 + smoothGearSpeed * 0.7);

    scratchCol.copy(colAmber).lerp(colBrightEmerald, Math.min(1, smoothRingGlow * 1.25));
    secRingMat.color.copy(scratchCol);
    secRingMat.emissive.copy(scratchCol);
    secRingMat.emissiveIntensity = (stateOpts.isDark ? 1.3 : 0.78) * (0.38 + smoothRingGlow * 0.9);

    sealGroup.position.y = 1.2 + smoothSealLock * 0.24 + Math.sin(elapsedSec * 2.2) * 0.04;
    sealCrystal.rotation.y = elapsedSec * (1.1 + smoothSealLock * 0.9);
    sealCrystal.rotation.x = Math.sin(elapsedSec * 1.5) * 0.25;
    sealHaloRing.rotation.y = -elapsedSec * 0.9;
    sealHaloRing.rotation.x = Math.PI * 0.14 + Math.sin(elapsedSec * 1.8) * 0.12;

    const sealScale = 0.84 + smoothSealLock * 0.34;
    sealCrystal.scale.setScalar(sealScale);
    sealLeftWing.rotation.y = (1 - smoothSealLock) * 0.65;
    sealRightWing.rotation.y = -(1 - smoothSealLock) * 0.65;

    sealCoreMat.color.copy(scratchCol);
    sealCoreMat.emissive.copy(scratchCol);
    sealCoreMat.emissiveIntensity = (stateOpts.isDark ? 1.45 : 0.88) * (0.42 + smoothSealLock * 0.98);

    // 4. Update All 14 Counter-Rotating Brass Clockwork Gears in 1 InstancedMesh (Zero GC!)
    root.updateMatrixWorld(true);
    scratchInvRoot.copy(root.matrixWorld).invert();

    for (let i = 0; i < gearSlots.length; i++) {
      const slot = gearSlots[i];
      let spin = gearPhase * slot.ratio + slot.phaseOffset;
      if (slot.kind === 'door') {
        spin = doorGearAccum * slot.ratio + gearPhase * 0.25 * slot.ratio + slot.phaseOffset;
      } else if (slot.kind === 'railA') {
        spin = shuttleAPhase * slot.ratio + slot.phaseOffset;
      } else if (slot.kind === 'railB') {
        spin = shuttleBPhase * slot.ratio + slot.phaseOffset;
      }

      scratchDummy.position.copy(slot.localPos);
      scratchDummy.rotation.set(slot.localRot.x, slot.localRot.y, slot.localRot.z + spin);
      scratchDummy.scale.setScalar(slot.scale);
      scratchDummy.updateMatrix();

      // Convert parent-local matrix into root-local matrix for single InstancedMesh
      scratchMat4.multiplyMatrices(slot.parent.matrixWorld, scratchDummy.matrix);
      scratchLocalMat.multiplyMatrices(scratchInvRoot, scratchMat4);
      scratchLocalMat.decompose(scratchVecC, scratchQuat, scratchScale);
      scratchDummy.position.copy(scratchVecC);
      scratchDummy.quaternion.copy(scratchQuat);
      scratchDummy.scale.copy(scratchScale);
      scratchDummy.updateMatrix();
      clockworkGears.setMatrixAt(i, scratchDummy.matrix);
    }
    clockworkGears.instanceMatrix.needsUpdate = true;

    // 5. Update 48 Batched Optical Delta-Thread Packets & Overhead Weaving Arcs
    const arcOpacity = (stateOpts.isDark ? 0.74 : 0.58) * (1 - smoothLocalQueue * 0.86);
    indigoArcMat.opacity = arcOpacity;
    emeraldArcMat.opacity = arcOpacity;

    const visiblePackets = Math.max(
      14,
      Math.round(PACKET_COUNT * Math.min(1, targets.deltaBurstDensity)),
    );

    for (let i = 0; i < PACKET_COUNT; i++) {
      const isReplicaA = i < 24;
      const localIdx = isReplicaA ? i : i - 24;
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

      const curve = isReplicaA ? replicaAArcCurves[laneIdx] : replicaBArcCurves[laneIdx];
      const u = (packetPhase + perLaneIdx / 8 + laneIdx * 0.19) % 1.0;
      curve.getPoint(u, scratchStreamPos);
      curve.getPoint(Math.min(0.999, u + 0.02), scratchStreamNext);

      // Local-first 0ms holding coil orbiting each shuttle gantry when Blast-Doors slam shut!
      const orbitAngle = elapsedSec * (isReplicaA ? 2.25 : -2.25) + (localIdx / 24) * Math.PI * 2;
      const orbitR = 0.86 + (laneIdx - 1) * 0.22;
      const qCenter = isReplicaA ? queueCenterA : queueCenterB;
      scratchOrbitPos.set(
        qCenter.x + Math.cos(orbitAngle) * orbitR * 0.72,
        qCenter.y + Math.sin(orbitAngle * 2.0 + laneIdx) * 0.24,
        qCenter.z + Math.sin(orbitAngle) * orbitR * 1.45,
      );

      scratchFinalPos.copy(scratchStreamPos).lerp(scratchOrbitPos, smoothLocalQueue);

      scratchDummy.position.copy(scratchFinalPos);
      if (smoothLocalQueue < 0.5) {
        scratchDummy.lookAt(scratchStreamNext);
      } else {
        scratchDummy.rotation.set(orbitAngle * 0.5, orbitAngle, 0);
      }
      const pulseScale = 0.9 + Math.sin(u * Math.PI) * 0.36;
      scratchDummy.scale.setScalar(pulseScale);
      scratchDummy.updateMatrix();
      packetInstanced.setMatrixAt(i, scratchDummy.matrix);

      const baseCol = isReplicaA ? colIndigoCyan : colGoldAccent;
      const mergeTint =
        smoothLocalQueue < 0.35
          ? Math.max(smoothCrown * 0.68, u > 0.74 ? ((u - 0.74) / 0.26) * 0.88 : 0)
          : 0;
      if (smoothLocalQueue > 0.55) {
        // Pure saturated local-holding colors (avoid muddy RGB mid-gray between blue and amber!)
        scratchCol.copy(isReplicaA ? colIndigoCyan : colAmber);
      } else {
        scratchCol.copy(baseCol).lerp(colEmerald, mergeTint);
      }
      packetInstanced.setColorAt(i, scratchCol);
    }
    packetInstanced.instanceMatrix.needsUpdate = true;
    if (packetInstanced.instanceColor) packetInstanced.instanceColor.needsUpdate = true;

    // 6. Emerald Convergence Crown Arch uniting both Shuttle Gantries
    crownMesh.visible = smoothCrown > 0.03;
    crownMat.opacity = smoothCrown * (stateOpts.isDark ? 0.86 : 0.78);
  };

  return {
    root,
    clickableActors: [shuttleA.gantryGroup, shuttleB.gantryGroup, gateGroup],
    metadata: {
      shuttleNames: ['Replica-A Indigo/Gold Shuttle', 'Replica-B Emerald/Brass Shuttle'],
      clockworkGearCount: gearSlots.length,
      deltaPacketCount: PACKET_COUNT,
      hasPartitionBlastDoors: true,
      hasVectorClockPendulums: true,
      hasSha256Seal: true,
    },
    update,
  };
}
