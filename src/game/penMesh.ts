import * as THREE from 'three';
import { createTrimaxGraphicTexture } from './deskTexture';
import { getPenSpec } from './pens';

let sharedTrimaxTex: THREE.CanvasTexture | null = null;

function getTrimaxTexture(maxAnisotropy: number): THREE.CanvasTexture {
  if (!sharedTrimaxTex) {
    sharedTrimaxTex = createTrimaxGraphicTexture(maxAnisotropy);
  }
  return sharedTrimaxTex;
}

/**
 * Composite 5-12 part 3D pen Group using fast MeshStandardMaterial PBR
 * (safe and crisp on both mobile GPUs and desktop without heavy clearcoat stalls).
 */
export function buildPenMesh(
  penId: string,
  maxAnisotropy: number
): THREE.Group {
  const spec = getPenSpec(penId);
  const root = new THREE.Group();
  const body = new THREE.Group();
  const r = spec.isDoubleBarrel ? spec.simRadius * 0.52 : spec.simRadius;
  body.position.y = r;
  root.add(body);

  const len = spec.simLength;

  const chromeMat = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    metalness: 0.9,
    roughness: 0.16,
  });

  const darkTipMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    metalness: 0.55,
    roughness: 0.28,
  });

  const rubberMat = new THREE.MeshStandardMaterial({
    color: 0x18181b,
    metalness: 0.05,
    roughness: 0.86,
  });

  const addSingleStandardPen = (
    target: THREE.Group,
    opts: {
      barrelMat: THREE.Material;
      capMat: THREE.Material;
      gripMat?: THREE.Material;
      tailMat?: THREE.Material;
      clipMat?: THREE.Material;
      hasRibs?: boolean;
      hasCollar?: boolean;
      collarColor?: number;
      zOffset?: number;
      radius: number;
      totalLen: number;
    }
  ) => {
    const g = new THREE.Group();
    if (opts.zOffset) g.position.z = opts.zOffset;

    const rad = opts.radius;
    const tipLen = opts.totalLen * 0.11;
    const gripLen = opts.totalLen * 0.22;
    const mainBarrelLen = opts.totalLen * 0.42;
    const capLen = opts.totalLen * 0.25;

    const nibGeo = new THREE.ConeGeometry(rad * 0.22, tipLen * 0.45, 14);
    nibGeo.rotateZ(-Math.PI / 2);
    const nib = new THREE.Mesh(nibGeo, darkTipMat);
    nib.position.x = opts.totalLen * 0.5 - tipLen * 0.22;
    nib.castShadow = true;
    g.add(nib);

    const coneGeo = new THREE.CylinderGeometry(
      rad * 0.24,
      rad * 0.94,
      tipLen * 0.85,
      20
    );
    coneGeo.rotateZ(-Math.PI / 2);
    const cone = new THREE.Mesh(coneGeo, chromeMat);
    cone.position.x = opts.totalLen * 0.5 - tipLen * 0.72;
    cone.castShadow = true;
    g.add(cone);

    const gripGeo = new THREE.CylinderGeometry(rad * 1.02, rad * 0.98, gripLen, 20);
    gripGeo.rotateZ(-Math.PI / 2);
    const grip = new THREE.Mesh(gripGeo, opts.gripMat ?? opts.barrelMat);
    grip.position.x = opts.totalLen * 0.5 - tipLen - gripLen * 0.5;
    grip.castShadow = true;
    grip.receiveShadow = true;
    g.add(grip);

    if (opts.hasRibs) {
      for (let i = -2; i <= 2; i++) {
        const ringGeo = new THREE.TorusGeometry(rad * 1.03, rad * 0.08, 6, 18);
        ringGeo.rotateY(Math.PI / 2);
        const ring = new THREE.Mesh(ringGeo, rubberMat);
        ring.position.x = grip.position.x + i * (gripLen * 0.16);
        g.add(ring);
      }
    }

    const barrelGeo = new THREE.CylinderGeometry(rad, rad * 0.96, mainBarrelLen, 20);
    barrelGeo.rotateZ(-Math.PI / 2);
    const barrel = new THREE.Mesh(barrelGeo, opts.barrelMat);
    barrel.position.x =
      opts.totalLen * 0.5 - tipLen - gripLen - mainBarrelLen * 0.5;
    barrel.castShadow = true;
    barrel.receiveShadow = true;
    g.add(barrel);

    if (opts.hasCollar) {
      const colGeo = new THREE.CylinderGeometry(rad * 1.07, rad * 1.07, 0.08, 20);
      colGeo.rotateZ(-Math.PI / 2);
      const colMat = new THREE.MeshStandardMaterial({
        color: opts.collarColor ?? 0x2563eb,
        metalness: 0.45,
        roughness: 0.24,
      });
      const col = new THREE.Mesh(colGeo, colMat);
      col.position.x =
        opts.totalLen * 0.5 - tipLen - gripLen - mainBarrelLen + 0.02;
      g.add(col);
    }

    const capGeo = new THREE.CylinderGeometry(rad * 1.06, rad * 1.12, capLen, 20);
    capGeo.rotateZ(-Math.PI / 2);
    const cap = new THREE.Mesh(capGeo, opts.capMat);
    cap.position.x = -opts.totalLen * 0.5 + capLen * 0.5 + 0.04;
    cap.castShadow = true;
    cap.receiveShadow = true;
    g.add(cap);

    const domeGeo = new THREE.CylinderGeometry(rad * 0.72, rad * 1.06, 0.09, 20);
    domeGeo.rotateZ(-Math.PI / 2);
    const dome = new THREE.Mesh(domeGeo, opts.tailMat ?? opts.capMat);
    dome.position.x = -opts.totalLen * 0.5 + 0.02;
    dome.castShadow = true;
    g.add(dome);

    const clipGroup = new THREE.Group();
    const clipBaseGeo = new THREE.BoxGeometry(capLen * 0.85, rad * 0.24, rad * 0.36);
    const clipMesh = new THREE.Mesh(clipBaseGeo, opts.clipMat ?? chromeMat);
    clipMesh.position.set(cap.position.x + capLen * 0.08, rad * 1.22, 0);
    clipMesh.castShadow = true;
    clipGroup.add(clipMesh);

    const clipTipGeo = new THREE.BoxGeometry(rad * 0.35, rad * 0.28, rad * 0.34);
    const clipTip = new THREE.Mesh(clipTipGeo, opts.clipMat ?? chromeMat);
    clipTip.position.set(cap.position.x + capLen * 0.45, rad * 1.08, 0);
    clipGroup.add(clipTip);
    g.add(clipGroup);

    target.add(g);
  };

  if (penId === 'butterflow') {
    const barrelMat = new THREE.MeshStandardMaterial({
      color: 0x2563eb,
      roughness: 0.14,
      metalness: 0.16,
    });
    const gripMat = new THREE.MeshStandardMaterial({
      color: 0x3b82f6,
      roughness: 0.28,
      metalness: 0.1,
    });
    const capMat = new THREE.MeshStandardMaterial({
      color: 0x1d4ed8,
      roughness: 0.16,
      metalness: 0.18,
    });
    addSingleStandardPen(body, {
      barrelMat,
      capMat,
      gripMat,
      clipMat: capMat,
      hasRibs: true,
      hasCollar: true,
      collarColor: 0x93c5fd,
      radius: r,
      totalLen: len,
    });
  } else if (penId === 'achiever') {
    const barrelMat = new THREE.MeshStandardMaterial({
      color: 0xd1d5db,
      metalness: 0.85,
      roughness: 0.2,
    });
    const capMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      metalness: 0.35,
      roughness: 0.32,
    });
    addSingleStandardPen(body, {
      barrelMat,
      capMat,
      gripMat: rubberMat,
      hasRibs: true,
      hasCollar: true,
      collarColor: 0x94a3b8,
      radius: r,
      totalLen: len,
    });
  } else if (penId === 'uniball') {
    const barrelMat = new THREE.MeshStandardMaterial({
      color: 0xcbd5e1,
      metalness: 0.22,
      roughness: 0.36,
    });
    const capMat = new THREE.MeshStandardMaterial({
      color: 0x262626,
      metalness: 0.18,
      roughness: 0.34,
    });
    addSingleStandardPen(body, {
      barrelMat,
      capMat,
      gripMat: barrelMat,
      hasCollar: true,
      collarColor: 0x2563eb,
      radius: r,
      totalLen: len,
    });
  } else if (penId === 'reynolds') {
    const barrelMat = new THREE.MeshStandardMaterial({
      color: 0xf8fafc,
      roughness: 0.18,
      metalness: 0.08,
    });
    const capMat = new THREE.MeshStandardMaterial({
      color: 0x1d4ed8,
      roughness: 0.2,
      metalness: 0.12,
    });
    addSingleStandardPen(body, {
      barrelMat,
      capMat,
      gripMat: barrelMat,
      tailMat: capMat,
      clipMat: capMat,
      hasCollar: true,
      collarColor: 0x1e3a8a,
      radius: r,
      totalLen: len,
    });
  } else if (penId === 'parker') {
    const steelMat = new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      metalness: 0.94,
      roughness: 0.16,
    });
    const goldMat = new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      metalness: 0.92,
      roughness: 0.2,
    });
    addSingleStandardPen(body, {
      barrelMat: steelMat,
      capMat: steelMat,
      gripMat: steelMat,
      clipMat: goldMat,
      hasCollar: true,
      collarColor: 0xf59e0b,
      radius: r,
      totalLen: len,
    });
  } else {
    const graphicMat = new THREE.MeshStandardMaterial({
      map: getTrimaxTexture(maxAnisotropy),
      roughness: 0.22,
      metalness: 0.25,
    });
    const capMat = new THREE.MeshStandardMaterial({
      color: 0x0f172a,
      metalness: 0.25,
      roughness: 0.35,
    });
    const offset = spec.barrelOffset ?? 0.12;
    addSingleStandardPen(body, {
      barrelMat: graphicMat,
      capMat,
      gripMat: rubberMat,
      zOffset: -offset,
      radius: r,
      totalLen: len,
    });
    addSingleStandardPen(body, {
      barrelMat: graphicMat,
      capMat,
      gripMat: rubberMat,
      zOffset: offset,
      radius: r,
      totalLen: len,
    });

    const whiteTapeMat = new THREE.MeshStandardMaterial({
      color: 0xf1f5f9,
      roughness: 0.72,
      metalness: 0.04,
    });
    const blackTapeMat = new THREE.MeshStandardMaterial({
      color: 0x111827,
      roughness: 0.78,
      metalness: 0.04,
    });
    const tapePositions = [-0.78, -0.58, 0.36, 0.56];
    tapePositions.forEach((tx, idx) => {
      const tapeGeo = new THREE.BoxGeometry(0.18, r * 2.15, offset * 2 + r * 2.15);
      const tape = new THREE.Mesh(
        tapeGeo,
        idx % 2 === 0 ? whiteTapeMat : blackTapeMat
      );
      tape.position.set(tx, 0, 0);
      tape.castShadow = true;
      tape.receiveShadow = true;
      body.add(tape);
    });
  }

  return root;
}
