import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import {
  ClusterConvergenceSnapshot,
  CrdtOperation,
  GossipSyncArc,
  REPLICA_LABELS
} from '../engines/crdtEngine';
import { Locale, WorkbenchCopy } from '../i18n/translations';
import {
  FpsTelemetryAccumulator,
  clampFrameDelta,
  expDampAlpha
} from '../utils/studioMotion';

export type CameraPreset = 'CAUSAL_DAG' | 'REPLICA_TOP' | 'MERGE_BRIDGE';

interface CausalDag3DProps {
  snapshot: ClusterConvergenceSnapshot;
  operations: CrdtOperation[];
  healPulseId: number;
  copy: WorkbenchCopy;
  isPaused?: boolean;
  onTogglePause?: () => void;
  cameraResetSeq?: number;
  onResetCamera?: () => void;
  locale?: Locale;
}

const LANE_Z: Record<string, number> = {
  SGN: -3.4,
  TYO: 0,
  SFO: 3.4
};

const CAMERA_PRESETS: Record<
  CameraPreset,
  { pos: [number, number, number]; target: [number, number, number] }
> = {
  CAUSAL_DAG: {
    pos: [0.6, 8.6, 15.0],
    target: [0.6, 1.3, 0]
  },
  REPLICA_TOP: {
    pos: [0.6, 17.4, 0.7],
    target: [0.6, 0.4, 0]
  },
  MERGE_BRIDGE: {
    pos: [12.4, 4.9, 8.8],
    target: [3.4, 1.4, 0]
  }
};

function getNodeColorHex(op: CrdtOperation): number {
  if (op.kind === 'RgaDelete' || op.kind === 'SpatialRemove') return 0xdc2626;
  if (op.kind.startsWith('Spatial')) return 0x3730a3;
  if (op.replicaId === 'SGN') return 0x1e40af;
  if (op.replicaId === 'TYO') return 0x0f766e;
  return 0xb45309;
}

export const CausalDag3D: React.FC<CausalDag3DProps> = ({
  snapshot,
  operations,
  healPulseId,
  copy,
  isPaused = false,
  onTogglePause,
  cameraResetSeq = 0,
  onResetCamera,
  locale = 'EN'
}) => {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const fpsPillRef = useRef<HTMLSpanElement | null>(null);
  const syncLoopRef = useRef<(() => void) | null>(null);
  const [preset, setPreset] = useState<CameraPreset>('CAUSAL_DAG');
  const [webglUnavailable, setWebglUnavailable] = useState(false);
  const [selectedOp, setSelectedOp] = useState<CrdtOperation | null>(null);

  const presetRef = useRef<CameraPreset>('CAUSAL_DAG');
  const snapshotRef = useRef<ClusterConvergenceSnapshot>(snapshot);
  const opsRef = useRef<CrdtOperation[]>(operations);
  const healBurstRemainingRef = useRef<number>(0);
  const aspectRef = useRef<number>(2.4);
  const isPausedRef = useRef<boolean>(isPaused);
  isPausedRef.current = isPaused;

  const orbitRef = useRef({
    dragging: false,
    lastX: 0,
    lastY: 0,
    yawOffset: 0,
    pitchOffset: 0
  });

  const rebuildGraphRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    presetRef.current = preset;
    orbitRef.current.yawOffset = 0;
    orbitRef.current.pitchOffset = 0;
    syncLoopRef.current?.();
  }, [preset]);

  useEffect(() => {
    syncLoopRef.current?.();
  }, [isPaused]);

  useEffect(() => {
    if (cameraResetSeq > 0) {
      setPreset('CAUSAL_DAG');
      presetRef.current = 'CAUSAL_DAG';
      orbitRef.current.yawOffset = 0;
      orbitRef.current.pitchOffset = 0;
      syncLoopRef.current?.();
    }
  }, [cameraResetSeq]);

  useEffect(() => {
    snapshotRef.current = snapshot;
    opsRef.current = operations;
    if (rebuildGraphRef.current) {
      rebuildGraphRef.current();
    }
    syncLoopRef.current?.();
  }, [snapshot, operations]);

  useEffect(() => {
    if (healPulseId > 0) {
      healBurstRemainingRef.current = 3.6;
      if (rebuildGraphRef.current) {
        rebuildGraphRef.current();
      }
      syncLoopRef.current?.();
    }
  }, [healPulseId]);

  useEffect(() => {
    const container = hostRef.current;
    if (!container) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: false,
        powerPreference: 'high-performance'
      });
    } catch {
      setWebglUnavailable(true);
      return;
    }

    const width = container.clientWidth || 900;
    const height = container.clientHeight || 400;
    aspectRef.current = width / Math.max(1, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.setClearColor(0xf0ece3, 1);

    container.replaceChildren(renderer.domElement);

    const scene = new THREE.Scene();
    scene.fog = new THREE.Fog(0xf0ece3, 28, 56);

    const camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 120);
    const initialDistScale = aspectRef.current < 1.15 ? 1.48 : 1.0;
    const initTarget = new THREE.Vector3(...CAMERA_PRESETS.CAUSAL_DAG.target);
    const initOffset = new THREE.Vector3(...CAMERA_PRESETS.CAUSAL_DAG.pos)
      .sub(initTarget)
      .multiplyScalar(initialDistScale);
    camera.position.copy(initTarget).add(initOffset);
    const currentLookAt = initTarget.clone();
    camera.lookAt(currentLookAt);

    // Architectural studio lighting
    const hemi = new THREE.HemisphereLight(0xffffff, 0xd6d3cd, 1.18);
    scene.add(hemi);

    const dirLight = new THREE.DirectionalLight(0xfffdf8, 1.15);
    dirLight.position.set(10, 16, 12);
    scene.add(dirLight);

    const rimLight = new THREE.DirectionalLight(0xe0e7ff, 0.55);
    rimLight.position.set(-10, 8, -9);
    scene.add(rimLight);

    // Drafting grid floor
    const grid = new THREE.GridHelper(22, 22, 0xb8b2a6, 0xd8d3c9);
    grid.position.set(0.4, 0, 0);
    scene.add(grid);

    // 3 Replica architectural lane rails
    const laneColors: Record<string, number> = {
      SGN: 0x3730a3,
      TYO: 0x0f766e,
      SFO: 0xb45309
    };

    for (const rId of ['SGN', 'TYO', 'SFO'] as const) {
      const z = LANE_Z[rId];
      const railGeo = new THREE.BoxGeometry(13.8, 0.06, 0.92);
      const railMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 0.75,
        metalness: 0.05
      });
      const rail = new THREE.Mesh(railGeo, railMat);
      rail.position.set(0.4, 0.03, z);
      scene.add(rail);

      const trimGeo = new THREE.BoxGeometry(13.82, 0.08, 0.06);
      const trimMat = new THREE.MeshBasicMaterial({ color: laneColors[rId] });
      const trimFront = new THREE.Mesh(trimGeo, trimMat);
      trimFront.position.set(0.4, 0.05, z + 0.46);
      scene.add(trimFront);
    }

    // 3 SHA-256 Digest Monoliths
    const monolithGroup = new THREE.Group();
    scene.add(monolithGroup);

    const monolithMeshes: Record<
      string,
      { body: THREE.Mesh; ring: THREE.Mesh; mat: THREE.MeshStandardMaterial; ringMat: THREE.MeshBasicMaterial }
    > = {};

    for (const rId of ['SGN', 'TYO', 'SFO'] as const) {
      const z = LANE_Z[rId];
      const mat = new THREE.MeshStandardMaterial({
        color: 0x059669,
        roughness: 0.25,
        metalness: 0.18
      });
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.95, 2.7, 0.95), mat);
      body.position.set(6.55, 1.38, z);

      const edges = new THREE.LineSegments(
        new THREE.EdgesGeometry(new THREE.BoxGeometry(0.98, 2.74, 0.98)),
        new THREE.LineBasicMaterial({ color: 0x1c1917 })
      );
      body.add(edges);

      const ringMat = new THREE.MeshBasicMaterial({ color: 0x059669 });
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.68, 0.045, 10, 32), ringMat);
      ring.rotation.x = Math.PI / 2;
      ring.position.set(6.55, 2.95, z);

      monolithGroup.add(body);
      monolithGroup.add(ring);
      monolithMeshes[rId] = { body, ring, mat, ringMat };
    }

    // Two Partition Barrier Planes
    const barriersGroup = new THREE.Group();
    scene.add(barriersGroup);
    const barrierPlanes: THREE.Mesh[] = [];

    for (const zPos of [-1.7, 1.7]) {
      const planeGeo = new THREE.PlaneGeometry(14.2, 2.9);
      const planeMat = new THREE.MeshBasicMaterial({
        color: 0xd97706,
        transparent: true,
        opacity: 0.22,
        side: THREE.DoubleSide
      });
      const plane = new THREE.Mesh(planeGeo, planeMat);
      plane.position.set(0.4, 5.8, zPos);

      const frameEdges = new THREE.LineSegments(
        new THREE.EdgesGeometry(planeGeo),
        new THREE.LineBasicMaterial({ color: 0xdc2626 })
      );
      plane.add(frameEdges);
      barriersGroup.add(plane);
      barrierPlanes.push(plane);
    }

    const dagGroup = new THREE.Group();
    scene.add(dagGroup);

    const gossipGroup = new THREE.Group();
    scene.add(gossipGroup);

    let clickableMeshes: THREE.Mesh[] = [];
    let gossipPackets: Array<{ mesh: THREE.Mesh; curve: THREE.QuadraticBezierCurve3; phase: number; speed: number }> = [];

    const clearGroup = (group: THREE.Group) => {
      while (group.children.length > 0) {
        const child = group.children[0];
        group.remove(child);
        child.traverse((obj) => {
          if ((obj as THREE.Mesh).geometry) (obj as THREE.Mesh).geometry.dispose();
          const m = (obj as THREE.Mesh).material;
          if (Array.isArray(m)) m.forEach((item) => item.dispose());
          else if (m) m.dispose();
        });
      }
    };

    const rebuildGraph = () => {
      clearGroup(dagGroup);
      clearGroup(gossipGroup);
      clickableMeshes = [];
      gossipPackets = [];

      const snap = snapshotRef.current;
      const allOps = opsRef.current;
      const visibleOps = allOps.slice(-56);

      const minLamport = visibleOps.length > 0 ? visibleOps[0].lamport : 1;
      const maxLamport =
        visibleOps.length > 0 ? Math.max(visibleOps[visibleOps.length - 1].lamport, minLamport + 1) : 2;
      const posByOpId = new Map<string, THREE.Vector3>();

      visibleOps.forEach((op, idx) => {
        const t = (op.lamport - minLamport) / (maxLamport - minLamport);
        const x = -5.8 + t * 10.6 + ((idx % 3) - 1) * 0.08;
        const laneZ = LANE_Z[op.replicaId] ?? 0;
        const zOffset = op.kind.startsWith('Spatial') ? 0.24 : -0.18 + ((op.lamport % 3) - 1) * 0.14;
        const y = op.kind.startsWith('Spatial')
          ? 2.05
          : op.kind === 'RgaDelete'
            ? 0.55
            : 1.08 + (op.lamport % 2) * 0.18;

        const pos = new THREE.Vector3(x, y, laneZ + zOffset);
        posByOpId.set(op.opId, pos);

        const color = getNodeColorHex(op);
        let geo: THREE.BufferGeometry;
        let mat: THREE.Material;

        if (op.kind.startsWith('Spatial')) {
          geo = new THREE.BoxGeometry(0.42, 0.42, 0.42);
          mat = new THREE.MeshStandardMaterial({ color, roughness: 0.3, metalness: 0.15 });
        } else if (op.kind === 'RgaDelete') {
          geo = new THREE.OctahedronGeometry(0.24);
          mat = new THREE.MeshBasicMaterial({ color, wireframe: true });
        } else {
          geo = new THREE.OctahedronGeometry(0.23);
          mat = new THREE.MeshStandardMaterial({ color, roughness: 0.32, metalness: 0.1 });
        }

        const mesh = new THREE.Mesh(geo, mat);
        mesh.position.copy(pos);
        mesh.userData = { op };
        dagGroup.add(mesh);
        clickableMeshes.push(mesh);

        const stemGeo = new THREE.BufferGeometry().setFromPoints([
          new THREE.Vector3(pos.x, 0.06, pos.z),
          new THREE.Vector3(pos.x, pos.y - 0.2, pos.z)
        ]);
        const stem = new THREE.Line(
          stemGeo,
          new THREE.LineBasicMaterial({ color: 0xc2bcb2, transparent: true, opacity: 0.65 })
        );
        dagGroup.add(stem);
      });

      const edgeMat = new THREE.LineBasicMaterial({
        color: 0x3730a3,
        transparent: true,
        opacity: 0.62
      });

      for (const op of visibleOps) {
        const toPos = posByOpId.get(op.opId);
        if (!toPos) continue;
        for (const pId of op.parentOpIds) {
          const fromPos = posByOpId.get(pId);
          if (!fromPos) continue;
          const mid = fromPos.clone().lerp(toPos, 0.5);
          mid.y += 0.32;
          const curve = new THREE.QuadraticBezierCurve3(fromPos, mid, toPos);
          const pts = curve.getPoints(12);
          const lineGeo = new THREE.BufferGeometry().setFromPoints(pts);
          dagGroup.add(new THREE.Line(lineGeo, edgeMat.clone()));
        }
      }

      if (!snap.partitioned) {
        const bridgePairs: Array<[string, string, number]> = [
          ['SGN', 'TYO', 4.0],
          ['TYO', 'SFO', 4.0],
          ['SGN', 'SFO', 5.2]
        ];
        const arcMat = new THREE.LineBasicMaterial({
          color: 0x059669,
          transparent: true,
          opacity: snap.converged ? 0.92 : 0.45
        });

        bridgePairs.forEach(([fromId, toId, apexY], idx) => {
          const p0 = new THREE.Vector3(6.55, 2.75, LANE_Z[fromId]);
          const p2 = new THREE.Vector3(6.55, 2.75, LANE_Z[toId]);
          const mid = new THREE.Vector3(5.6, apexY, (LANE_Z[fromId] + LANE_Z[toId]) / 2);
          const curve = new THREE.QuadraticBezierCurve3(p0, mid, p2);
          const lineGeo = new THREE.BufferGeometry().setFromPoints(curve.getPoints(28));
          gossipGroup.add(new THREE.Line(lineGeo, arcMat.clone()));

          for (let b = 0; b < 2; b++) {
            const bead = new THREE.Mesh(
              new THREE.SphereGeometry(0.13, 12, 12),
              new THREE.MeshBasicMaterial({ color: 0x059669 })
            );
            gossipGroup.add(bead);
            gossipPackets.push({
              mesh: bead,
              curve,
              phase: (idx * 0.31 + b * 0.5) % 1,
              speed: b === 0 ? 0.36 : -0.36
            });
          }
        });
      }
    };

    rebuildGraphRef.current = rebuildGraph;
    rebuildGraph();

    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let pointerDownX = 0;
    let pointerDownY = 0;

    const onPointerDown = (e: PointerEvent) => {
      orbitRef.current.dragging = true;
      orbitRef.current.lastX = e.clientX;
      orbitRef.current.lastY = e.clientY;
      pointerDownX = e.clientX;
      pointerDownY = e.clientY;
    };

    const onPointerMove = (e: PointerEvent) => {
      if (!orbitRef.current.dragging) return;
      const dx = e.clientX - orbitRef.current.lastX;
      const dy = e.clientY - orbitRef.current.lastY;
      orbitRef.current.lastX = e.clientX;
      orbitRef.current.lastY = e.clientY;
      orbitRef.current.yawOffset -= dx * 0.0055;
      orbitRef.current.pitchOffset = Math.max(-0.45, Math.min(0.65, orbitRef.current.pitchOffset + dy * 0.004));
    };

    const onPointerUp = (e: PointerEvent) => {
      orbitRef.current.dragging = false;
      const moved = Math.hypot(e.clientX - pointerDownX, e.clientY - pointerDownY);
      if (moved < 6) {
        const rect = renderer.domElement.getBoundingClientRect();
        pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
        pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
        raycaster.setFromCamera(pointer, camera);
        const hits = raycaster.intersectObjects(clickableMeshes, false);
        if (hits.length > 0) {
          const hitOp = hits[0].object.userData.op as CrdtOperation | undefined;
          if (hitOp) setSelectedOp(hitOp);
        }
      }
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);

    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.max(280, entry.contentRect.width);
        const h = Math.max(260, entry.contentRect.height);
        aspectRef.current = w / h;
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h);
      }
    });
    resizeObserver.observe(container);

    let animId = 0;
    let lastFrameTime = 0;
    let simElapsed = 0;
    let isTabVisible = typeof document !== 'undefined' ? !document.hidden : true;
    let isInViewport = true;
    const fpsTracker = new FpsTelemetryAccumulator(500);
    const reducedMotionMq =
      typeof window !== 'undefined' && typeof window.matchMedia === 'function'
        ? window.matchMedia('(prefers-reduced-motion: reduce)')
        : null;
    let prefersReduced = reducedMotionMq?.matches ?? false;

    const targetCamPos = new THREE.Vector3();
    const targetLook = new THREE.Vector3();
    const baseOffsetVec = new THREE.Vector3();
    const sphOffsetVec = new THREE.Vector3();
    const sphericalTmp = new THREE.Spherical();
    const colorConverged = new THREE.Color(0x059669);
    const divergedColors: Record<string, THREE.Color> = {
      SGN: new THREE.Color(0xdc2626),
      TYO: new THREE.Color(0xd97706),
      SFO: new THREE.Color(0x3730a3)
    };

    const setFpsLabel = (text: string) => {
      if (fpsPillRef.current && fpsPillRef.current.textContent !== text) {
        fpsPillRef.current.textContent = text;
      }
    };

    const shouldRun = () => isTabVisible && isInViewport && !isPausedRef.current;

    const stopLoop = () => {
      if (animId !== 0) {
        cancelAnimationFrame(animId);
        animId = 0;
      }
      lastFrameTime = 0;
      fpsTracker.reset(0);
      setFpsLabel(isPausedRef.current ? 'PAUSED | 0.0 ms' : 'IDLE | 0.0 ms');
    };

    const animate = (timeMs: number) => {
      if (!shouldRun()) {
        stopLoop();
        return;
      }
      animId = requestAnimationFrame(animate);
      const dt = lastFrameTime > 0 ? Math.min(clampFrameDelta(timeMs, lastFrameTime, 0.05), 0.05) : 0;
      lastFrameTime = timeMs;

      const sample = fpsTracker.recordFrame(timeMs);
      if (sample) {
        setFpsLabel(prefersReduced ? `REDUCED | ${sample.frameMs.toFixed(1)} ms` : sample.label);
      }

      const simDt = prefersReduced ? 0 : dt;
      simElapsed += simDt;
      if (healBurstRemainingRef.current > 0) {
        healBurstRemainingRef.current = Math.max(0, healBurstRemainingRef.current - simDt);
      }
      const tSec = simElapsed;
      const snap = snapshotRef.current;

      const activePreset = CAMERA_PRESETS[presetRef.current];
      targetLook.set(...activePreset.target);
      const distBoost = aspectRef.current < 1.15 ? 1.48 : 1.0;
      baseOffsetVec.set(...activePreset.pos).sub(targetLook).multiplyScalar(distBoost);
      sphericalTmp.setFromVector3(baseOffsetVec);
      sphericalTmp.theta += orbitRef.current.yawOffset;
      sphericalTmp.phi = Math.max(
        0.12,
        Math.min(Math.PI / 2 - 0.06, sphericalTmp.phi + orbitRef.current.pitchOffset)
      );
      sphOffsetVec.setFromSpherical(sphericalTmp);
      targetCamPos.copy(targetLook).add(sphOffsetVec);

      const camAlpha = dt > 0 ? expDampAlpha(5.5, dt) : 0.08;
      const stateAlpha = dt > 0 ? expDampAlpha(7.0, dt) : 0.1;

      camera.position.lerp(targetCamPos, camAlpha);
      currentLookAt.lerp(targetLook, camAlpha);
      camera.lookAt(currentLookAt);

      const desiredBarrierY = snap.partitioned ? 1.48 : 6.4;
      barrierPlanes.forEach((plane, idx) => {
        plane.position.y += (desiredBarrierY - plane.position.y) * stateAlpha;
        const mat = plane.material as THREE.MeshBasicMaterial;
        mat.opacity = snap.partitioned
          ? 0.22 + (prefersReduced ? 0 : Math.sin(tSec * 3.2 + idx) * 0.06)
          : 0.0;
        plane.visible = plane.position.y < 5.8;
      });

      const isHealBurst = healBurstRemainingRef.current > 0;
      (['SGN', 'TYO', 'SFO'] as const).forEach((rId, idx) => {
        const m = monolithMeshes[rId];
        const desiredColor = snap.converged ? colorConverged : divergedColors[rId];
        m.mat.color.lerp(desiredColor, stateAlpha);
        m.ringMat.color.copy(m.mat.color);
        m.ring.position.y = 2.95 + (prefersReduced ? 0 : Math.sin(tSec * 2.4 + idx * 0.7) * 0.08);
        const ringScale = isHealBurst && !prefersReduced ? 1.18 + Math.sin(tSec * 10) * 0.08 : 1.0;
        m.ring.scale.set(ringScale, ringScale, 1);
      });

      const speedMult = isHealBurst ? 2.4 : 1.0;
      for (const pkt of gossipPackets) {
        let u = (pkt.phase + tSec * pkt.speed * speedMult) % 1;
        if (u < 0) u += 1;
        pkt.curve.getPoint(u, pkt.mesh.position);
      }

      for (let i = 0; i < clickableMeshes.length; i++) {
        clickableMeshes[i].rotation.y = tSec * 0.55 + i * 0.2;
      }

      renderer.render(scene, camera);
    };

    const startLoop = () => {
      if (animId !== 0 || !shouldRun()) return;
      lastFrameTime = 0;
      fpsTracker.reset(0);
      animId = requestAnimationFrame(animate);
    };

    syncLoopRef.current = () => {
      if (shouldRun()) {
        startLoop();
      } else {
        stopLoop();
        renderer.render(scene, camera);
      }
    };

    const onVisibilityChange = () => {
      isTabVisible = !document.hidden;
      if (isTabVisible) {
        startLoop();
      } else {
        stopLoop();
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);

    const onReducedMotionChange = (ev: MediaQueryListEvent) => {
      prefersReduced = ev.matches;
    };
    reducedMotionMq?.addEventListener?.('change', onReducedMotionChange);

    const intersectionObserver =
      typeof IntersectionObserver !== 'undefined'
        ? new IntersectionObserver(
            (entries) => {
              const visible = entries.some(
                (entry) => entry.isIntersecting && entry.intersectionRatio >= 0.05
              );
              isInViewport = visible;
              if (visible) {
                startLoop();
              } else {
                stopLoop();
              }
            },
            { threshold: 0.05 }
          )
        : null;
    intersectionObserver?.observe(container);

    renderer.render(scene, camera);
    if (shouldRun()) {
      startLoop();
    } else {
      stopLoop();
    }

    return () => {
      syncLoopRef.current = null;
      stopLoop();
      resizeObserver.disconnect();
      intersectionObserver?.disconnect();
      document.removeEventListener('visibilitychange', onVisibilityChange);
      reducedMotionMq?.removeEventListener?.('change', onReducedMotionChange);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);

      const disposedGeos = new Set<THREE.BufferGeometry>();
      const disposedMats = new Set<THREE.Material>();
      const disposedTexs = new Set<THREE.Texture>();
      scene.traverse((obj) => {
        const node = obj as {
          geometry?: THREE.BufferGeometry;
          material?: THREE.Material | THREE.Material[];
        };
        if (node.geometry && !disposedGeos.has(node.geometry)) {
          node.geometry.dispose();
          disposedGeos.add(node.geometry);
        }
        if (node.material) {
          const mats = Array.isArray(node.material) ? node.material : [node.material];
          for (const mat of mats) {
            for (const val of Object.values(mat)) {
              if (val && typeof val === 'object' && 'isTexture' in val) {
                const tex = val as THREE.Texture;
                if (!disposedTexs.has(tex)) {
                  tex.dispose();
                  disposedTexs.add(tex);
                }
              }
            }
            if (!disposedMats.has(mat)) {
              mat.dispose();
              disposedMats.add(mat);
            }
          }
        }
      });
      renderer.dispose();
      container.replaceChildren();
    };
  }, []);

  const recentArcs: GossipSyncArc[] = snapshot.syncArcs.slice(-6);
  const presetLabels: Record<CameraPreset, string> = {
    CAUSAL_DAG: copy.camCausalDag,
    REPLICA_TOP: copy.camReplicaTop,
    MERGE_BRIDGE: copy.camMergeBridge
  };

  return (
    <div>
      <div className="scene-wrapper">
        {webglUnavailable ? (
          <div style={{ padding: 20, height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
            <div style={{ fontFamily: 'var(--font-mono)', fontSize: 12, marginBottom: 10, color: 'var(--indigo)' }}>
              WEBGL FALLBACK // 2D CAUSAL REPLICA MESH PROJECTION
            </div>
            <svg viewBox="0 0 860 280" style={{ width: '100%', height: 280, background: '#ffffff', border: '1px solid #d4cfc7' }}>
              {(['SGN', 'TYO', 'SFO'] as const).map((rId, idx) => {
                const y = 56 + idx * 84;
                return (
                  <g key={rId}>
                    <line x1="60" y1={y} x2="740" y2={y} stroke="#d4cfc7" strokeWidth="2" />
                    <text x="14" y={y + 4} fontSize="11" fontFamily="JetBrains Mono" fill="#1c1917" fontWeight="700">
                      {rId}
                    </text>
                    <rect
                      x="748"
                      y={y - 18}
                      width="90"
                      height="36"
                      fill={snapshot.converged ? '#ecfdf5' : '#fef2f2'}
                      stroke={snapshot.converged ? '#059669' : '#dc2626'}
                      strokeWidth="1.5"
                    />
                    <text x="760" y={y + 4} fontSize="10" fontFamily="JetBrains Mono" fill="#1c1917">
                      {snapshot.replicas[rId]?.stateHash.slice(0, 8)}
                    </text>
                  </g>
                );
              })}
              {snapshot.partitioned && (
                <>
                  <line x1="60" y1="98" x2="740" y2="98" stroke="#dc2626" strokeWidth="2" strokeDasharray="6 4" />
                  <line x1="60" y1="182" x2="740" y2="182" stroke="#dc2626" strokeWidth="2" strokeDasharray="6 4" />
                </>
              )}
            </svg>
          </div>
        ) : (
          <div ref={hostRef} className="scene-canvas-host" aria-label="3D Causal Vector-Clock DAG and 3-Replica Sync Mesh" />
        )}

        <div className="scene-hud-top-left">
          <span
            className={`fps-telemetry-pill ${isPaused ? 'paused' : ''}`}
            title={locale === 'VI' ? 'Tần số khung hình 3D trực tiếp' : 'Live 3D Frame Telemetry'}
          >
            <span className="fps-dot" aria-hidden="true" />
            <span ref={fpsPillRef}>{isPaused ? 'PAUSED | 0.0 ms' : '60 FPS | 16.7 ms'}</span>
          </span>
          {(['CAUSAL_DAG', 'REPLICA_TOP', 'MERGE_BRIDGE'] as CameraPreset[]).map((key) => (
            <button
              key={key}
              type="button"
              className={`btn btn-sm ${preset === key ? 'btn-active' : ''}`}
              onClick={() => setPreset(key)}
            >
              {presetLabels[key]}
            </button>
          ))}
          {onTogglePause && (
            <button
              type="button"
              className={`btn btn-sm ${isPaused ? 'btn-amber' : ''}`}
              onClick={onTogglePause}
              title="Space"
              aria-pressed={isPaused}
            >
              {isPaused ? (locale === 'VI' ? 'CHẠY' : 'PLAY') : locale === 'VI' ? 'DỪNG' : 'PAUSE'}
            </button>
          )}
          {onResetCamera && (
            <button
              type="button"
              className="btn btn-sm"
              onClick={onResetCamera}
              title="R"
            >
              {locale === 'VI' ? 'ĐẶT LẠI' : 'RESET'}
            </button>
          )}
        </div>

        <div className="scene-hud-inspector">
          <div style={{ fontWeight: 700, color: 'var(--indigo)', marginBottom: 6, letterSpacing: '0.06em' }}>
            {selectedOp ? `OP INSPECTOR // ${selectedOp.opId}` : copy.hudMeshTelemetry}
          </div>
          {selectedOp ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4, color: 'var(--ink-secondary)' }}>
              <div>
                REPLICA: <strong style={{ color: 'var(--ink-primary)' }}>{selectedOp.replicaId}</strong> (
                {REPLICA_LABELS[selectedOp.replicaId] ?? selectedOp.replicaId})
              </div>
              <div>
                KIND: <strong style={{ color: 'var(--ink-primary)' }}>{selectedOp.kind}</strong>
              </div>
              <div>
                HLC: {selectedOp.hlc.physicalMs}:{selectedOp.hlc.logical}:{selectedOp.hlc.replicaId}
              </div>
              <div>
                PARENTS: {selectedOp.parentOpIds.length > 0 ? selectedOp.parentOpIds.slice(0, 2).join(', ') : 'ROOT'}
              </div>
              {selectedOp.charValue !== undefined && <div>CHAR: &quot;{selectedOp.charValue}&quot;</div>}
              {selectedOp.elementId && <div>ELEMENT: {selectedOp.elementId}</div>}
              <button
                type="button"
                className="btn btn-sm"
                style={{ marginTop: 4 }}
                onClick={() => setSelectedOp(null)}
              >
                {copy.hudClearSelection}
              </button>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4, color: 'var(--ink-secondary)' }}>
              <div>{copy.hudLanes}</div>
              <div>{copy.hudClickHint}</div>
              <div>{copy.hudOrbitHint}</div>
              <div>
                {copy.hudSyncArcs}{' '}
                <strong style={{ color: 'var(--forest)' }}>
                  {recentArcs.reduce((acc, a) => acc + a.opsTransferred, 0)} {copy.hudOpsGossiped}
                </strong>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Dedicated Non-Occluding Legend Strip */}
      <div className="scene-legend-bar">
        <span className="legend-item">
          <span className="legend-swatch" style={{ background: '#3730A3' }} />
          {copy.legendCausal}
        </span>
        <span className="legend-item">
          <span className="legend-swatch" style={{ background: '#DC2626' }} />
          {copy.legendTombstone}
        </span>
        <span className="legend-item">
          <span className="legend-swatch" style={{ background: '#D97706' }} />
          {copy.legendBarrier}
        </span>
        <span className="legend-item">
          <span className="legend-swatch" style={{ background: '#059669' }} />
          {copy.legendGossip}
        </span>
      </div>
    </div>
  );
};
