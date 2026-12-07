import React, { startTransition, useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import {
  ClusterConvergenceSnapshot,
  CrdtOperation,
  REPLICA_LABELS,
} from '../engines/crdtEngine';
import { Locale, WorkbenchCopy } from '../i18n/translations';
import { DualStudioPmremRig, StudioLightingTheme } from '../graphics/proceduralPmrem';
import {
  applyWorldSpaceBoxUvs,
  createBrushedMetalPbr,
  createOpticalDraftingDeckPbr,
  createTombstoneVaultSlatePbr,
  createWarmPorcelainTravertinePbr,
} from '../graphics/proceduralPbrFoundry';
import {
  createAirlockGateMaterial,
  createCausalLatticeBeamMaterial,
  createGossipMergeWaveMaterial,
  createSectionCutawayMaterial,
  createStudioCycloramaMaterial,
} from '../graphics/foundryShaders';
import { StudioStageRuntime, dampFactor } from '../graphics/studioStageRuntime';
import { createHorologicalLoomAutomata } from '../graphics/horologicalLoomAutomata';
import {
  COLLAB_PHASES,
  COLLAB_PHASE_ORDER,
  CollabActivityPhaseId,
  CollabDirectorState,
  advanceCollabDirector,
  createInitialCollabDirectorState,
  evaluateCollabChoreography,
  selectCollabPhase,
  toggleCollabAutoCycle,
} from '../engines/collabActivityDirector';
import {
  LOOM_TOUR_STOPS,
  LoomTourState,
  advanceLoomTour,
  createInitialLoomTourState,
  createTourCameraPose,
  evaluateLoomTourCamera,
  jumpToLoomTourStop,
  startLoomTour,
  stopLoomTour,
} from '../engines/loomGuidedTour';
import { LoomAudioFoleyEngine } from '../engines/loomAudioFoley';

export type CameraPreset = 'HERO' | 'SHUTTER_MACRO' | 'MERGE_BRIDGE' | 'TOP_DOWN';

interface ChronologyLoomStage3DProps {
  snapshot: ClusterConvergenceSnapshot;
  operations: CrdtOperation[];
  healPulseId: number;
  severPulseId: number;
  lightingTheme: StudioLightingTheme;
  cutawayEnabled: boolean;
  selectedOp: CrdtOperation | null;
  onSelectOp: (op: CrdtOperation | null) => void;
  onSelectReplica: (replicaId: string) => void;
  onTogglePartition: () => void;
  onToggleCutaway: () => void;
  collabPhase: CollabActivityPhaseId;
  onCollabPhaseChange: (phase: CollabActivityPhaseId, source: 'manual' | 'auto') => void;
  copy: WorkbenchCopy;
  locale: Locale;
  isPaused: boolean;
  onTogglePause: () => void;
  cameraResetSeq: number;
  onResetCamera: () => void;
  docsOpen?: boolean;
}

const LANE_Z: Record<string, number> = {
  SGN: -2.85,
  TYO: 0.0,
  SFO: 2.85,
};

const LANE_HEX: Record<string, string> = {
  SGN: '#1d4ed8',
  TYO: '#0f766e',
  SFO: '#b45309',
};

const CAMERA_PRESETS: Record<
  CameraPreset,
  { readonly pos: readonly [number, number, number]; readonly target: readonly [number, number, number] }
> = {
  HERO: { pos: [0.15, 7.3, 20.6], target: [0.15, 2.05, 0.25] },
  SHUTTER_MACRO: { pos: [2.1, 4.4, 9.8], target: [0.15, 3.05, -0.55] },
  MERGE_BRIDGE: { pos: [10.4, 4.75, 9.2], target: [4.2, 2.15, -0.15] },
  TOP_DOWN: { pos: [0.15, 21.0, 2.2], target: [0.15, 0.2, 0.2] },
};

const MAX_PRISM_INSTANCES = 96;
const MAX_TOMBSTONE_INSTANCES = 36;

function getPrismColor(op: CrdtOperation, out: THREE.Color): THREE.Color {
  if (op.kind === 'RgaDelete' || op.kind === 'SpatialRemove') {
    return out.set('#dc2626');
  }
  if (op.kind.startsWith('Spatial')) {
    return out.set('#4338ca');
  }
  if (op.replicaId === 'SGN') return out.set('#1d4ed8');
  if (op.replicaId === 'TYO') return out.set('#0f766e');
  return out.set('#d97706');
}

function createLanePlaqueTexture(
  code: string,
  subtitle: string,
  accentHex: string,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#faf8f3';
    ctx.fillRect(0, 0, 512, 128);
    ctx.fillStyle = accentHex;
    ctx.fillRect(0, 0, 20, 128);
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 4;
    ctx.strokeRect(2, 2, 508, 124);

    ctx.fillStyle = accentHex;
    ctx.font = '700 42px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillText(code, 38, 58);

    ctx.fillStyle = '#1e293b';
    ctx.font = '700 24px system-ui, -apple-system, sans-serif';
    ctx.fillText(subtitle.toUpperCase(), 38, 98);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

export const ChronologyLoomStage3D: React.FC<ChronologyLoomStage3DProps> = ({
  snapshot,
  operations,
  healPulseId,
  severPulseId,
  lightingTheme,
  cutawayEnabled,
  selectedOp,
  onSelectOp,
  onSelectReplica,
  onTogglePartition,
  onToggleCutaway,
  collabPhase,
  onCollabPhaseChange,
  copy,
  locale,
  isPaused,
  onTogglePause,
  cameraResetSeq,
  onResetCamera,
  docsOpen = false,
}) => {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const fpsPillRef = useRef<HTMLSpanElement | null>(null);
  const [preset, setPreset] = useState<CameraPreset>('HERO');
  const [webglUnavailable, setWebglUnavailable] = useState(false);
  const [zoomDisplay, setZoomDisplay] = useState(100);
  const [autoCycle, setAutoCycle] = useState(false);
  const [tourActive, setTourActive] = useState(false);
  const [tourStopIndex, setTourStopIndex] = useState<0 | 1 | 2 | 3>(0);
  const [soundEnabled, setSoundEnabled] = useState(false);

  const presetRef = useRef<CameraPreset>('HERO');
  const snapshotRef = useRef<ClusterConvergenceSnapshot>(snapshot);
  const opsRef = useRef<CrdtOperation[]>(operations);
  const lightingRef = useRef<StudioLightingTheme>(lightingTheme);
  const cutawayRef = useRef<boolean>(cutawayEnabled);
  const selectedOpRef = useRef<CrdtOperation | null>(selectedOp);
  const isPausedRef = useRef<boolean>(isPaused);
  const directorRef = useRef<CollabDirectorState>(createInitialCollabDirectorState(collabPhase, false));
  const tourRef = useRef<LoomTourState>(createInitialLoomTourState());
  const tourLastWallMsRef = useRef<number>(0);
  const cameraLiveRef = useRef<{
    pos: [number, number, number];
    target: [number, number, number];
  }>({
    pos: [...CAMERA_PRESETS.HERO.pos],
    target: [...CAMERA_PRESETS.HERO.target],
  });
  const audioRef = useRef<LoomAudioFoleyEngine | null>(null);
  if (!audioRef.current) {
    // Muted by default: creates ZERO AudioContext until user explicitly toggles Sound ON
    audioRef.current = new LoomAudioFoleyEngine({ attachGlobalListeners: true });
  }
  const prevTotalOpsRef = useRef<number>(snapshot.totalUniqueOps);
  const prevConvergedRef = useRef<boolean>(snapshot.converged);
  const ambientTickAccumRef = useRef<number>(0);

  const healBurstRef = useRef<number>(0);
  const severShockRef = useRef<number>(0.45);
  const aspectRef = useRef<number>(1.65);

  const callbacksRef = useRef({
    onSelectOp,
    onSelectReplica,
    onTogglePartition,
    onCollabPhaseChange,
  });
  callbacksRef.current = { onSelectOp, onSelectReplica, onTogglePartition, onCollabPhaseChange };

  const orbitRef = useRef({
    dragging: false,
    lastX: 0,
    lastY: 0,
    yawOffset: 0,
    pitchOffset: 0,
    zoomScale: 1.0,
  });

  const runtimeRef = useRef<StudioStageRuntime | null>(null);
  const syncSceneDataRef = useRef<(() => void) | null>(null);

  const cancelTourGracefully = () => {
    if (!tourRef.current.active) return;
    tourRef.current = stopLoomTour(tourRef.current);
    setTourActive(false);
  };

  useEffect(() => {
    return () => {
      audioRef.current?.dispose();
      audioRef.current = null;
    };
  }, []);

  useEffect(() => {
    audioRef.current?.setExternalModalPaused(docsOpen);
  }, [docsOpen]);

  useEffect(() => {
    presetRef.current = preset;
    orbitRef.current.yawOffset = 0;
    orbitRef.current.pitchOffset = 0;
    runtimeRef.current?.renderOnceImmediate();
  }, [preset]);

  useEffect(() => {
    isPausedRef.current = isPaused;
    if (!isPaused) {
      tourLastWallMsRef.current = performance.now();
    }
    runtimeRef.current?.setPaused(isPaused);
    audioRef.current?.setScenePaused(isPaused);
    if (isPaused && fpsPillRef.current) {
      fpsPillRef.current.textContent = 'PAUSED · 0.0ms';
    }
  }, [isPaused]);

  useEffect(() => {
    if (directorRef.current.phase !== collabPhase) {
      directorRef.current = selectCollabPhase(directorRef.current, collabPhase, {
        preserveAutoCycle: true,
      });
      runtimeRef.current?.renderOnceImmediate();
    }
    if (collabPhase === 'BIT_IDENTICAL') {
      audioRef.current?.playConvergenceChord();
    }
  }, [collabPhase]);

  const handleSelectPreset = (nextPreset: CameraPreset) => {
    cancelTourGracefully();
    setPreset(nextPreset);
  };

  const handleToggleTour = () => {
    if (tourRef.current.active) {
      cancelTourGracefully();
      runtimeRef.current?.renderOnceImmediate();
      return;
    }
    const startStop = LOOM_TOUR_STOPS[0];
    tourRef.current = startLoomTour(
      cameraLiveRef.current.pos,
      cameraLiveRef.current.target,
      0,
      tourRef.current.transitionSeq,
    );
    tourLastWallMsRef.current = performance.now();
    setTourActive(true);
    setTourStopIndex(0);
    setAutoCycle(false);
    directorRef.current = selectCollabPhase(directorRef.current, startStop.syncedPhase);
    startTransition(() => {
      onCollabPhaseChange(startStop.syncedPhase, 'auto');
    });
    audioRef.current?.playTourWaypointChime(0);
    runtimeRef.current?.renderOnceImmediate();
  };

  const handleJumpTourStop = (stopIdx: 0 | 1 | 2 | 3) => {
    const stop = LOOM_TOUR_STOPS[stopIdx];
    tourRef.current = jumpToLoomTourStop(
      tourRef.current,
      stopIdx,
      cameraLiveRef.current.pos,
      cameraLiveRef.current.target,
    );
    tourLastWallMsRef.current = performance.now();
    setTourActive(true);
    setTourStopIndex(stopIdx);
    setAutoCycle(false);
    directorRef.current = selectCollabPhase(directorRef.current, stop.syncedPhase);
    startTransition(() => {
      onCollabPhaseChange(stop.syncedPhase, 'auto');
    });
    audioRef.current?.playTourWaypointChime(stopIdx);
    runtimeRef.current?.renderOnceImmediate();
  };

  const handleToggleSound = () => {
    const engine = audioRef.current;
    if (!engine) return;
    const next = engine.toggle();
    setSoundEnabled(next);
    if (next) {
      engine.playKeystrokeClick('SGN', 0.8);
    }
  };

  const handleSelectCollabPhase = (nextPhase: CollabActivityPhaseId) => {
    directorRef.current = selectCollabPhase(directorRef.current, nextPhase);
    setAutoCycle(false);
    startTransition(() => {
      onCollabPhaseChange(nextPhase, 'manual');
    });
    if (nextPhase === 'OFFLINE_SPLIT') {
      audioRef.current?.playPartitionSever();
    } else if (nextPhase === 'CRDT_MERGE') {
      audioRef.current?.playPartitionHealShimmer();
    } else if (nextPhase === 'BIT_IDENTICAL') {
      audioRef.current?.playConvergenceChord();
    } else {
      audioRef.current?.playKeystrokeClick('TYO', 0.75);
    }
    runtimeRef.current?.renderOnceImmediate();
  };

  const handleToggleAutoCycle = () => {
    if (!directorRef.current.autoCycle) {
      cancelTourGracefully();
    }
    directorRef.current = toggleCollabAutoCycle(directorRef.current);
    setAutoCycle(directorRef.current.autoCycle);
    runtimeRef.current?.renderOnceImmediate();
  };

  useEffect(() => {
    if (cameraResetSeq > 0) {
      cancelTourGracefully();
      setPreset('HERO');
      presetRef.current = 'HERO';
      orbitRef.current.yawOffset = 0;
      orbitRef.current.pitchOffset = 0;
      orbitRef.current.zoomScale = 1.0;
      setZoomDisplay(100);
      runtimeRef.current?.renderOnceImmediate();
    }
  }, [cameraResetSeq]);

  useEffect(() => {
    if (snapshot.totalUniqueOps > prevTotalOpsRef.current) {
      const latest = operations[operations.length - 1];
      const hint =
        latest?.replicaId === 'TYO' || latest?.replicaId === 'SFO' ? latest.replicaId : 'SGN';
      audioRef.current?.playKeystrokeClick(hint, 0.85);
    }
    if (snapshot.converged && !prevConvergedRef.current) {
      audioRef.current?.playConvergenceChord();
    }
    prevTotalOpsRef.current = snapshot.totalUniqueOps;
    prevConvergedRef.current = snapshot.converged;

    snapshotRef.current = snapshot;
    opsRef.current = operations;
    lightingRef.current = lightingTheme;
    cutawayRef.current = cutawayEnabled;
    selectedOpRef.current = selectedOp;
    syncSceneDataRef.current?.();
  }, [snapshot, operations, lightingTheme, cutawayEnabled, selectedOp]);

  useEffect(() => {
    if (healPulseId > 0) {
      healBurstRef.current = 1.0;
      audioRef.current?.playPartitionHealShimmer();
      syncSceneDataRef.current?.();
    }
  }, [healPulseId]);

  useEffect(() => {
    if (severPulseId > 0) {
      severShockRef.current = 0.0;
      audioRef.current?.playPartitionSever();
      syncSceneDataRef.current?.();
    }
  }, [severPulseId]);

  const adjustZoom = (delta: number) => {
    cancelTourGracefully();
    const next = Math.max(0.65, Math.min(1.5, orbitRef.current.zoomScale + delta));
    orbitRef.current.zoomScale = next;
    setZoomDisplay(Math.round((1 / next) * 100));
    runtimeRef.current?.renderOnceImmediate();
  };

  useEffect(() => {
    const container = hostRef.current;
    if (!container) return;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(40, 1.65, 0.1, 160);
    const heroCenter = new THREE.Vector3(0.2, 1.3, 0.0);
    const heroRadius = 5.4;

    let runtime: StudioStageRuntime;
    try {
      runtime = new StudioStageRuntime({
        container,
        scene,
        camera,
        heroCenter,
        heroRadius,
        onPerfSample: (sample) => {
          if (fpsPillRef.current && fpsPillRef.current.textContent !== sample.label) {
            fpsPillRef.current.textContent = sample.label;
          }
        },
        onResize: (w, h) => {
          aspectRef.current = w / Math.max(1, h);
        },
      });
    } catch {
      setWebglUnavailable(true);
      return;
    }
    runtimeRef.current = runtime;
    const reg = runtime.registry;
    const isSw = runtime.renderTier === 'balanced-swiftshader';

    // Dual Pre-Baked PMREM IBL (ClinicalDaylightPMREM + ObsidianLabPMREM)
    const pmremRig = reg.track(new DualStudioPmremRig(runtime.renderer));
    pmremRig.applyTheme(scene, runtime.renderer, lightingRef.current);

    // 1. Studio Cyclorama Dome (Shader #5: StudioBackdropCycloramaGLSL)
    const cycloramaMat = reg.track(createStudioCycloramaMaterial());
    const cycloramaDome = new THREE.Mesh(
      reg.track(new THREE.SphereGeometry(58, 28, 18)),
      cycloramaMat,
    );
    cycloramaDome.userData.tvtIgnoreSightline = true;
    scene.add(cycloramaDome);

    // Architectural Studio Lighting (Zero PointLights on balanced-swiftshader per Rule 10!)
    const hemiLight = new THREE.HemisphereLight('#f8fbff', '#b9b2a4', 1.16);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight('#fffdf8', 2.1);
    keyLight.position.set(11, 17, 11);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(
      runtime.tierProfile.shadowMapSize,
      runtime.tierProfile.shadowMapSize,
    );
    keyLight.shadow.camera.near = 2;
    keyLight.shadow.camera.far = 42;
    keyLight.shadow.camera.left = -11;
    keyLight.shadow.camera.right = 11;
    keyLight.shadow.camera.top = 9;
    keyLight.shadow.camera.bottom = -9;
    keyLight.shadow.bias = -0.0005;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight('#bfd6f6', 0.85);
    rimLight.position.set(-12, 9, -10);
    scene.add(rimLight);

    // Procedural PBR Material Foundry (>= 26 distinct DataTextures!)
    const travertinePbr = createWarmPorcelainTravertinePbr({ registry: reg, repeatX: 2.4, repeatY: 1.5 });
    const titaniumPbr = createBrushedMetalPbr({ preset: 'brushed-titanium', registry: reg, repeatX: 2, repeatY: 1 });
    const bronzePbr = createBrushedMetalPbr({ preset: 'anodized-bronze', registry: reg, repeatX: 2, repeatY: 1 });
    const goldPbr = createBrushedMetalPbr({ preset: 'champagne-gold', registry: reg, repeatX: 1.5, repeatY: 1.5 });
    const obsidianPbr = createBrushedMetalPbr({ preset: 'anodized-obsidian', registry: reg, repeatX: 1.5, repeatY: 1.5 });
    const opticalDeckPbr = createOpticalDraftingDeckPbr({ registry: reg, repeatX: 4, repeatY: 2.2 });
    const vaultSlatePbr = createTombstoneVaultSlatePbr({ registry: reg, repeatX: 3, repeatY: 2 });

    const travertineMat = reg.track(
      new THREE.MeshStandardMaterial({
        map: travertinePbr.map,
        normalMap: travertinePbr.normalMap,
        normalScale: new THREE.Vector2(0.22, 0.22),
        roughnessMap: travertinePbr.roughnessMap,
        roughness: 0.62,
        metalness: 0.04,
      }),
    );

    const titaniumMat = reg.track(
      new THREE.MeshStandardMaterial({
        map: titaniumPbr.map,
        normalMap: titaniumPbr.normalMap,
        normalScale: new THREE.Vector2(0.2, 0.2),
        roughnessMap: titaniumPbr.roughnessMap,
        metalnessMap: titaniumPbr.metalnessMap,
        roughness: 0.34,
        metalness: 0.84,
      }),
    );

    const bronzeMat = reg.track(
      new THREE.MeshStandardMaterial({
        map: bronzePbr.map,
        normalMap: bronzePbr.normalMap,
        normalScale: new THREE.Vector2(0.22, 0.22),
        roughnessMap: bronzePbr.roughnessMap,
        metalnessMap: bronzePbr.metalnessMap,
        roughness: 0.36,
        metalness: 0.88,
      }),
    );

    const goldMat = reg.track(
      new THREE.MeshStandardMaterial({
        map: goldPbr.map,
        normalMap: goldPbr.normalMap,
        normalScale: new THREE.Vector2(0.18, 0.18),
        roughnessMap: goldPbr.roughnessMap,
        metalnessMap: goldPbr.metalnessMap,
        roughness: 0.22,
        metalness: 0.94,
      }),
    );

    const obsidianMat = reg.track(
      new THREE.MeshStandardMaterial({
        map: obsidianPbr.map,
        normalMap: obsidianPbr.normalMap,
        normalScale: new THREE.Vector2(0.2, 0.2),
        roughnessMap: obsidianPbr.roughnessMap,
        metalnessMap: obsidianPbr.metalnessMap,
        roughness: 0.3,
        metalness: 0.84,
      }),
    );

    const opticalDeckMat = reg.track(
      new THREE.MeshStandardMaterial({
        map: opticalDeckPbr.map,
        normalMap: opticalDeckPbr.normalMap,
        normalScale: new THREE.Vector2(0.24, 0.24),
        roughnessMap: opticalDeckPbr.roughnessMap,
        metalnessMap: opticalDeckPbr.metalnessMap,
        roughness: 0.34,
        metalness: 0.68,
      }),
    );

    const vaultSlateMat = reg.track(
      new THREE.MeshStandardMaterial({
        map: vaultSlatePbr.map,
        normalMap: vaultSlatePbr.normalMap,
        normalScale: new THREE.Vector2(0.24, 0.24),
        roughnessMap: vaultSlatePbr.roughnessMap,
        roughness: 0.54,
        metalness: 0.18,
      }),
    );

    // -----------------------------------------------------------------------
    // 2. Sculpted Precision Drafting Table & Recessed Tombstone Vault Chamber
    // -----------------------------------------------------------------------
    const tableGroup = new THREE.Group();
    tableGroup.userData.tvtHeroSubject = true;
    scene.add(tableGroup);

    const plinthGeo = applyWorldSpaceBoxUvs(reg.track(new THREE.BoxGeometry(17.4, 0.44, 10.6)), 0.24);
    const plinthMesh = new THREE.Mesh(plinthGeo, travertineMat);
    plinthMesh.position.set(0.1, -1.24, 0);
    plinthMesh.receiveShadow = true;
    tableGroup.add(plinthMesh);

    const vaultFloorGeo = applyWorldSpaceBoxUvs(reg.track(new THREE.BoxGeometry(9.8, 0.16, 5.6)), 0.35);
    const vaultFloor = new THREE.Mesh(vaultFloorGeo, vaultSlateMat);
    vaultFloor.position.set(-0.25, -0.94, 0);
    vaultFloor.receiveShadow = true;
    tableGroup.add(vaultFloor);

    // Glowing Stability-Horizon Sweeper Rail inside Tombstone Chamber
    const horizonBeamMat = reg.track(
      new THREE.MeshStandardMaterial({
        color: '#10b981',
        emissive: '#10b981',
        emissiveIntensity: 0.85,
        roughness: 0.2,
        metalness: 0.6,
      }),
    );
    const horizonBarMesh = new THREE.Mesh(
      reg.track(new THREE.BoxGeometry(0.18, 0.24, 5.1)),
      horizonBeamMat,
    );
    horizonBarMesh.position.set(-2.4, -0.74, 0);
    tableGroup.add(horizonBarMesh);

    // Batched Bronze Vault Ribs + Lane Stanchions (1 InstancedMesh -> low draw calls!)
    const ribMatDummy = new THREE.Object3D();
    const vaultRibGeo = reg.track(new THREE.BoxGeometry(0.12, 0.62, 5.1));
    const vaultRibs = new THREE.InstancedMesh(vaultRibGeo, bronzeMat, 4);
    for (let i = 0; i < 4; i++) {
      ribMatDummy.position.set(-3.4 + i * 2.1, -0.64, 0);
      ribMatDummy.rotation.set(0, 0, 0);
      ribMatDummy.scale.set(1, 1, 1);
      ribMatDummy.updateMatrix();
      vaultRibs.setMatrixAt(i, ribMatDummy.matrix);
    }
    vaultRibs.instanceMatrix.needsUpdate = true;
    tableGroup.add(vaultRibs);

    // Recessed Faceted Tombstone Crystals inside Vault Chamber (LatheGeometry, 1 InstancedMesh)
    const tombProfile = [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(0.2, 0.0),
      new THREE.Vector2(0.22, 0.12),
      new THREE.Vector2(0.16, 0.44),
      new THREE.Vector2(0.0, 0.56),
    ];
    const tombGeo = reg.track(new THREE.LatheGeometry(tombProfile, 12));
    tombGeo.computeVertexNormals();
    const tombMat = reg.track(
      new THREE.MeshStandardMaterial({
        color: '#ffffff',
        emissive: '#dc2626',
        emissiveIntensity: 0.28,
        roughness: 0.22,
        metalness: 0.52,
      }),
    );
    const tombInstanced = new THREE.InstancedMesh(tombGeo, tombMat, MAX_TOMBSTONE_INSTANCES);
    tombInstanced.count = 0;
    tableGroup.add(tombInstanced);

    // Optical Drafting Wings (left & right metrology aprons)
    const leftApronGeo = applyWorldSpaceBoxUvs(reg.track(new THREE.BoxGeometry(2.7, 0.28, 9.0)), 0.32);
    const leftApron = new THREE.Mesh(leftApronGeo, opticalDeckMat);
    leftApron.position.set(-6.55, -0.14, 0);
    leftApron.receiveShadow = true;
    tableGroup.add(leftApron);

    const rightApronGeo = applyWorldSpaceBoxUvs(reg.track(new THREE.BoxGeometry(3.2, 0.28, 9.0)), 0.32);
    const rightApron = new THREE.Mesh(rightApronGeo, opticalDeckMat);
    rightApron.position.set(6.35, -0.14, 0);
    rightApron.receiveShadow = true;
    tableGroup.add(rightApron);

    // Central Brushed-Titanium Drafting Shroud (Shader #3: SectionCutawayGLSL!)
    const cutawayMat = reg.track(createSectionCutawayMaterial());
    const deckShroudGeo = reg.track(new THREE.BoxGeometry(10.0, 0.24, 9.0, 4, 1, 4));
    const deckShroud = new THREE.Mesh(deckShroudGeo, cutawayMat);
    deckShroud.position.set(-0.2, -0.12, 0);
    deckShroud.receiveShadow = true;
    tableGroup.add(deckShroud);

    // Milled Perimeter Drafting Rails (batched 2 rails into 1 InstancedMesh)
    const railGeo = applyWorldSpaceBoxUvs(reg.track(new THREE.BoxGeometry(16.4, 0.34, 0.38)), 0.4);
    const perimeterRails = new THREE.InstancedMesh(railGeo, titaniumMat, 2);
    for (const [idx, z] of [
      [0, 4.66],
      [1, -4.66],
    ] as const) {
      ribMatDummy.position.set(0.1, -0.04, z);
      ribMatDummy.scale.set(1, 1, 1);
      ribMatDummy.updateMatrix();
      perimeterRails.setMatrixAt(idx, ribMatDummy.matrix);
    }
    perimeterRails.instanceMatrix.needsUpdate = true;
    perimeterRails.receiveShadow = true;
    tableGroup.add(perimeterRails);

    // Machined Champagne-Gold Corner Calipers + Origin Sockets (batched 1 InstancedMesh)
    const caliperGeo = reg.track(new THREE.CylinderGeometry(0.24, 0.3, 0.52, 24));
    const caliperInstanced = new THREE.InstancedMesh(caliperGeo, goldMat, 7);
    const caliperPositions: ReadonlyArray<readonly [number, number, number]> = [
      [-7.8, -0.02, -4.55],
      [8.0, -0.02, -4.55],
      [-7.8, -0.02, 4.55],
      [8.0, -0.02, 4.55],
      [-5.9, 0.28, LANE_Z.SGN],
      [-5.9, 0.28, LANE_Z.TYO],
      [-5.9, 0.28, LANE_Z.SFO],
    ];
    caliperPositions.forEach(([cx, cy, cz], idx) => {
      ribMatDummy.position.set(cx, cy, cz);
      ribMatDummy.scale.set(1, 1, 1);
      ribMatDummy.updateMatrix();
      caliperInstanced.setMatrixAt(idx, ribMatDummy.matrix);
    });
    caliperInstanced.instanceMatrix.needsUpdate = true;
    tableGroup.add(caliperInstanced);

    // -----------------------------------------------------------------------
    // 3. Sculpted 3-Lane Optical-Glass Chronology Loom (SGN / TYO / SFO)
    // -----------------------------------------------------------------------
    const loomGroup = new THREE.Group();
    loomGroup.userData.tvtHeroSubject = true;
    scene.add(loomGroup);

    // Origin Anchor Manifold Bar (0@ROOT)
    const originBar = new THREE.Mesh(
      reg.track(new THREE.CylinderGeometry(0.13, 0.13, 7.1, 24)),
      bronzeMat,
    );
    originBar.rotation.x = Math.PI / 2;
    originBar.position.set(-5.9, 0.44, 0);
    loomGroup.add(originBar);

    // Batched Lane Mounting Stanchions (12 flanges in 1 InstancedMesh)
    const stanchionGeo = reg.track(new THREE.CylinderGeometry(0.08, 0.13, 0.34, 16));
    const stanchionsInst = new THREE.InstancedMesh(stanchionGeo, bronzeMat, 12);
    let stIdx = 0;
    for (const rId of ['SGN', 'TYO', 'SFO'] as const) {
      for (const sx of [-5.2, -1.7, 1.8, 5.2]) {
        ribMatDummy.position.set(sx, 0.04, LANE_Z[rId]);
        ribMatDummy.scale.set(1, 1, 1);
        ribMatDummy.updateMatrix();
        stanchionsInst.setMatrixAt(stIdx++, ribMatDummy.matrix);
      }
    }
    stanchionsInst.instanceMatrix.needsUpdate = true;
    loomGroup.add(stanchionsInst);

    const laneBeamMats: Record<string, THREE.ShaderMaterial> = {};
    const cursorBeacons: Record<string, THREE.Group> = {};
    const monoliths: Record<
      string,
      {
        crystal: THREE.Mesh;
        crystalMat: THREE.MeshStandardMaterial;
        outerRing: THREE.Mesh;
        innerRing: THREE.Mesh;
        ringMat: THREE.MeshStandardMaterial;
      }
    > = {};
    const clickableMonoliths: THREE.Object3D[] = [];

    // Sculpted Swiss Optical-Crystal State-Root Monolith Lathe (32 segments, silky silhouette)
    const spirePoints = [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(0.56, 0.0),
      new THREE.Vector2(0.6, 0.22),
      new THREE.Vector2(0.46, 0.4),
      new THREE.Vector2(0.42, 1.15),
      new THREE.Vector2(0.48, 1.32),
      new THREE.Vector2(0.41, 1.48),
      new THREE.Vector2(0.39, 2.25),
      new THREE.Vector2(0.48, 2.46),
      new THREE.Vector2(0.24, 2.82),
      new THREE.Vector2(0.0, 3.06),
    ];
    const monolithLatheGeo = reg.track(new THREE.LatheGeometry(spirePoints, 32));
    monolithLatheGeo.computeVertexNormals();

    // High-craft Swiss horology concentric astrolabe gimbal rings
    const outerGimbalGeo = reg.track(new THREE.TorusGeometry(0.84, 0.044, 18, 64));
    const innerGimbalGeo = reg.track(new THREE.TorusGeometry(0.62, 0.03, 16, 56));
    const cursorHeadGeo = reg.track(new THREE.ConeGeometry(0.15, 0.44, 16));
    const cursorRingGeo = reg.track(new THREE.TorusGeometry(0.24, 0.025, 12, 28));
    const pedGeo = reg.track(new THREE.CylinderGeometry(0.76, 0.86, 0.34, 32));
    const collarGeo = reg.track(new THREE.CylinderGeometry(0.64, 0.72, 0.12, 32));

    for (const rId of ['SGN', 'TYO', 'SFO'] as const) {
      const z = LANE_Z[rId];
      const accent = LANE_HEX[rId];

      const cradle = new THREE.Mesh(
        applyWorldSpaceBoxUvs(reg.track(new THREE.BoxGeometry(11.6, 0.12, 1.08)), 0.5),
        titaniumMat,
      );
      cradle.position.set(-0.05, 0.08, z);
      cradle.receiveShadow = true;
      cradle.castShadow = true;
      loomGroup.add(cradle);

      // Optical-Glass Waveguide Conduit (Shader #4: CausalLatticeBeamGLSL!)
      const beamMat = reg.track(createCausalLatticeBeamMaterial(accent));
      const beamStrip = new THREE.Mesh(
        reg.track(new THREE.PlaneGeometry(11.3, 0.88, 1, 1)),
        beamMat,
      );
      beamStrip.rotation.x = -Math.PI / 2;
      beamStrip.position.set(-0.05, 0.165, z);
      beamStrip.userData.tvtIgnoreSightline = true;
      loomGroup.add(beamStrip);
      laneBeamMats[rId] = beamMat;

      // Lane Identification Plaque on left optical wing (unobstructed Rule 13)
      const plaqueTex = reg.track(createLanePlaqueTexture(rId, REPLICA_LABELS[rId] ?? rId, accent));
      const plaqueMat = reg.track(
        new THREE.MeshStandardMaterial({
          map: plaqueTex,
          roughness: 0.36,
          metalness: 0.1,
        }),
      );
      const plaque = new THREE.Mesh(reg.track(new THREE.BoxGeometry(1.62, 0.07, 0.48)), plaqueMat);
      plaque.position.set(-6.78, 0.05, z);
      loomGroup.add(plaque);

      // Live Multiplayer Cursor Beacon gliding along active frontier
      const cursorGroup = new THREE.Group();
      const cursorMat = reg.track(
        new THREE.MeshStandardMaterial({
          color: accent,
          emissive: accent,
          emissiveIntensity: 0.62,
          roughness: 0.2,
          metalness: 0.48,
        }),
      );
      const cursorCone = new THREE.Mesh(cursorHeadGeo, cursorMat);
      cursorCone.rotation.x = Math.PI;
      cursorCone.position.y = 0.64;
      const cursorRing = new THREE.Mesh(cursorRingGeo, goldMat);
      cursorRing.rotation.x = Math.PI / 2;
      cursorRing.position.y = 0.22;
      cursorGroup.add(cursorCone, cursorRing);
      cursorGroup.position.set(1.6, 0.0, z);
      loomGroup.add(cursorGroup);
      cursorBeacons[rId] = cursorGroup;

      // Sculpted Crystalline State-Root Monolith at Lane Head
      const ped = new THREE.Mesh(pedGeo, obsidianMat);
      ped.position.set(6.15, 0.17, z);
      ped.castShadow = true;
      ped.receiveShadow = true;
      loomGroup.add(ped);

      const collar = new THREE.Mesh(collarGeo, goldMat);
      collar.position.set(6.15, 0.38, z);
      loomGroup.add(collar);

      const crystalMat = reg.track(
        new THREE.MeshStandardMaterial({
          color: accent,
          emissive: accent,
          emissiveIntensity: 0.24,
          roughness: 0.14,
          metalness: 0.4,
        }),
      );
      const crystal = new THREE.Mesh(monolithLatheGeo, crystalMat);
      crystal.position.set(6.15, 0.42, z);
      crystal.castShadow = true;
      crystal.userData = { replicaId: rId, tvtHeroSubject: true };
      loomGroup.add(crystal);
      clickableMonoliths.push(crystal);

      const ringMat = reg.track(
        new THREE.MeshStandardMaterial({
          color: '#059669',
          emissive: '#059669',
          emissiveIntensity: 0.45,
          roughness: 0.18,
          metalness: 0.86,
        }),
      );
      const outerRing = new THREE.Mesh(outerGimbalGeo, ringMat);
      outerRing.rotation.x = Math.PI / 2;
      outerRing.position.set(6.15, 2.38, z);
      loomGroup.add(outerRing);

      const innerRing = new THREE.Mesh(innerGimbalGeo, goldMat);
      innerRing.rotation.x = Math.PI / 2;
      innerRing.position.set(6.15, 2.38, z);
      loomGroup.add(innerRing);

      monoliths[rId] = { crystal, crystalMat, outerRing, innerRing, ringMat };
    }

    // -----------------------------------------------------------------------
    // 4. 1 InstancedMesh Sculpted Faceted Crystal HLC Prisms + 1 LineSegments Braids
    // -----------------------------------------------------------------------
    // Faceted architectural diamond-crystal prism profile (NOT spherical lollipop balls!)
    const prismProfile = [
      new THREE.Vector2(0.0, -0.3),
      new THREE.Vector2(0.14, -0.18),
      new THREE.Vector2(0.24, -0.05),
      new THREE.Vector2(0.24, 0.06),
      new THREE.Vector2(0.18, 0.18),
      new THREE.Vector2(0.1, 0.27),
      new THREE.Vector2(0.0, 0.34),
    ];
    const prismGeo = reg.track(new THREE.LatheGeometry(prismProfile, 12));
    prismGeo.computeVertexNormals();
    const prismMat = reg.track(
      new THREE.MeshStandardMaterial({
        color: '#ffffff',
        roughness: 0.18,
        metalness: 0.48,
      }),
    );
    const prismInstanced = new THREE.InstancedMesh(prismGeo, prismMat, MAX_PRISM_INSTANCES);
    prismInstanced.castShadow = !isSw;
    prismInstanced.userData.tvtHeroSubject = true;
    loomGroup.add(prismInstanced);

    // Contact-grounding brass stems (1 InstancedMesh)
    const stemGeo = reg.track(new THREE.CylinderGeometry(0.024, 0.036, 1.0, 10));
    const stemInstanced = new THREE.InstancedMesh(stemGeo, bronzeMat, MAX_PRISM_INSTANCES);
    loomGroup.add(stemInstanced);

    // 1 LineSegments Causal Braids
    const braidsGeo = reg.track(new THREE.BufferGeometry());
    const braidsMat = reg.track(
      new THREE.LineBasicMaterial({
        vertexColors: true,
        transparent: true,
        opacity: 0.84,
      }),
    );
    const causalBraids = new THREE.LineSegments(braidsGeo, braidsMat);
    loomGroup.add(causalBraids);

    // Rotating Selection Reticle Halo
    const selectionHalo = new THREE.Mesh(
      reg.track(new THREE.TorusGeometry(0.38, 0.036, 14, 36)),
      goldMat,
    );
    selectionHalo.visible = false;
    loomGroup.add(selectionHalo);

    // -----------------------------------------------------------------------
    // 5. Sleek Frosted Vermilion AirlockGateShockwaveGLSL Partition Shutters (Shader #1)
    // -----------------------------------------------------------------------
    const airlockMat = reg.track(createAirlockGateMaterial());
    const shutterAssemblies: Array<{ group: THREE.Group; blade: THREE.Mesh }> = [];
    const clickableShutters: THREE.Object3D[] = [];

    for (const zPos of [-1.425, 1.425] as const) {
      const shGroup = new THREE.Group();
      shGroup.position.set(-0.05, 1.04, zPos);

      const topRail = new THREE.Mesh(
        reg.track(new THREE.BoxGeometry(11.6, 0.08, 0.12)),
        bronzeMat,
      );
      topRail.position.y = 0.86;
      const botRail = new THREE.Mesh(
        reg.track(new THREE.BoxGeometry(11.6, 0.07, 0.12)),
        bronzeMat,
      );
      botRail.position.y = -0.86;

      const leftPillar = new THREE.Mesh(
        reg.track(new THREE.BoxGeometry(0.12, 1.76, 0.14)),
        obsidianMat,
      );
      leftPillar.position.x = -5.75;
      const rightPillar = new THREE.Mesh(
        reg.track(new THREE.BoxGeometry(0.12, 1.76, 0.14)),
        obsidianMat,
      );
      rightPillar.position.x = 5.75;

      const blade = new THREE.Mesh(reg.track(new THREE.PlaneGeometry(11.38, 1.64, 1, 1)), airlockMat);
      blade.userData = { isPartitionShutter: true, tvtIgnoreSightline: true };
      topRail.userData = { isPartitionShutter: true, tvtIgnoreSightline: true };
      botRail.userData = { isPartitionShutter: true, tvtIgnoreSightline: true };
      leftPillar.userData = { isPartitionShutter: true, tvtIgnoreSightline: true };
      rightPillar.userData = { isPartitionShutter: true, tvtIgnoreSightline: true };

      shGroup.add(topRail, botRail, leftPillar, rightPillar, blade);
      scene.add(shGroup);
      shutterAssemblies.push({ group: shGroup, blade });
      clickableShutters.push(blade, topRail);
    }

    // -----------------------------------------------------------------------
    // 6. Luminous Emerald Gossip Anti-Entropy Convergence Arch & Merge Wave (Shader #2)
    // -----------------------------------------------------------------------
    const gossipArchMat = reg.track(createGossipMergeWaveMaterial(false));
    const gossipDiskMat = reg.track(createGossipMergeWaveMaterial(true));
    const gossipGroup = new THREE.Group();
    scene.add(gossipGroup);

    const archPairs: ReadonlyArray<readonly [string, string, number, number]> = [
      ['SGN', 'TYO', 4.15, 0.078],
      ['TYO', 'SFO', 4.15, 0.078],
      ['SGN', 'SFO', 5.5, 0.095],
    ];
    for (const [fromId, toId, apexY, radius] of archPairs) {
      const p0 = new THREE.Vector3(6.15, 2.75, LANE_Z[fromId]);
      const p2 = new THREE.Vector3(6.15, 2.75, LANE_Z[toId]);
      const mid = new THREE.Vector3(5.35, apexY, (LANE_Z[fromId] + LANE_Z[toId]) * 0.5);
      const curve = new THREE.QuadraticBezierCurve3(p0, mid, p2);
      const tubeGeo = reg.track(new THREE.TubeGeometry(curve, 48, radius, 14, false));
      const archMesh = new THREE.Mesh(tubeGeo, gossipArchMat);
      archMesh.userData.tvtIgnoreSightline = true;
      gossipGroup.add(archMesh);
    }

    const mergeDisk = new THREE.Mesh(
      reg.track(new THREE.CircleGeometry(7.0, 56)),
      gossipDiskMat,
    );
    mergeDisk.rotation.x = -Math.PI / 2;
    mergeDisk.position.set(0.2, 0.07, 0);
    mergeDisk.userData.tvtIgnoreSightline = true;
    gossipGroup.add(mergeDisk);

    // -----------------------------------------------------------------------
    // 7. Horological Jacquard Chronology-Loom Automata:
    //    Twin Brass Weaving Shuttles, Partition Blast-Doors & Vector-Clock Pendulums
    // -----------------------------------------------------------------------
    const loomAutomata = createHorologicalLoomAutomata({
      registry: reg,
      isSoftware: isSw,
      titaniumMat,
      bronzeMat,
      goldMat,
      obsidianMat,
    });
    scene.add(loomAutomata.root);

    // -----------------------------------------------------------------------
    // Data Sync (Outside rAF — Zero Per-Frame Allocations!)
    // -----------------------------------------------------------------------
    let activeOps: CrdtOperation[] = [];
    const scratchDummy = new THREE.Object3D();
    const scratchColor = new THREE.Color();
    const scratchMid = new THREE.Vector3();
    const scratchPt = new THREE.Vector3();
    const scratchCurve = new THREE.QuadraticBezierCurve3();

    const syncSceneData = () => {
      const snap = snapshotRef.current;
      const allOps = opsRef.current;
      const theme = lightingRef.current;
      const isDark = theme === 'obsidian';

      const envChanged = pmremRig.applyTheme(scene, runtime.renderer, theme);

      if (isDark) {
        (cycloramaMat.uniforms.uZenithColor.value as THREE.Color).set('#070d1c');
        (cycloramaMat.uniforms.uHorizonColor.value as THREE.Color).set('#121f38');
        (cycloramaMat.uniforms.uGroundColor.value as THREE.Color).set('#060912');
        (cycloramaMat.uniforms.uAccentHaloColor.value as THREE.Color).set('#38bdf8');
        cycloramaMat.uniforms.uHaloStrength.value = 0.22;
        hemiLight.color.set('#b7d3ff');
        hemiLight.groundColor.set('#0f172a');
        hemiLight.intensity = 0.88;
        keyLight.color.set('#e2f0ff');
        keyLight.intensity = 2.15;
        rimLight.color.set('#34d399');
        rimLight.intensity = 1.18;
        (cutawayMat.uniforms.uBaseColor.value as THREE.Color).set('#1e293b');
        (cutawayMat.uniforms.uAmbientColor.value as THREE.Color).set('#334155');
        airlockMat.uniforms.uDarkMode.value = 1.0;
      } else {
        (cycloramaMat.uniforms.uZenithColor.value as THREE.Color).set('#d5e1f0');
        (cycloramaMat.uniforms.uHorizonColor.value as THREE.Color).set('#f1ede3');
        (cycloramaMat.uniforms.uGroundColor.value as THREE.Color).set('#e3ded4');
        (cycloramaMat.uniforms.uAccentHaloColor.value as THREE.Color).set('#ffffff');
        cycloramaMat.uniforms.uHaloStrength.value = 0.16;
        hemiLight.color.set('#ffffff');
        hemiLight.groundColor.set('#c4bdb0');
        hemiLight.intensity = 1.18;
        keyLight.color.set('#fffcf4');
        keyLight.intensity = 2.08;
        rimLight.color.set('#b8d1f2');
        rimLight.intensity = 0.84;
        (cutawayMat.uniforms.uBaseColor.value as THREE.Color).set('#e1e6ee');
        (cutawayMat.uniforms.uAmbientColor.value as THREE.Color).set('#c7d3e3');
        airlockMat.uniforms.uDarkMode.value = 0.0;
      }

      if (envChanged) {
        runtime.invalidateShadows();
      }

      activeOps = allOps.slice(-MAX_PRISM_INSTANCES);
      const minL = activeOps.length > 0 ? activeOps[0].lamport : 1;
      const maxL =
        activeOps.length > 0 ? Math.max(activeOps[activeOps.length - 1].lamport, minL + 1) : 2;
      const posById = new Map<string, THREE.Vector3>();

      for (let i = 0; i < activeOps.length; i++) {
        const op = activeOps[i];
        const t = (op.lamport - minL) / (maxL - minL);
        const x = -5.1 + t * 9.7 + ((i % 3) - 1) * 0.09;
        const laneZ = LANE_Z[op.replicaId] ?? 0;
        const zOff = op.kind.startsWith('Spatial')
          ? 0.24
          : -0.22 + ((op.lamport % 3) - 1) * 0.14;
        const y = op.kind.startsWith('Spatial')
          ? 2.08
          : op.kind === 'RgaDelete'
            ? 0.72
            : 1.16 + (op.lamport % 3) * 0.18;

        const pos = new THREE.Vector3(x, y, laneZ + zOff);
        posById.set(op.opId, pos);

        const isSelected = selectedOpRef.current?.opId === op.opId;
        const scale = isSelected ? 1.44 : op.kind.startsWith('Spatial') ? 1.24 : 1.0;
        scratchDummy.position.copy(pos);
        scratchDummy.rotation.set(0, i * 0.45, 0);
        scratchDummy.scale.setScalar(scale);
        scratchDummy.updateMatrix();
        prismInstanced.setMatrixAt(i, scratchDummy.matrix);
        prismInstanced.setColorAt(i, getPrismColor(op, scratchColor));

        const stemH = Math.max(0.2, y - 0.36);
        scratchDummy.position.set(pos.x, 0.14 + stemH * 0.5, pos.z);
        scratchDummy.rotation.set(0, 0, 0);
        scratchDummy.scale.set(1, stemH, 1);
        scratchDummy.updateMatrix();
        stemInstanced.setMatrixAt(i, scratchDummy.matrix);
      }

      prismInstanced.count = activeOps.length;
      prismInstanced.instanceMatrix.needsUpdate = true;
      if (prismInstanced.instanceColor) prismInstanced.instanceColor.needsUpdate = true;
      stemInstanced.count = activeOps.length;
      stemInstanced.instanceMatrix.needsUpdate = true;

      const selPos = selectedOpRef.current ? posById.get(selectedOpRef.current.opId) : undefined;
      if (selPos) {
        selectionHalo.visible = true;
        selectionHalo.position.copy(selPos);
      } else {
        selectionHalo.visible = false;
      }

      const lineVerts: number[] = [];
      const lineCols: number[] = [];
      const segmentsPerArc = 8;
      const colStart = new THREE.Color();
      const colEnd = new THREE.Color();

      for (const op of activeOps) {
        const toPos = posById.get(op.opId);
        if (!toPos) continue;
        getPrismColor(op, colEnd);
        for (const pId of op.parentOpIds) {
          const fromPos = posById.get(pId);
          if (!fromPos) continue;
          colStart.set(snap.converged ? '#059669' : '#3b82f6');
          scratchMid.copy(fromPos).lerp(toPos, 0.5);
          scratchMid.y += 0.38;
          scratchCurve.v0.copy(fromPos);
          scratchCurve.v1.copy(scratchMid);
          scratchCurve.v2.copy(toPos);

          let prevX = fromPos.x;
          let prevY = fromPos.y;
          let prevZ = fromPos.z;
          for (let s = 1; s <= segmentsPerArc; s++) {
            const u = s / segmentsPerArc;
            scratchCurve.getPoint(u, scratchPt);
            lineVerts.push(prevX, prevY, prevZ, scratchPt.x, scratchPt.y, scratchPt.z);
            lineCols.push(colStart.r, colStart.g, colStart.b, colEnd.r, colEnd.g, colEnd.b);
            prevX = scratchPt.x;
            prevY = scratchPt.y;
            prevZ = scratchPt.z;
          }
        }
      }

      braidsGeo.setAttribute('position', new THREE.Float32BufferAttribute(lineVerts, 3));
      braidsGeo.setAttribute('color', new THREE.Float32BufferAttribute(lineCols, 3));
      braidsGeo.computeBoundingSphere();

      // Recessed Tombstone Vault Chamber Prisms (27 visible bays inside vault!)
      const activeTombCount = Math.max(
        snap.replicas.SGN.rgaTombstones,
        snap.replicas.TYO.rgaTombstones,
        snap.replicas.SFO.rgaTombstones,
      );
      const totalTombs = 27;
      for (let i = 0; i < totalTombs; i++) {
        const col = i % 9;
        const row = Math.floor(i / 9);
        const tx = -3.9 + col * 0.94;
        const tz = -1.45 + row * 1.45;
        const isLiveTomb = i < Math.max(6, activeTombCount * 4);
        scratchDummy.position.set(tx, -0.84, tz);
        scratchDummy.rotation.set(0, i * 0.38, 0);
        scratchDummy.scale.set(1, isLiveTomb ? 1.18 : 0.58, 1);
        scratchDummy.updateMatrix();
        tombInstanced.setMatrixAt(i, scratchDummy.matrix);
        scratchColor.set(isLiveTomb ? '#ef4444' : '#38bdf8');
        tombInstanced.setColorAt(i, scratchColor);
      }
      tombInstanced.count = totalTombs;
      tombInstanced.instanceMatrix.needsUpdate = true;
      if (tombInstanced.instanceColor) tombInstanced.instanceColor.needsUpdate = true;

      const horizonNorm = Math.min(1, snap.stabilityHorizon / Math.max(12, maxL));
      horizonBarMesh.position.x = -4.0 + horizonNorm * 7.6;

      (['SGN', 'TYO', 'SFO'] as const).forEach((rId) => {
        const rep = snap.replicas[rId];
        const frac = Math.min(0.92, Math.max(0.18, rep.appliedOpCount / Math.max(24, snap.totalUniqueOps)));
        cursorBeacons[rId].position.x = -5.1 + frac * 9.8;
        laneBeamMats[rId].uniforms.uCursorU.value = frac;
        laneBeamMats[rId].uniforms.uPartitioned.value = snap.partitioned ? 1.0 : 0.0;
        laneBeamMats[rId].uniforms.uConverged.value = snap.converged ? 1.0 : 0.0;
      });

      runtime.renderOnceImmediate();
    };

    syncSceneDataRef.current = syncSceneData;
    syncSceneData();

    // Pointer Orbit, Direct 3D Click-to-Mutate & Rule 12 Modifier-Gated Wheel
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let downX = 0;
    let downY = 0;
    const domEl = runtime.renderer.domElement;

    const onPointerDown = (ev: PointerEvent) => {
      orbitRef.current.dragging = true;
      orbitRef.current.lastX = ev.clientX;
      orbitRef.current.lastY = ev.clientY;
      downX = ev.clientX;
      downY = ev.clientY;
    };

    const onPointerMove = (ev: PointerEvent) => {
      if (!orbitRef.current.dragging) return;
      const dx = ev.clientX - orbitRef.current.lastX;
      const dy = ev.clientY - orbitRef.current.lastY;
      orbitRef.current.lastX = ev.clientX;
      orbitRef.current.lastY = ev.clientY;
      if (tourRef.current.active && Math.hypot(ev.clientX - downX, ev.clientY - downY) >= 4) {
        tourRef.current = stopLoomTour(tourRef.current);
        setTourActive(false);
      }
      orbitRef.current.yawOffset -= dx * 0.0052;
      orbitRef.current.pitchOffset = Math.max(
        -0.42,
        Math.min(0.58, orbitRef.current.pitchOffset + dy * 0.0038),
      );
      if (isPausedRef.current) runtime.renderOnceImmediate();
    };

    const onPointerUp = (ev: PointerEvent) => {
      if (!orbitRef.current.dragging) return;
      orbitRef.current.dragging = false;
      const moved = Math.hypot(ev.clientX - downX, ev.clientY - downY);
      if (moved >= 6) return;

      const rect = domEl.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      pointer.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);

      const prismHits = raycaster.intersectObject(prismInstanced, false);
      if (prismHits.length > 0 && prismHits[0].instanceId !== undefined) {
        const hitOp = activeOps[prismHits[0].instanceId];
        if (hitOp) {
          callbacksRef.current.onSelectOp(hitOp);
          callbacksRef.current.onSelectReplica(hitOp.replicaId);
          return;
        }
      }

      const monoHits = raycaster.intersectObjects(clickableMonoliths, false);
      if (monoHits.length > 0) {
        const rId = monoHits[0].object.userData?.replicaId as string | undefined;
        if (rId) {
          callbacksRef.current.onSelectReplica(rId);
          return;
        }
      }

      const shutterHits = raycaster.intersectObjects(clickableShutters, false);
      if (shutterHits.length > 0) {
        callbacksRef.current.onTogglePartition();
        return;
      }

      const actorHits = raycaster.intersectObjects(
        loomAutomata.clickableActors as THREE.Object3D[],
        true,
      );
      if (actorHits.length > 0) {
        let cursor: THREE.Object3D | null = actorHits[0].object;
        while (cursor) {
          if (cursor.userData?.isPartitionGate === true) {
            callbacksRef.current.onTogglePartition();
            return;
          }
          const rId = cursor.userData?.replicaId as string | undefined;
          if (rId) {
            callbacksRef.current.onSelectReplica(rId);
            return;
          }
          cursor = cursor.parent;
        }
      }
    };

    // Rule 12: NEVER preventDefault() on bare wheel! Only zoom when Ctrl/Meta/Alt held!
    const onWheel = (ev: WheelEvent) => {
      if (!(ev.ctrlKey || ev.metaKey || ev.altKey)) {
        return;
      }
      ev.preventDefault();
      if (tourRef.current.active) {
        tourRef.current = stopLoomTour(tourRef.current);
        setTourActive(false);
      }
      const step = ev.deltaY > 0 ? 0.08 : -0.08;
      const next = Math.max(0.65, Math.min(1.5, orbitRef.current.zoomScale + step));
      orbitRef.current.zoomScale = next;
      setZoomDisplay(Math.round((1 / next) * 100));
      runtime.renderOnceImmediate();
    };

    domEl.addEventListener('pointerdown', onPointerDown);
    domEl.addEventListener('wheel', onWheel, { passive: false });
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);

    const initPreset = CAMERA_PRESETS.HERO;
    const currentLook = new THREE.Vector3(...initPreset.target);
    camera.position.set(...initPreset.pos);
    camera.lookAt(currentLook);

    const targetLook = new THREE.Vector3();
    const targetCamPos = new THREE.Vector3();
    const baseOffset = new THREE.Vector3();
    const sphOffset = new THREE.Vector3();
    const spherical = new THREE.Spherical();
    const tourPose = createTourCameraPose();
    const colorConverged = new THREE.Color('#059669');
    const laneColors: Record<string, THREE.Color> = {
      SGN: new THREE.Color('#1d4ed8'),
      TYO: new THREE.Color('#0f766e'),
      SFO: new THREE.Color('#d97706'),
    };
    let currentPartitionLevel = snapshotRef.current.partitioned ? 1.0 : 0.0;
    let currentCutLevel = cutawayRef.current ? 1.0 : 0.0;
    let currentMergeLevel = snapshotRef.current.converged ? 1.0 : 0.0;

    runtime.start((dt, elapsedSec) => {
      const snap = snapshotRef.current;
      const alphaCam = dt > 0 ? dampFactor(6.5, dt) : 0.34;
      const alphaState = dt > 0 ? dampFactor(8.0, dt) : 0.42;

      // Tombstone Cutaway smoothly tilts & leans slightly over the opened vault aperture
      const targetCut = cutawayRef.current ? 1.0 : 0.0;
      currentCutLevel += (targetCut - currentCutLevel) * alphaState;
      cutawayMat.uniforms.uCutActive.value = currentCutLevel;
      cutawayMat.uniforms.uCutWindowHalfX.value = 0.02 + currentCutLevel * 4.65;
      cutawayMat.uniforms.uCutWindowHalfZ.value = 0.02 + currentCutLevel * 2.55;

      const portraitBoost = aspectRef.current < 1.05 ? 1.65 : 1.0;

      if (tourRef.current.active) {
        // Real wall-clock aligned C2 smoothstep glide on both 60 FPS GPU and paced SwiftShader
        const nowWallMs = performance.now();
        const rawWallSec =
          tourLastWallMsRef.current > 0 ? Math.max(0, (nowWallMs - tourLastWallMsRef.current) * 0.001) : 0;
        tourLastWallMsRef.current = nowWallMs;
        const tourStepDt = isSw ? Math.min(0.65, rawWallSec) : dt;
        const adv = advanceLoomTour(tourRef.current, tourStepDt, isPausedRef.current, isSw ? 0.65 : 0.05);
        tourRef.current = adv.state;
        if (adv.stopChanged) {
          const nextStop = LOOM_TOUR_STOPS[adv.state.stopIndex];
          setTourStopIndex(nextStop.index);
          directorRef.current = selectCollabPhase(directorRef.current, nextStop.syncedPhase);
          startTransition(() => {
            callbacksRef.current.onCollabPhaseChange(nextStop.syncedPhase, 'auto');
          });
          audioRef.current?.playTourWaypointChime(nextStop.index);
        }
        evaluateLoomTourCamera(tourRef.current, tourPose);
        targetLook.set(tourPose.target[0], tourPose.target[1], tourPose.target[2]);
        baseOffset
          .set(tourPose.pos[0], tourPose.pos[1], tourPose.pos[2])
          .sub(targetLook)
          .multiplyScalar(portraitBoost);
        camera.position.copy(targetLook).add(baseOffset);
        currentLook.copy(targetLook);
        camera.lookAt(currentLook);
      } else {
        const activeCam = CAMERA_PRESETS[presetRef.current];
        targetLook.set(
          activeCam.target[0] - currentCutLevel * 0.35,
          activeCam.target[1] - currentCutLevel * 0.55,
          activeCam.target[2],
        );
        const cutawayDistScale = 1.0 - currentCutLevel * 0.14;
        baseOffset
          .set(
            activeCam.pos[0],
            activeCam.pos[1] + currentCutLevel * 3.1,
            activeCam.pos[2] - currentCutLevel * 2.4,
          )
          .sub(targetLook)
          .multiplyScalar(portraitBoost * orbitRef.current.zoomScale * cutawayDistScale);
        spherical.setFromVector3(baseOffset);
        spherical.theta += orbitRef.current.yawOffset;
        spherical.phi = Math.max(0.14, Math.min(Math.PI / 2 - 0.08, spherical.phi + orbitRef.current.pitchOffset));
        sphOffset.setFromSpherical(spherical);
        targetCamPos.copy(targetLook).add(sphOffset);

        camera.position.lerp(targetCamPos, alphaCam);
        currentLook.lerp(targetLook, alphaCam);
        camera.lookAt(currentLook);
      }

      // Update live camera coordinates in-place (0 allocations) for seamless Tour handoffs
      cameraLiveRef.current.pos[0] = camera.position.x;
      cameraLiveRef.current.pos[1] = camera.position.y;
      cameraLiveRef.current.pos[2] = camera.position.z;
      cameraLiveRef.current.target[0] = currentLook.x;
      cameraLiveRef.current.target[1] = currentLook.y;
      cameraLiveRef.current.target[2] = currentLook.z;

      // Partition Shutters (AirlockGateShockwaveGLSL)
      const targetPart = snap.partitioned ? 1.0 : 0.0;
      currentPartitionLevel += (targetPart - currentPartitionLevel) * alphaState;
      severShockRef.current = Math.min(1.0, severShockRef.current + dt * 0.72);
      airlockMat.uniforms.uTime.value = elapsedSec;
      airlockMat.uniforms.uPartitionLevel.value = currentPartitionLevel;
      airlockMat.uniforms.uShockProgress.value = severShockRef.current;

      shutterAssemblies.forEach(({ group }) => {
        const targetY = snap.partitioned ? 1.04 : -1.85;
        group.position.y += (targetY - group.position.y) * alphaState;
        group.visible = currentPartitionLevel > 0.02;
      });

      // Gossip Anti-Entropy Convergence Arch & Merge Wave (GossipMergeWaveGLSL)
      const targetMerge = snap.partitioned ? 0.0 : snap.converged ? 1.0 : 0.55;
      currentMergeLevel += (targetMerge - currentMergeLevel) * alphaState;
      if (healBurstRef.current > 0) {
        healBurstRef.current = Math.max(0, healBurstRef.current - dt * 0.45);
      }
      gossipArchMat.uniforms.uTime.value = elapsedSec;
      gossipArchMat.uniforms.uMergeStrength.value = currentMergeLevel;
      gossipArchMat.uniforms.uPulseBurst.value = healBurstRef.current;
      gossipDiskMat.uniforms.uTime.value = elapsedSec;
      gossipDiskMat.uniforms.uMergeStrength.value = currentMergeLevel;
      gossipDiskMat.uniforms.uPulseBurst.value = healBurstRef.current;
      gossipGroup.visible = currentMergeLevel > 0.02;

      (['SGN', 'TYO', 'SFO'] as const).forEach((rId, idx) => {
        laneBeamMats[rId].uniforms.uTime.value = elapsedSec + idx * 0.7;
        const beacon = cursorBeacons[rId];
        beacon.position.y = Math.sin(elapsedSec * 2.6 + idx * 1.4) * 0.08;
        beacon.rotation.y = elapsedSec * 1.2 + idx;

        const mono = monoliths[rId];
        const desiredCol = snap.converged ? colorConverged : laneColors[rId];
        mono.crystalMat.color.lerp(desiredCol, alphaState);
        mono.crystalMat.emissive.lerp(desiredCol, alphaState);
        mono.crystalMat.emissiveIntensity = snap.converged ? 0.34 + healBurstRef.current * 0.45 : 0.22;
        mono.ringMat.color.copy(mono.crystalMat.color);
        mono.ringMat.emissive.copy(mono.crystalMat.color);

        const ringBob = Math.sin(elapsedSec * 2.1 + idx * 0.9) * 0.07;
        mono.outerRing.position.y = 2.42 + ringBob;
        mono.outerRing.rotation.z = elapsedSec * (snap.converged ? 0.6 : 0.25) + idx;
        mono.innerRing.position.y = 2.42 - ringBob * 0.5;
        mono.innerRing.rotation.z = -elapsedSec * 0.85 - idx;
        mono.outerRing.scale.setScalar(1.0 + healBurstRef.current * 0.14);
      });

      if (selectionHalo.visible) {
        selectionHalo.rotation.y = elapsedSec * 1.8;
        selectionHalo.rotation.x = Math.PI * 0.32 + Math.sin(elapsedSec * 2.0) * 0.15;
      }

      // Horological Loom Automata Choreography Update
      const prevPhase = directorRef.current.phase;
      directorRef.current = advanceCollabDirector(directorRef.current, dt, isPausedRef.current);
      if (directorRef.current.phase !== prevPhase) {
        callbacksRef.current.onCollabPhaseChange(directorRef.current.phase, 'auto');
      }
      const collabTargets = evaluateCollabChoreography(directorRef.current);
      loomAutomata.update(dt, elapsedSec, collabTargets, {
        isDark: lightingRef.current === 'obsidian',
        converged: snap.converged,
        healBurst: healBurstRef.current,
      });

      // Opt-in Procedural Web Audio: subtle horological weaving-shuttle escapement cadence
      if (audioRef.current && audioRef.current.isEnabled && !audioRef.current.isSilenced && dt > 0) {
        const shuttleTempo = Math.max(collabTargets.shuttleATempo, collabTargets.shuttleBTempo);
        ambientTickAccumRef.current += dt * Math.max(0.4, shuttleTempo);
        if (ambientTickAccumRef.current >= 1.65) {
          ambientTickAccumRef.current = 0;
          const hint = Math.floor(elapsedSec) % 2 === 0 ? 'SGN' : 'SFO';
          audioRef.current.playKeystrokeClick(hint, 0.36);
        }
      }
    });

    return () => {
      syncSceneDataRef.current = null;
      runtimeRef.current = null;
      domEl.removeEventListener('pointerdown', onPointerDown);
      domEl.removeEventListener('wheel', onWheel);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      runtime.dispose();
    };
  }, []);

  const presetLabels: Record<CameraPreset, string> = {
    HERO: copy.camCausalDag,
    SHUTTER_MACRO: copy.camShutterMacro,
    MERGE_BRIDGE: copy.camMergeBridge,
    TOP_DOWN: copy.camReplicaTop,
  };
  const activeTourStop = LOOM_TOUR_STOPS[tourStopIndex];
  const nextTourStopIndex = ((tourStopIndex + 1) % LOOM_TOUR_STOPS.length) as 0 | 1 | 2 | 3;

  return (
    <div className={`stage-hero-frame ${lightingTheme === 'obsidian' ? 'obsidian-stage' : 'daylight-stage'}`}>
      {webglUnavailable ? (
        <div className="webgl-fallback-box">
          <div className="mono-kicker">WEBGL FALLBACK // 3-LANE CAUSAL CHRONOLOGY PROJECTION</div>
        </div>
      ) : (
        <div
          ref={hostRef}
          className="stage-canvas-host"
          aria-label="Interactive 3D Local-First CRDT Chronology Loom and Causal DAG Table"
        />
      )}

      {/* Wave 19G Active Guided Camera Tour Caption Strip (Opaque, Zero Overlap) */}
      {tourActive && (
        <div
          className="stage-tour-banner"
          role="status"
          aria-live="polite"
          data-testid="loom-tour-banner"
        >
          <span className="tour-banner-badge">
            <span className="tour-live-dot" aria-hidden="true" />
            {copy.tourBadgePrefix} {activeTourStop.stepTag}/04
          </span>
          <span className="tour-banner-title">
            {locale === 'VI' ? activeTourStop.titleVi : activeTourStop.titleEn}
          </span>
          <div className="tour-pip-group" role="group" aria-label="Guided tour stops">
            {LOOM_TOUR_STOPS.map((stop) => (
              <button
                key={stop.id}
                type="button"
                className={`tour-pip-btn ${tourStopIndex === stop.index ? 'active' : ''}`}
                aria-pressed={tourStopIndex === stop.index}
                title={locale === 'VI' ? stop.titleVi : stop.titleEn}
                onClick={() => handleJumpTourStop(stop.index)}
              >
                {stop.stepTag}
              </button>
            ))}
          </div>
          <button
            type="button"
            className="tour-action-btn"
            onClick={() => handleJumpTourStop(nextTourStopIndex)}
          >
            {copy.tourNextStop}
          </button>
        </div>
      )}

      {/* Compact Horological Loom Choreography, Tour & Audio Bar */}
      <div
        className="stage-collab-bar"
        role="toolbar"
        aria-label={
          locale === 'VI'
            ? 'Điều phối cơ khí Khung Dệt CRDT 3D'
            : 'CRDT Horological Loom Choreography Director'
        }
      >
        <span className="collab-bar-kicker">
          <span
            className="collab-kicker-dot"
            style={{ background: COLLAB_PHASES[collabPhase].accentHex }}
            aria-hidden="true"
          />
          {copy.collabBarTitle}
        </span>

        <div className="collab-phase-group" role="group" aria-label="CRDT Collaboration Phases">
          {COLLAB_PHASE_ORDER.map((phaseId) => {
            const desc = COLLAB_PHASES[phaseId];
            const isActive = collabPhase === phaseId;
            return (
              <button
                key={phaseId}
                type="button"
                className={`collab-phase-btn ${isActive ? 'active' : ''}`}
                style={
                  isActive
                    ? { background: desc.accentHex, borderColor: desc.accentHex, color: '#ffffff' }
                    : undefined
                }
                aria-pressed={isActive}
                title={locale === 'VI' ? desc.statusVi : desc.statusEn}
                onClick={() => handleSelectCollabPhase(phaseId)}
              >
                <span className="collab-step-num">0{desc.stepNumber}</span>
                <span>{locale === 'VI' ? desc.labelVi : desc.labelEn}</span>
              </button>
            );
          })}
        </div>

        <button
          type="button"
          className={`collab-auto-btn ${autoCycle ? 'active' : ''}`}
          aria-pressed={autoCycle}
          onClick={handleToggleAutoCycle}
        >
          <svg
            className="collab-auto-icon"
            width="11"
            height="11"
            viewBox="0 0 16 16"
            fill="none"
            aria-hidden="true"
          >
            <path
              d="M13.5 8A5.5 5.5 0 1 1 11.8 4.1M12.5 2.2v2.7h-2.7"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="square"
            />
          </svg>
          <span>{autoCycle ? copy.collabAutoActive : copy.collabAutoCycle}</span>
        </button>

        <span className="collab-bar-sep" aria-hidden="true" />

        <button
          type="button"
          data-testid="loom-tour-toggle"
          className={`collab-tour-btn ${tourActive ? 'active' : ''}`}
          aria-pressed={tourActive}
          title={
            locale === 'VI'
              ? 'Tham quan camera 4 điểm nhấn CRDT (kéo chuột để dừng)'
              : '4-Stop Guided Cinematic Camera Tour (drag to exit)'
          }
          onClick={handleToggleTour}
        >
          <svg
            className="collab-auto-icon"
            width="11"
            height="11"
            viewBox="0 0 16 16"
            fill="none"
            aria-hidden="true"
          >
            <circle cx="8" cy="8" r="6" stroke="currentColor" strokeWidth="1.6" />
            <path d="M6.6 5.4L11 8L6.6 10.6V5.4Z" fill="currentColor" />
          </svg>
          <span>
            {tourActive
              ? `${copy.tourStop} ${activeTourStop.stepTag}/04`
              : copy.tourStart}
          </span>
        </button>

        <button
          type="button"
          data-testid="loom-sound-toggle"
          className={`collab-sound-btn ${soundEnabled ? 'active' : ''}`}
          aria-pressed={soundEnabled}
          title={
            locale === 'VI'
              ? 'Âm thanh foley thủ tục Web Audio (tắt mặc định)'
              : 'Procedural Web Audio CRDT Loom Studio Foley (muted by default)'
          }
          onClick={handleToggleSound}
        >
          <svg
            className="collab-auto-icon"
            width="11"
            height="11"
            viewBox="0 0 16 16"
            fill="none"
            aria-hidden="true"
          >
            <path
              d="M2.5 6H5.6L9.2 3V13L5.6 10H2.5V6Z"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinejoin="miter"
            />
            {soundEnabled ? (
              <path
                d="M11.6 5.4C12.5 6.3 12.5 9.7 11.6 10.6M13.4 3.8C15 5.4 15 10.6 13.4 12.2"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="square"
              />
            ) : (
              <path
                d="M11.4 5.8L14.6 10.2M14.6 5.8L11.4 10.2"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="square"
              />
            )}
          </svg>
          <span>{soundEnabled ? copy.soundOn : copy.soundOff}</span>
        </button>
      </div>

      {/* Top-Left Single-Source Telemetry & Camera Toolbar (Zero per Rule 11) */}
      <div className="stage-hud-top-left">
        <span
          className={`stage-fps-pill ${isPaused ? 'paused' : ''}`}
          title={locale === 'VI' ? 'Đo lường khung hình 3D thống nhất' : 'Unified 3D Frame Telemetry'}
        >
          <span className="fps-dot" aria-hidden="true" />
          <span ref={fpsPillRef}>{isPaused ? 'PAUSED · 0.0ms' : '60 FPS · 2.4ms | SW'}</span>
        </span>

        {(['HERO', 'SHUTTER_MACRO', 'MERGE_BRIDGE', 'TOP_DOWN'] as CameraPreset[]).map((key) => (
          <button
            key={key}
            type="button"
            className={`hud-btn ${!tourActive && preset === key ? 'active' : ''}`}
            onClick={() => handleSelectPreset(key)}
          >
            {presetLabels[key]}
          </button>
        ))}

        <button
          type="button"
          className={`hud-btn ${cutawayEnabled ? 'active-amber' : ''}`}
          onClick={onToggleCutaway}
          aria-pressed={cutawayEnabled}
        >
          {copy.btnCutawayChamber}
        </button>
      </div>

      {/* Top-Right Compact Zoom & Playback Controls (Rule 12 explicit + / - zoom) */}
      <div className="stage-hud-top-right">
        <button
          type="button"
          className="hud-btn hud-btn-icon"
          onClick={() => adjustZoom(-0.14)}
          aria-label={locale === 'VI' ? 'Phóng to 3D' : 'Zoom in 3D'}
          title="Ctrl+Scroll / +"
        >
          +
        </button>
        <span className="hud-zoom-readout">{zoomDisplay}%</span>
        <button
          type="button"
          className="hud-btn hud-btn-icon"
          onClick={() => adjustZoom(0.14)}
          aria-label={locale === 'VI' ? 'Thu nhỏ 3D' : 'Zoom out 3D'}
          title="Ctrl+Scroll / -"
        >
          -
        </button>
        <button type="button" className="hud-btn" onClick={onResetCamera} title="R">
          {locale === 'VI' ? 'ĐẶT LẠI' : 'RESET'}
        </button>
        <button
          type="button"
          className={`hud-btn ${isPaused ? 'active-amber' : ''}`}
          onClick={onTogglePause}
          aria-pressed={isPaused}
          title="Space"
        >
          {isPaused ? (locale === 'VI' ? 'CHẠY' : 'PLAY') : locale === 'VI' ? 'DỪNG' : 'PAUSE'}
        </button>
      </div>

      {/* Bottom-Left Crisp Opaque Legend Bar */}
      <div className="stage-hud-bottom-left">
        <span className="hud-legend-chip">
          <span className="legend-swatch" style={{ background: '#1d4ed8' }} />
          SGN
        </span>
        <span className="hud-legend-chip">
          <span className="legend-swatch" style={{ background: '#0f766e' }} />
          TYO
        </span>
        <span className="hud-legend-chip">
          <span className="legend-swatch" style={{ background: '#d97706' }} />
          SFO
        </span>
        <span className="hud-legend-chip">
          <span className="legend-swatch" style={{ background: '#dc2626' }} />
          {copy.legendBarrier}
        </span>
        <span className="hud-legend-chip">
          <span className="legend-swatch" style={{ background: '#059669' }} />
          {copy.legendGossip}
        </span>
      </div>

      {/* Bottom-Right Live Dynamic State Callout Pill */}
      <div className="stage-hud-bottom-right" role="status" aria-live="polite">
        <span className={`stage-state-tag ${snapshot.converged ? 'emerald' : 'vermilion'}`}>
          {snapshot.converged ? copy.kpiLocked : copy.kpiSevered}
        </span>
        <span className="stage-state-sep">//</span>
        <span>
          {lightingTheme === 'daylight'
            ? locale === 'VI'
              ? 'IBL BAN NGÀY'
              : 'DAYLIGHT IBL'
            : locale === 'VI'
              ? 'IBL OBSIDIAN'
              : 'OBSIDIAN IBL'}
        </span>
        <span className="stage-state-sep">//</span>
        <span>
          {cutawayEnabled
            ? locale === 'VI'
              ? 'MỞ MẶT CẮT HẦM'
              : 'VAULT CUTAWAY ON'
            : locale === 'VI'
              ? 'MẶT BÀN KÍN'
              : 'DECK SEALED'}
        </span>
        <span className="stage-state-sep">//</span>
        <span>
          {selectedOp
            ? `OP ${selectedOp.opId}`
            : locale === 'VI'
              ? 'CTRL+CUỘN PHÓNG'
              : 'CTRL+SCROLL ZOOM'}
        </span>
      </div>
    </div>
  );
};
