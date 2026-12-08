import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { createChalkboardTexture, createDeskTextures } from './deskTexture';
import { buildPenMesh } from './penMesh';
import { DESK_DEPTH, DESK_WIDTH } from './physics';
import { getPenSpec } from './pens';
import {
  ALL_SLOTS,
  AimPreview,
  ArenaMode,
  CameraPreset,
  PenBody,
  PlayerSlot,
  ShotMode,
} from './types';

const SLOT_HEX_COLORS: Record<PlayerSlot, number> = {
  p1: 0x22c55e,
  p2: 0xf59e0b,
  p3: 0x38bdf8,
  p4: 0xfb7185,
};

export interface SceneCallbacks {
  onAimChange: (preview: AimPreview | null) => void;
  onFlickCommit: (
    dirX: number,
    dirZ: number,
    power: number,
    hitOffset: number
  ) => void;
}

const _vec3 = new THREE.Vector3();
const _targetVec = new THREE.Vector3();
const _raycaster = new THREE.Raycaster();
const _ndc = new THREE.Vector2();
const _deskPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

interface SparkParticle {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
}

interface ShockwaveRing {
  mesh: THREE.Mesh;
  life: number;
  maxLife: number;
}

interface TrailDot {
  mesh: THREE.Mesh;
  life: number;
  maxLife: number;
}

export class PenFightScene {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer | null = null;
  private fallbackCanvas: HTMLCanvasElement | null = null;
  private fallbackCtx: CanvasRenderingContext2D | null = null;
  private useFallback2D = false;

  private scene!: THREE.Scene;
  private camera!: THREE.PerspectiveCamera;
  private isSoftwareGl = false;
  private isMobileGpu = false;
  private maxAnisotropy = 1;
  private frameId = 0;
  private disposed = false;

  // Pen meshes for up to 4 players
  private penRigs = new Map<
    PlayerSlot,
    { root: THREE.Group; tilt: THREE.Group; penId: string }
  >();

  // Showcase pen mesh
  private showcaseGroup = new THREE.Group();
  private showcasePenId = 'butterflow';
  private showcaseSpinAngle = 0.18;
  private showcaseDragging = false;
  private showcaseLastX = 0;

  // Arena School Wall mesh & animated classroom clock hands
  private schoolWallMesh!: THREE.Mesh;
  private dustPoints!: THREE.Points;
  private clockMinuteHand: THREE.Object3D | null = null;
  private clockHourHand: THREE.Object3D | null = null;

  // Aim visuals (crisp white arrow + translucent amber cone + dotted trajectory + pull ring & spin arc)
  private aimGroup = new THREE.Group();
  private aimConeMesh!: THREE.Mesh;
  private aimArrowShaft!: THREE.Mesh;
  private aimArrowHead!: THREE.Mesh;
  private hitRing!: THREE.Mesh;
  private pullRing!: THREE.Mesh;
  private pullTether!: THREE.Mesh;
  private spinArc!: THREE.Mesh;
  private aimDots: THREE.Mesh[] = [];
  private activeGlowRing!: THREE.Mesh;
  private shotMode: ShotMode = 'flick';

  // Dynamic VFX Pools
  private sparks: SparkParticle[] = [];
  private shockwaves: ShockwaveRing[] = [];
  private trails: TrailDot[] = [];
  private lastTrailAt = 0;
  private sparkGeo = new THREE.SphereGeometry(0.05, 6, 6);
  private sparkMat = new THREE.MeshBasicMaterial({ color: 0xfef08a });
  private chalkDustGeo = new THREE.SphereGeometry(0.08, 6, 6);
  private chalkDustMat = new THREE.MeshBasicMaterial({
    color: 0xf5f0e1,
    transparent: true,
    opacity: 0.52,
  });
  private shockGeo = new THREE.RingGeometry(0.25, 0.42, 28);
  private trailGeo = new THREE.CircleGeometry(0.11, 14);

  // Camera state
  private cameraPreset: CameraPreset = 'side';
  private viewFlipped = false;
  private forceRotated = false;
  private mode: 'match' | 'showcase' | 'lobby' = 'lobby';
  private camPos = new THREE.Vector3(1.5, 7.0, 10.5);
  private camLook = new THREE.Vector3(-1.2, 0, 0);
  private shakeIntensity = 0;
  private introActive = false;
  private introTimer = 0;
  private introCutApplied = false;
  private readonly introShot1Duration = 1.25;
  private readonly introTotalDuration = 2.65;
  private knockoutCam: { x: number; z: number; remaining: number } | null = null;

  // Pointer drag-aim state
  private canControlPlayer: PlayerSlot | null = null;
  private activePensState: PenBody[] = [];
  private dragActive = false;
  private dragPointerId: number | null = null;
  private dragHitOffset = 0;
  private dragOriginWorld = new THREE.Vector3();
  private dragCurrentWorld = new THREE.Vector3();
  private callbacks: SceneCallbacks;

  private clock = new THREE.Clock();
  private onFrameTick?: (dt: number) => void;

  constructor(
    container: HTMLElement,
    callbacks: SceneCallbacks,
    onFrameTick?: (dt: number) => void
  ) {
    this.container = container;
    this.callbacks = callbacks;
    this.onFrameTick = onFrameTick;

    this.isMobileGpu =
      /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) ||
      window.innerWidth < 768;

    this.shockGeo.rotateX(-Math.PI / 2);
    this.trailGeo.rotateX(-Math.PI / 2);

    this.initRendererOrFallback();
    this.startLoop();
  }

  private initRendererOrFallback() {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;

    try {
      const renderer = new THREE.WebGLRenderer({
        antialias: !this.isMobileGpu,
        powerPreference: this.isMobileGpu ? 'default' : 'high-performance',
      });
      const gl = renderer.getContext();
      if (!gl) {
        renderer.dispose();
        this.activate2DFallback();
        return;
      }

      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
      const gpu = String(gl.getParameter(param) || '');
      this.isSoftwareGl =
        /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);

      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.12;
      renderer.setPixelRatio(
        this.isSoftwareGl
          ? 1
          : this.isMobileGpu
          ? Math.min(window.devicePixelRatio, 1.5)
          : Math.min(window.devicePixelRatio, 2)
      );
      renderer.shadowMap.enabled = !this.isSoftwareGl;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;

      this.maxAnisotropy = Math.min(
        this.isMobileGpu ? 4 : 8,
        renderer.capabilities.getMaxAnisotropy()
      );

      renderer.setSize(w, h);
      renderer.domElement.style.display = 'block';
      renderer.domElement.style.width = '100%';
      renderer.domElement.style.height = '100%';
      renderer.domElement.style.touchAction = 'none';
      this.container.appendChild(renderer.domElement);
      this.renderer = renderer;

      renderer.domElement.addEventListener('webglcontextlost', (e) => {
        e.preventDefault();
        this.activate2DFallback();
      });
      renderer.domElement.addEventListener('webglcontextrestored', () => {
        if (this.fallbackCanvas && this.fallbackCanvas.parentElement) {
          this.fallbackCanvas.parentElement.removeChild(this.fallbackCanvas);
        }
        this.useFallback2D = false;
      });

      this.buildScene(w, h);
      this.bindEvents(renderer.domElement);
    } catch {
      this.activate2DFallback();
    }
  }

  private activate2DFallback() {
    if (this.useFallback2D) return;
    this.useFallback2D = true;

    if (this.renderer && this.renderer.domElement.parentElement === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }

    const canvas = document.createElement('canvas');
    canvas.style.display = 'block';
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.style.touchAction = 'none';
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    canvas.width = Math.floor(w * dpr);
    canvas.height = Math.floor(h * dpr);
    this.container.appendChild(canvas);
    this.fallbackCanvas = canvas;
    this.fallbackCtx = canvas.getContext('2d');
    this.bindEvents(canvas);
  }

  private buildScene(w: number, h: number) {
    if (!this.renderer) return;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0xd5cbbd);
    this.scene.fog = new THREE.Fog(0xd5cbbd, 24, 62);

    try {
      const pmrem = new THREE.PMREMGenerator(this.renderer);
      this.scene.environment = pmrem.fromScene(
        new RoomEnvironment(),
        0.04
      ).texture;
      pmrem.dispose();
    } catch {
      // Fallback if PMREM fails
    }

    this.camera = new THREE.PerspectiveCamera(44, w / h, 0.1, 100);
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camLook);

    // Warm classroom sunlight streaming through tall windows + cool ambient bounce
    const hemi = new THREE.HemisphereLight(0xfffbeb, 0x3b2a1e, 0.92);
    this.scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xfff3df, 2.0);
    keyLight.position.set(8, 13, -7);
    keyLight.castShadow = !this.isSoftwareGl;
    const shadowRes = this.isMobileGpu ? 1024 : 2048;
    keyLight.shadow.mapSize.set(shadowRes, shadowRes);
    keyLight.shadow.camera.near = 2;
    keyLight.shadow.camera.far = 36;
    keyLight.shadow.camera.left = -9.5;
    keyLight.shadow.camera.right = 9.5;
    keyLight.shadow.camera.top = 7.5;
    keyLight.shadow.camera.bottom = -7.5;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    this.scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0xe0f2fe, 0.65);
    rimLight.position.set(-10, 7, 9);
    this.scene.add(rimLight);

    this.schoolWallMesh = this.buildClassroomEnvironment();
    this.scene.add(this.schoolWallMesh);

    // Sunlit classroom dust motes
    const dustCount = 44;
    const dustPositions = new Float32Array(dustCount * 3);
    for (let i = 0; i < dustCount; i++) {
      dustPositions[i * 3] = (Math.random() - 0.5) * 16;
      dustPositions[i * 3 + 1] = 0.6 + Math.random() * 5.5;
      dustPositions[i * 3 + 2] = (Math.random() - 0.5) * 12;
    }
    const dustGeo = new THREE.BufferGeometry();
    dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPositions, 3));
    this.dustPoints = new THREE.Points(
      dustGeo,
      new THREE.PointsMaterial({
        color: 0xfef3c7,
        size: 0.055,
        transparent: true,
        opacity: 0.45,
      })
    );
    this.scene.add(this.dustPoints);

    const defaultPens: Record<PlayerSlot, string> = {
      p1: 'butterflow',
      p2: 'achiever',
      p3: 'uniball',
      p4: 'reynolds',
    };
    ALL_SLOTS.forEach((slot) => {
      const root = new THREE.Group();
      const tilt = new THREE.Group();
      root.add(tilt);
      if (slot === 'p3' || slot === 'p4') {
        root.visible = false;
      }
      this.scene.add(root);
      this.penRigs.set(slot, { root, tilt, penId: defaultPens[slot] });
      this.rebuildPenMesh(slot, defaultPens[slot]);
    });

    this.showcaseGroup.position.set(0, 0, 0);
    this.showcaseGroup.visible = false;
    this.scene.add(this.showcaseGroup);
    this.setShowcasePen(this.showcasePenId);

    // Translucent varsity-amber directional cone
    const coneGeo = new THREE.BufferGeometry();
    const coneVerts = new Float32Array([
      0, 0, -0.05,
      1, 0, 0.36,
      1, 0, -0.36,
      0, 0, -0.05,
      0, 0, 0.05,
      1, 0, 0.36,
    ]);
    coneGeo.setAttribute('position', new THREE.BufferAttribute(coneVerts, 3));
    coneGeo.computeVertexNormals();
    this.aimConeMesh = new THREE.Mesh(
      coneGeo,
      new THREE.MeshBasicMaterial({
        color: 0xf59e0b,
        transparent: true,
        opacity: 0.38,
        side: THREE.DoubleSide,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
      })
    );
    this.aimConeMesh.position.y = 0.022;

    // Crisp White Directional Shaft + Arrowhead
    const shaftGeo = new THREE.PlaneGeometry(1, 0.055);
    shaftGeo.rotateX(-Math.PI / 2);
    shaftGeo.translate(0.5, 0, 0);
    this.aimArrowShaft = new THREE.Mesh(
      shaftGeo,
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.94,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
      })
    );
    this.aimArrowShaft.position.y = 0.028;

    const headGeo = new THREE.ConeGeometry(0.18, 0.42, 3);
    headGeo.rotateZ(-Math.PI / 2);
    headGeo.scale(1, 0.1, 1);
    this.aimArrowHead = new THREE.Mesh(
      headGeo,
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.98,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -3,
      })
    );
    this.aimArrowHead.position.y = 0.03;

    const hitGeo = new THREE.RingGeometry(0.11, 0.18, 24);
    hitGeo.rotateX(-Math.PI / 2);
    this.hitRing = new THREE.Mesh(
      hitGeo,
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
        side: THREE.DoubleSide,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
      })
    );
    this.hitRing.position.y = 0.029;

    // Pull-back handle ring + tether line (reference Image 4)
    const pullRingGeo = new THREE.RingGeometry(0.14, 0.21, 24);
    pullRingGeo.rotateX(-Math.PI / 2);
    this.pullRing = new THREE.Mesh(
      pullRingGeo,
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.95,
        side: THREE.DoubleSide,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
      })
    );
    this.pullRing.position.y = 0.029;

    const tetherGeo = new THREE.PlaneGeometry(1, 0.032);
    tetherGeo.rotateX(-Math.PI / 2);
    tetherGeo.translate(0.5, 0, 0);
    this.pullTether = new THREE.Mesh(
      tetherGeo,
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.78,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
      })
    );
    this.pullTether.position.y = 0.026;

    // Curved spin arc around pen (reference Image 4)
    const arcGeo = new THREE.RingGeometry(1.18, 1.24, 32, 1, -Math.PI * 0.45, Math.PI * 0.9);
    arcGeo.rotateX(-Math.PI / 2);
    this.spinArc = new THREE.Mesh(
      arcGeo,
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.78,
        side: THREE.DoubleSide,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
      })
    );
    this.spinArc.position.y = 0.024;

    // 10 small evenly spaced white trajectory dots with subtle end fade
    const dotGeo = new THREE.CircleGeometry(0.052, 12);
    dotGeo.rotateX(-Math.PI / 2);
    for (let i = 0; i < 10; i++) {
      const dot = new THREE.Mesh(
        dotGeo,
        new THREE.MeshBasicMaterial({
          color: 0xffffff,
          transparent: true,
          opacity: Math.max(0.18, 0.9 - i * 0.075),
          depthWrite: false,
          polygonOffset: true,
          polygonOffsetFactor: -2,
        })
      );
      dot.position.y = 0.027;
      this.aimDots.push(dot);
      this.aimGroup.add(dot);
    }

    const activeRingGeo = new THREE.RingGeometry(0.36, 0.44, 32);
    activeRingGeo.rotateX(-Math.PI / 2);
    this.activeGlowRing = new THREE.Mesh(
      activeRingGeo,
      new THREE.MeshBasicMaterial({
        color: 0xfbbf24,
        transparent: true,
        opacity: 0.8,
        side: THREE.DoubleSide,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
      })
    );
    this.activeGlowRing.position.y = 0.016;
    this.activeGlowRing.visible = false;
    this.scene.add(this.activeGlowRing);

    this.aimGroup.add(
      this.aimConeMesh,
      this.aimArrowShaft,
      this.aimArrowHead,
      this.hitRing,
      this.pullRing,
      this.pullTether,
      this.spinArc
    );
    this.aimGroup.visible = false;
    this.scene.add(this.aimGroup);
  }

  private buildClassroomEnvironment(): THREE.Mesh {
    const deskTextures = createDeskTextures(this.maxAnisotropy, this.isMobileGpu);

    const topGeo = new THREE.BoxGeometry(DESK_WIDTH, 0.36, DESK_DEPTH);
    const topMat = new THREE.MeshStandardMaterial({
      map: deskTextures.map,
      roughnessMap: deskTextures.roughnessMap,
      bumpMap: deskTextures.bumpMap,
      bumpScale: 0.016,
      roughness: 0.48,
      metalness: 0.05,
    });
    const deskTop = new THREE.Mesh(topGeo, topMat);
    deskTop.position.set(0, -0.18, 0);
    deskTop.receiveShadow = true;
    deskTop.castShadow = true;
    this.scene.add(deskTop);

    const trimMat = new THREE.MeshStandardMaterial({
      color: 0x45220d,
      roughness: 0.65,
    });
    const apron = new THREE.Mesh(
      new THREE.BoxGeometry(DESK_WIDTH - 0.16, 0.24, DESK_DEPTH - 0.16),
      trimMat
    );
    apron.position.set(0, -0.45, 0);
    this.scene.add(apron);

    const metalMat = new THREE.MeshStandardMaterial({
      color: 0x262626,
      metalness: 0.72,
      roughness: 0.38,
    });
    const legGeo = new THREE.BoxGeometry(0.32, 3.3, 0.32);
    [
      [-DESK_WIDTH / 2 + 0.55, -1.95, -DESK_DEPTH / 2 + 0.45],
      [DESK_WIDTH / 2 - 0.55, -1.95, -DESK_DEPTH / 2 + 0.45],
      [-DESK_WIDTH / 2 + 0.55, -1.95, DESK_DEPTH / 2 - 0.45],
      [DESK_WIDTH / 2 - 0.55, -1.95, DESK_DEPTH / 2 - 0.45],
    ].forEach(([lx, ly, lz]) => {
      const leg = new THREE.Mesh(legGeo, metalMat);
      leg.position.set(lx, ly, lz);
      this.scene.add(leg);
    });

    const shelf = new THREE.Mesh(
      new THREE.BoxGeometry(DESK_WIDTH - 1.1, 0.16, DESK_DEPTH - 1.4),
      trimMat
    );
    shelf.position.set(0, -1.15, 0);
    this.scene.add(shelf);

    // Classroom tiled floor
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(80, 80),
      new THREE.MeshStandardMaterial({
        color: 0x80776d,
        roughness: 0.85,
        metalness: 0.05,
      })
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -3.65;
    floor.receiveShadow = true;
    this.scene.add(floor);

    // Classroom Side Wall + Bright Sunlit Window Wall (visible behind desk in frames 00:05, 00:15, 00:20!)
    const wallMat = new THREE.MeshStandardMaterial({
      color: 0xd8cec0,
      roughness: 0.9,
    });
    // Back wall (lower half below window sill)
    const backLowerWall = new THREE.Mesh(
      new THREE.BoxGeometry(68, 5.2, 0.6),
      wallMat
    );
    backLowerWall.position.set(0, -1.0, -21);
    this.scene.add(backLowerWall);

    // Upper header above windows
    const backUpperWall = new THREE.Mesh(
      new THREE.BoxGeometry(68, 5.5, 0.6),
      wallMat
    );
    backUpperWall.position.set(0, 12.2, -21);
    this.scene.add(backUpperWall);

    // Bright sunlit sky pane behind classroom windows
    const windowGlowMat = new THREE.MeshBasicMaterial({ color: 0xfef9c3 });
    const skyBackdrop = new THREE.Mesh(
      new THREE.PlaneGeometry(54, 9),
      windowGlowMat
    );
    skyBackdrop.position.set(0, 5.6, -21.8);
    this.scene.add(skyBackdrop);

    // Dark metal window mullions (vertical pillars visible in frames 00:05, 00:15, 00:20)
    const mullionMat = new THREE.MeshStandardMaterial({
      color: 0x292524,
      roughness: 0.5,
      metalness: 0.4,
    });
    for (let wx = -20; wx <= 20; wx += 4.0) {
      const pillar = new THREE.Mesh(
        new THREE.BoxGeometry(0.35, 8.2, 0.45),
        mullionMat
      );
      pillar.position.set(wx, 5.6, -21.1);
      this.scene.add(pillar);
    }
    // Horizontal window rail
    const railBar = new THREE.Mesh(
      new THREE.BoxGeometry(44, 0.25, 0.45),
      mullionMat
    );
    railBar.position.set(0, 5.2, -21.1);
    this.scene.add(railBar);

    // Left wall with chalkboard
    const leftWall = new THREE.Mesh(new THREE.BoxGeometry(0.6, 20, 52), wallMat);
    leftWall.position.set(-23, 6.2, -2);
    this.scene.add(leftWall);

    const boardFrame = new THREE.Mesh(
      new THREE.BoxGeometry(0.3, 7.2, 14.6),
      new THREE.MeshStandardMaterial({ color: 0x59341a, roughness: 0.65 })
    );
    boardFrame.position.set(-22.6, 5.8, -5);
    this.scene.add(boardFrame);

    const boardFace = new THREE.Mesh(
      new THREE.PlaneGeometry(13.8, 6.4),
      new THREE.MeshStandardMaterial({
        map: createChalkboardTexture(this.maxAnisotropy),
        roughness: 0.88,
      })
    );
    boardFace.rotation.y = Math.PI / 2;
    boardFace.position.set(-22.4, 5.8, -5);
    this.scene.add(boardFace);

    // Chalkboard wooden tray + wooden felt duster + 3 colored chalk sticks
    const chalkTray = new THREE.Mesh(
      new THREE.BoxGeometry(0.65, 0.2, 14.2),
      new THREE.MeshStandardMaterial({ color: 0x59341a, roughness: 0.65 })
    );
    chalkTray.position.set(-22.25, 2.25, -5);
    this.scene.add(chalkTray);

    const dusterWood = new THREE.Mesh(
      new THREE.BoxGeometry(0.32, 0.22, 1.1),
      new THREE.MeshStandardMaterial({ color: 0xa16207, roughness: 0.72 })
    );
    dusterWood.position.set(-22.15, 2.46, -2.5);
    this.scene.add(dusterWood);

    const dusterFelt = new THREE.Mesh(
      new THREE.BoxGeometry(0.34, 0.14, 1.12),
      new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.95 })
    );
    dusterFelt.position.set(-22.15, 2.38, -2.5);
    this.scene.add(dusterFelt);

    [0xfef9c3, 0xfca5a5, 0x93c5fd].forEach((chalkHex, idx) => {
      const chalk = new THREE.Mesh(
        new THREE.CylinderGeometry(0.055, 0.055, 0.45, 8),
        new THREE.MeshStandardMaterial({ color: chalkHex, roughness: 0.92 })
      );
      chalk.rotation.x = Math.PI / 2 + (idx - 1) * 0.12;
      chalk.position.set(-22.15, 2.38, -6.4 + idx * 0.62);
      this.scene.add(chalk);
    });

    // Classic Classroom Wall Clock above chalkboard
    const clockGroup = new THREE.Group();
    const clockRim = new THREE.Mesh(
      new THREE.CylinderGeometry(1.15, 1.15, 0.22, 28),
      new THREE.MeshStandardMaterial({ color: 0x1f2937, roughness: 0.45, metalness: 0.35 })
    );
    clockRim.rotation.z = Math.PI / 2;
    clockGroup.add(clockRim);

    const clockFace = new THREE.Mesh(
      new THREE.CircleGeometry(1.0, 28),
      new THREE.MeshBasicMaterial({ color: 0xf8f5ec })
    );
    clockFace.rotation.y = Math.PI / 2;
    clockFace.position.x = 0.12;
    clockGroup.add(clockFace);

    const hourPivot = new THREE.Group();
    hourPivot.position.x = 0.14;
    const hourHand = new THREE.Mesh(
      new THREE.BoxGeometry(0.03, 0.52, 0.07),
      new THREE.MeshBasicMaterial({ color: 0x111827 })
    );
    hourHand.position.y = 0.22;
    hourPivot.add(hourHand);
    clockGroup.add(hourPivot);
    this.clockHourHand = hourPivot;

    const minPivot = new THREE.Group();
    minPivot.position.x = 0.15;
    const minHand = new THREE.Mesh(
      new THREE.BoxGeometry(0.03, 0.78, 0.05),
      new THREE.MeshBasicMaterial({ color: 0xd97706 })
    );
    minHand.position.y = 0.34;
    minPivot.add(minHand);
    clockGroup.add(minPivot);
    this.clockMinuteHand = minPivot;

    clockGroup.position.set(-22.55, 11.1, -5);
    this.scene.add(clockGroup);

    // Subtle sunlit window beam shafts streaming into the classroom
    const beamMat = new THREE.MeshBasicMaterial({
      color: 0xfef3c7,
      transparent: true,
      opacity: 0.075,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    [-8.5, 6.5].forEach((bx) => {
      const beam = new THREE.Mesh(new THREE.PlaneGeometry(5.8, 17), beamMat);
      beam.position.set(bx, 4.2, -13.5);
      beam.rotation.x = -0.62;
      beam.rotation.z = -0.14;
      this.scene.add(beam);
    });

    // Rows of classroom benches & chairs in background + subtle school props on background desks
    const bgWoodMat = new THREE.MeshStandardMaterial({
      color: 0x7c431e,
      roughness: 0.66,
    });
    const benchCoords = [
      [-12, -10.5],
      [0, -10.5],
      [12, -10.5],
      [-12, -15.6],
      [0, -15.6],
      [12, -15.6],
      [14.5, 0.5],
      [-14.5, 0.5],
    ];
    benchCoords.forEach(([bx, bz], idx) => {
      const bench = new THREE.Group();
      const bTop = new THREE.Mesh(
        new THREE.BoxGeometry(8.2, 0.28, 4.4),
        bgWoodMat
      );
      bTop.position.y = -0.15;
      bench.add(bTop);
      const bChair = new THREE.Mesh(
        new THREE.BoxGeometry(4.0, 1.75, 0.22),
        bgWoodMat
      );
      bChair.position.set(0, 0.6, 3.3);
      bench.add(bChair);
      const bLegL = new THREE.Mesh(
        new THREE.BoxGeometry(0.24, 3.3, 0.24),
        mullionMat
      );
      bLegL.position.set(-3.6, -1.9, -1.7);
      bench.add(bLegL);
      const bLegR = new THREE.Mesh(
        new THREE.BoxGeometry(0.24, 3.3, 0.24),
        mullionMat
      );
      bLegR.position.set(3.6, -1.9, -1.7);
      bench.add(bLegR);

      // Ambient school stationery resting on background benches (never on combat desk)
      if (idx === 0 || idx === 2 || idx === 4) {
        const notebook = new THREE.Mesh(
          new THREE.BoxGeometry(1.9, 0.14, 2.4),
          new THREE.MeshStandardMaterial({
            color: idx === 2 ? 0x1e3a8a : 0x991b1b,
            roughness: 0.78,
          })
        );
        notebook.position.set(-1.3, 0.06, 0.2);
        notebook.rotation.y = 0.22 * (idx - 1);
        bench.add(notebook);

        const pages = new THREE.Mesh(
          new THREE.BoxGeometry(1.75, 0.12, 2.24),
          new THREE.MeshStandardMaterial({ color: 0xf5f5f4, roughness: 0.9 })
        );
        pages.position.set(-1.26, 0.08, 0.2);
        pages.rotation.y = notebook.rotation.y;
        bench.add(pages);
      }

      if (idx === 1 || idx === 6) {
        const tinBox = new THREE.Mesh(
          new THREE.BoxGeometry(1.95, 0.26, 0.85),
          new THREE.MeshStandardMaterial({
            color: 0x0369a1,
            metalness: 0.55,
            roughness: 0.35,
          })
        );
        tinBox.position.set(1.6, 0.12, -0.45);
        tinBox.rotation.y = -0.35;
        bench.add(tinBox);

        const ruler = new THREE.Mesh(
          new THREE.BoxGeometry(2.6, 0.04, 0.32),
          new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.62 })
        );
        ruler.position.set(-0.7, 0.02, 0.9);
        ruler.rotation.y = 0.18;
        bench.add(ruler);
      }

      bench.position.set(bx, 0, bz);
      this.scene.add(bench);
    });

    // Optional School Wall backboard rail at z = -DESK_HALF_D
    const rail = new THREE.Mesh(
      new THREE.BoxGeometry(DESK_WIDTH, 0.55, 0.28),
      new THREE.MeshStandardMaterial({
        color: 0x451a03,
        roughness: 0.6,
        metalness: 0.1,
      })
    );
    rail.position.set(0, 0.275, -DESK_DEPTH / 2 - 0.14);
    rail.castShadow = true;
    rail.receiveShadow = true;
    rail.visible = false;
    return rail;
  }

  public setArenaMode(arena: ArenaMode) {
    if (this.schoolWallMesh) {
      this.schoolWallMesh.visible = arena === 'school_wall';
    }
  }

  public setMode(mode: 'match' | 'showcase' | 'lobby') {
    this.mode = mode;
    const inShowcase = mode === 'showcase';
    this.showcaseGroup.visible = inShowcase;
    ALL_SLOTS.forEach((slot) => {
      const rig = this.penRigs.get(slot);
      if (!rig) return;
      if (inShowcase) {
        rig.root.visible = false;
      } else {
        rig.root.visible = this.activePensState.some((p) => p.id === slot);
      }
    });
    if (inShowcase) {
      this.aimGroup.visible = false;
      this.introActive = false;
      this.knockoutCam = null;
      if (this.activeGlowRing) this.activeGlowRing.visible = false;
    }
  }

  public triggerRoundIntro() {
    this.introActive = true;
    this.introTimer = 0;
    this.introCutApplied = false;
    this.knockoutCam = null;
    this.dragActive = false;
    this.dragPointerId = null;
    if (!this.useFallback2D) {
      this.aimGroup.visible = false;
      if (this.activeGlowRing) this.activeGlowRing.visible = false;
    }
    const aspect = this.camera ? Math.max(1.1, this.camera.aspect) : 16 / 9;
    const ultraWide = aspect > 1.9 ? 1.07 : 1.0;
    const penA = this.activePensState[0];
    const penB = this.activePensState[1] ?? this.activePensState[0];
    const p1x = penA?.x ?? -3.2;
    const p1z = penA?.z ?? 0;
    const p2x = penB?.x ?? 3.2;
    const p2z = penB?.z ?? 0;
    // Snap immediately to Shot 1: low diagonal angle behind Pen 1 looking toward Pen 2
    this.camPos.set(p1x - 1.65 * ultraWide, 1.68 * ultraWide, p1z + 2.35 * ultraWide);
    this.camLook.set((p1x + p2x) * 0.5 + 0.65, 0.04, (p1z + p2z) * 0.5 - 0.35);
  }

  public cancelRoundIntro() {
    this.introActive = false;
  }

  public triggerKnockoutCam(x: number, z: number, durationSec = 1.25) {
    this.knockoutCam = { x, z, remaining: durationSec };
  }

  public clearKnockoutCam() {
    this.knockoutCam = null;
  }

  public setCameraPreset(preset: CameraPreset) {
    this.cameraPreset = preset;
  }

  public setShotMode(mode: ShotMode) {
    this.shotMode = mode;
  }

  public setViewFlipped(flipped: boolean) {
    this.viewFlipped = flipped;
  }

  public setForceRotated(rotated: boolean) {
    if (this.forceRotated === rotated) return;
    this.forceRotated = rotated;
    this.onResize();
  }

  public setShowcasePen(penId: string) {
    if (this.useFallback2D) {
      this.showcasePenId = penId;
      return;
    }
    if (this.showcasePenId === penId && this.showcaseGroup.children.length > 0) {
      return;
    }
    this.showcasePenId = penId;
    while (this.showcaseGroup.children.length > 0) {
      this.showcaseGroup.remove(this.showcaseGroup.children[0]);
    }
    const mesh = buildPenMesh(penId, this.maxAnisotropy);
    mesh.scale.setScalar(1.52);
    this.showcaseGroup.add(mesh);
  }

  public rebuildPenMesh(slot: PlayerSlot, penId: string) {
    const rig = this.penRigs.get(slot);
    if (!rig) return;
    rig.penId = penId;
    if (this.useFallback2D) return;

    while (rig.tilt.children.length > 0) {
      rig.tilt.remove(rig.tilt.children[0]);
    }
    const mesh = buildPenMesh(penId, this.maxAnisotropy);
    rig.tilt.add(mesh);
  }

  public syncPens(pens: PenBody[], activePlayer: PlayerSlot | null) {
    this.activePensState = pens;
    this.canControlPlayer = activePlayer;

    const present = new Set(pens.map((p) => p.id));

    for (const pen of pens) {
      const rig = this.penRigs.get(pen.id);
      if (!rig) continue;
      if (pen.penId !== rig.penId) {
        this.rebuildPenMesh(pen.id, pen.penId);
      }
      if (!this.useFallback2D) {
        rig.root.visible = this.mode !== 'showcase';
        rig.root.position.set(pen.x, pen.y, pen.z);
        rig.root.rotation.y = -pen.angle;
        rig.tilt.rotation.x = pen.tiltX;
        rig.tilt.rotation.z = pen.tiltZ;
      }
    }

    if (this.useFallback2D) return;

    ALL_SLOTS.forEach((slot) => {
      if (!present.has(slot)) {
        const rig = this.penRigs.get(slot);
        if (rig) rig.root.visible = false;
      }
    });

    if (this.mode === 'match' && activePlayer && !this.dragActive && !this.introActive) {
      const target = pens.find((p) => p.id === activePlayer);
      if (target && !target.fallen) {
        this.activeGlowRing.visible = true;
        this.activeGlowRing.position.set(target.x, 0.016, target.z);
        (this.activeGlowRing.material as THREE.MeshBasicMaterial).color.setHex(
          SLOT_HEX_COLORS[activePlayer]
        );
      } else {
        this.activeGlowRing.visible = false;
      }
    } else if (!this.dragActive) {
      this.activeGlowRing.visible = false;
    }
  }

  public showRemoteAim(preview: AimPreview | null, pen: PenBody | null) {
    if (this.useFallback2D) return;
    if (!preview || !preview.active || !pen) {
      if (!this.dragActive) this.aimGroup.visible = false;
      return;
    }
    this.updateAimVisuals(
      pen,
      preview.dirX,
      preview.dirZ,
      preview.power,
      preview.hitOffset
    );
  }

  public triggerCollisionBurst(x: number, z: number, intensity: number) {
    this.shakeIntensity = Math.min(
      0.48,
      Math.max(this.shakeIntensity, intensity * 0.36)
    );
    if (this.useFallback2D) return;

    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xfbbf24,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    });
    const ring = new THREE.Mesh(this.shockGeo, ringMat);
    ring.position.set(x, 0.03, z);
    this.scene.add(ring);
    this.shockwaves.push({ mesh: ring, life: 0, maxLife: 0.34 });

    const count = Math.min(12, Math.max(4, Math.floor(intensity * 10)));
    for (let i = 0; i < count; i++) {
      const isDust = i % 3 === 0;
      const mesh = new THREE.Mesh(
        isDust ? this.chalkDustGeo : this.sparkGeo,
        isDust ? this.chalkDustMat : this.sparkMat
      );
      mesh.position.set(x, 0.16, z);
      this.scene.add(mesh);
      const ang = Math.random() * Math.PI * 2;
      const spd = (isDust ? 1.1 : 2.0) + Math.random() * 4.5 * intensity;
      this.sparks.push({
        mesh,
        vx: Math.cos(ang) * spd,
        vy: isDust ? 0.9 + Math.random() * 1.6 : 1.8 + Math.random() * 3.8,
        vz: Math.sin(ang) * spd,
        life: 0,
        maxLife: (isDust ? 0.42 : 0.28) + Math.random() * 0.18,
      });
    }
  }

  private spawnPenTrails(now: number) {
    if (
      this.useFallback2D ||
      this.activePensState.length === 0 ||
      now - this.lastTrailAt < 35
    ) {
      return;
    }
    for (const pen of this.activePensState) {
      if (pen.fallen) continue;
      const speed = Math.hypot(pen.vx, pen.vz);
      if (speed > 2.8) {
        this.lastTrailAt = now;
        const mat = new THREE.MeshBasicMaterial({
          color: 0xfef3c7,
          transparent: true,
          opacity: 0.42,
          polygonOffset: true,
          polygonOffsetFactor: -1,
        });
        const dot = new THREE.Mesh(this.trailGeo, mat);
        dot.position.set(pen.x, 0.02, pen.z);
        this.scene.add(dot);
        this.trails.push({ mesh: dot, life: 0, maxLife: 0.26 });
      }
    }
  }

  private updateAimVisuals(
    pen: PenBody,
    dirX: number,
    dirZ: number,
    power: number,
    hitOffset: number
  ): { screenX: number; screenY: number } | undefined {
    if (this.useFallback2D) return undefined;
    const spec = getPenSpec(pen.penId);
    const s = hitOffset * spec.simLength * 0.46;
    const hitX = pen.x + Math.cos(pen.angle) * s;
    const hitZ = pen.z + Math.sin(pen.angle) * s;

    this.aimGroup.visible = true;
    this.hitRing.position.set(hitX, 0.029, hitZ);

    const arrowLen = 1.0 + power * 3.1;
    const yaw = Math.atan2(dirZ, dirX);

    // Translucent red cone widening in flick direction
    this.aimConeMesh.position.set(hitX, 0.022, hitZ);
    this.aimConeMesh.rotation.y = -yaw;
    this.aimConeMesh.scale.set(arrowLen + 0.55, 1, 0.55 + power * 0.85);

    // Thin white arrow shaft & arrowhead
    this.aimArrowShaft.position.set(hitX, 0.028, hitZ);
    this.aimArrowShaft.rotation.y = -yaw;
    this.aimArrowShaft.scale.set(arrowLen, 1, 1);

    this.aimArrowHead.position.set(
      hitX + Math.cos(yaw) * arrowLen,
      0.03,
      hitZ + Math.sin(yaw) * arrowLen
    );
    this.aimArrowHead.rotation.y = -yaw;

    // Pull-back handle ring + tether line behind contact point
    const pullBackDist = 0.65 + power * 2.85;
    const pullX = hitX - dirX * pullBackDist;
    const pullZ = hitZ - dirZ * pullBackDist;
    this.pullRing.position.set(pullX, 0.029, pullZ);
    this.pullTether.position.set(pullX, 0.026, pullZ);
    this.pullTether.rotation.y = -yaw;
    this.pullTether.scale.set(pullBackDist, 1, 1);

    // Curved spin arc around pen center
    this.spinArc.visible = this.shotMode === 'flick';
    this.spinArc.position.set(pen.x, 0.024, pen.z);
    this.spinArc.rotation.y = -yaw + Math.PI * 0.5;

    // Evenly spaced fading white trajectory dots
    this.aimDots.forEach((dot, idx) => {
      const dist = 0.48 + idx * 0.44;
      dot.position.set(
        pen.x + Math.cos(yaw) * dist,
        0.027,
        pen.z + Math.sin(yaw) * dist
      );
    });

    // Project pull handle to stage-local screen coordinates for red % readout
    const proj = _vec3.set(pullX, 0.05, pullZ).project(this.camera);
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    return {
      screenX: ((proj.x + 1) * 0.5) * w,
      screenY: ((1 - proj.y) * 0.5) * h,
    };
  }

  private getDeskIntersection(clientX: number, clientY: number): THREE.Vector3 | null {
    if (this.useFallback2D) {
      const canvas = this.fallbackCanvas;
      if (!canvas) return null;
      const rect = canvas.getBoundingClientRect();
      const lx = this.forceRotated ? clientY - rect.top : clientX - rect.left;
      const ly = this.forceRotated ? rect.right - clientX : clientY - rect.top;
      const w = this.forceRotated ? rect.height : rect.width;
      const h = this.forceRotated ? rect.width : rect.height;
      const nx = (lx / Math.max(1, w) - 0.5) * DESK_WIDTH * 1.15;
      const nz = (ly / Math.max(1, h) - 0.5) * DESK_DEPTH * 1.45;
      return new THREE.Vector3(nx, 0, nz);
    }
    if (!this.renderer) return null;
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (this.forceRotated) {
      const lx = clientY - rect.top;
      const ly = rect.right - clientX;
      const w = Math.max(1, rect.height);
      const h = Math.max(1, rect.width);
      _ndc.x = (lx / w) * 2 - 1;
      _ndc.y = -(ly / h) * 2 + 1;
    } else {
      _ndc.x = ((clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
      _ndc.y = -((clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1;
    }
    _raycaster.setFromCamera(_ndc, this.camera);
    const hit = new THREE.Vector3();
    const res = _raycaster.ray.intersectPlane(_deskPlane, hit);
    return res ? hit : null;
  }

  private onPointerDown = (e: PointerEvent) => {
    if (this.mode === 'showcase') {
      this.showcaseDragging = true;
      this.showcaseLastX = this.forceRotated ? e.clientY : e.clientX;
      (e.target as HTMLElement)?.setPointerCapture?.(e.pointerId);
      return;
    }
    if (
      this.mode !== 'match' ||
      this.introActive ||
      !this.canControlPlayer ||
      this.activePensState.length === 0
    ) {
      return;
    }

    const pen = this.activePensState.find((p) => p.id === this.canControlPlayer);
    if (!pen || pen.fallen) return;

    const hit = this.getDeskIntersection(e.clientX, e.clientY);
    if (!hit) return;

    const spec = getPenSpec(pen.penId);
    const ax = Math.cos(pen.angle);
    const az = Math.sin(pen.angle);
    const dx = hit.x - pen.x;
    const dz = hit.z - pen.z;
    const proj = dx * ax + dz * az;
    const half = spec.simLength * 0.5;
    const clampedProj = Math.max(-half, Math.min(half, proj));

    this.dragActive = true;
    this.dragPointerId = e.pointerId;
    this.dragHitOffset =
      this.shotMode === 'shove'
        ? 0
        : Math.max(-1, Math.min(1, clampedProj / (half * 0.92)));
    this.dragOriginWorld.copy(hit);
    this.dragCurrentWorld.copy(hit);
    (e.target as HTMLElement)?.setPointerCapture?.(e.pointerId);
  };

  private onPointerMove = (e: PointerEvent) => {
    if (this.mode === 'showcase' && this.showcaseDragging) {
      const curX = this.forceRotated ? e.clientY : e.clientX;
      const dx = curX - this.showcaseLastX;
      this.showcaseLastX = curX;
      this.showcaseSpinAngle += dx * 0.012;
      return;
    }

    if (
      !this.dragActive ||
      e.pointerId !== this.dragPointerId ||
      this.activePensState.length === 0 ||
      !this.canControlPlayer
    ) {
      return;
    }
    const pen = this.activePensState.find((p) => p.id === this.canControlPlayer);
    if (!pen) return;
    const hit = this.getDeskIntersection(e.clientX, e.clientY);
    if (!hit) return;
    this.dragCurrentWorld.copy(hit);

    const pullX = this.dragOriginWorld.x - hit.x;
    const pullZ = this.dragOriginWorld.z - hit.z;
    const pullDist = Math.hypot(pullX, pullZ);

    if (pullDist < 0.22) {
      if (!this.useFallback2D) this.aimGroup.visible = false;
      this.callbacks.onAimChange(null);
      return;
    }

    const dirX = pullX / pullDist;
    const dirZ = pullZ / pullDist;
    const power = Math.min(1.0, (pullDist - 0.22) / 3.2);
    const effectiveOffset = this.shotMode === 'shove' ? 0 : this.dragHitOffset;

    const pos = this.updateAimVisuals(pen, dirX, dirZ, power, effectiveOffset);
    this.callbacks.onAimChange({
      active: true,
      player: this.canControlPlayer,
      dirX,
      dirZ,
      power,
      hitOffset: effectiveOffset,
      screenX: pos?.screenX,
      screenY: pos?.screenY,
    });
  };

  private onPointerUp = (e: PointerEvent) => {
    if (this.mode === 'showcase') {
      this.showcaseDragging = false;
      return;
    }
    if (!this.dragActive || e.pointerId !== this.dragPointerId) return;

    this.dragActive = false;
    this.dragPointerId = null;
    if (!this.useFallback2D) this.aimGroup.visible = false;
    this.callbacks.onAimChange(null);

    const pullX = this.dragOriginWorld.x - this.dragCurrentWorld.x;
    const pullZ = this.dragOriginWorld.z - this.dragCurrentWorld.z;
    const pullDist = Math.hypot(pullX, pullZ);
    if (pullDist < 0.28) return;

    const dirX = pullX / pullDist;
    const dirZ = pullZ / pullDist;
    const basePower = Math.max(0.08, Math.min(1.0, (pullDist - 0.22) / 3.2));
    const effectiveOffset = this.shotMode === 'shove' ? 0 : this.dragHitOffset;

    this.callbacks.onFlickCommit(dirX, dirZ, basePower, effectiveOffset);
  };

  public forceResize() {
    this.onResize();
  }

  private onResize = () => {
    if (this.disposed) return;
    const w =
      this.container.clientWidth ||
      (this.forceRotated ? window.innerHeight : window.innerWidth);
    const h =
      this.container.clientHeight ||
      (this.forceRotated ? window.innerWidth : window.innerHeight);

    if (this.useFallback2D && this.fallbackCanvas) {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      this.fallbackCanvas.width = Math.floor(w * dpr);
      this.fallbackCanvas.height = Math.floor(h * dpr);
      return;
    }

    if (this.renderer && this.camera) {
      const aspect = Math.max(1.1, w / Math.max(1, h));
      this.camera.aspect = aspect;
      this.camera.fov = aspect > 1.95 ? 47 : 44;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(w, h, false);
    }
  };

  private bindEvents(dom: HTMLElement) {
    dom.addEventListener('pointerdown', this.onPointerDown);
    dom.addEventListener('pointermove', this.onPointerMove);
    dom.addEventListener('pointerup', this.onPointerUp);
    dom.addEventListener('pointercancel', this.onPointerUp);
    window.addEventListener('resize', this.onResize);
    this.onResize();
  }

  private getTargetCamera(aspect: number): { pos: THREE.Vector3; look: THREE.Vector3 } {
    const ultraWideScale = aspect > 1.9 ? 1.07 : 1.0;

    if (this.mode === 'showcase') {
      // Close-up desk showcase resting cleanly above bottom dock in landscape
      return {
        pos: new THREE.Vector3(0, 1.65 * ultraWideScale, 4.7 * ultraWideScale),
        look: new THREE.Vector3(0, -0.25, 0),
      };
    }

    if (this.mode === 'lobby') {
      // Classroom landscape view: left card sits cleanly over open desk while pens & windows shine right
      return {
        pos: new THREE.Vector3(-1.35, 3.9 * ultraWideScale, 8.9 * ultraWideScale),
        look: new THREE.Vector3(-1.7, 0.25, -1.1),
      };
    }

    if (this.mode === 'match' && this.knockoutCam && this.knockoutCam.remaining > 0) {
      const kx = Math.max(-5.5, Math.min(5.5, this.knockoutCam.x));
      const kz = Math.max(-3.6, Math.min(3.6, this.knockoutCam.z));
      return {
        pos: new THREE.Vector3(kx * 0.58, 4.15 * ultraWideScale, kz * 0.58 + 5.15 * ultraWideScale),
        look: new THREE.Vector3(kx * 0.85, -0.35, kz * 0.85),
      };
    }

    const flipSign = this.viewFlipped ? -1 : 1;

    if (this.cameraPreset === 'top') {
      return {
        pos: new THREE.Vector3(0, 14.2 * ultraWideScale, 0.55 * flipSign),
        look: new THREE.Vector3(0, 0, 0),
      };
    }

    if (this.cameraPreset === 'low') {
      return {
        pos: new THREE.Vector3(0, 4.35 * ultraWideScale, 9.6 * ultraWideScale * flipSign),
        look: new THREE.Vector3(0, 0.1, 0),
      };
    }

    return {
      pos: new THREE.Vector3(0, 8.6 * ultraWideScale, 9.9 * ultraWideScale * flipSign),
      look: new THREE.Vector3(0, 0, 0),
    };
  }

  private renderFallback2D() {
    const canvas = this.fallbackCanvas;
    const ctx = this.fallbackCtx;
    if (!canvas || !ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    ctx.fillStyle = '#5c4b3c';
    ctx.fillRect(0, 0, w, h);

    const deskAspect = DESK_WIDTH / DESK_DEPTH;
    let dw = w * 0.88;
    let dh = dw / deskAspect;
    if (dh > h * 0.65) {
      dh = h * 0.65;
      dw = dh * deskAspect;
    }
    const dx = (w - dw) * 0.5;
    const dy = (h - dh) * 0.5;

    const grad = ctx.createLinearGradient(dx, dy, dx + dw, dy + dh);
    grad.addColorStop(0, '#915125');
    grad.addColorStop(0.5, '#ad6632');
    grad.addColorStop(1, '#884a20');
    ctx.fillStyle = grad;
    ctx.strokeStyle = '#3b1c0a';
    ctx.lineWidth = Math.max(4, w * 0.008);
    ctx.fillRect(dx, dy, dw, dh);
    ctx.strokeRect(dx, dy, dw, dh);

    ctx.strokeStyle = 'rgba(255,220,170,0.28)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(w * 0.5, h * 0.5, dh * 0.28, 0, Math.PI * 2);
    ctx.stroke();

    if (this.activePensState.length > 0) {
      const scaleX = dw / DESK_WIDTH;
      const scaleZ = dh / DESK_DEPTH;
      for (const pen of this.activePensState) {
        if (pen.y < -2.5) continue;
        const spec = getPenSpec(pen.penId);
        const px = w * 0.5 + pen.x * scaleX;
        const py = h * 0.5 + pen.z * scaleZ;
        const lenPx = spec.simLength * scaleX;
        const radPx = Math.max(6, spec.simRadius * scaleX);

        ctx.save();
        ctx.translate(px, py);
        ctx.rotate(pen.angle);

        ctx.fillStyle = 'rgba(0,0,0,0.35)';
        ctx.fillRect(-lenPx * 0.5 + 3, -radPx + 4, lenPx, radPx * 2);

        ctx.fillStyle = spec.primaryColor;
        ctx.fillRect(-lenPx * 0.5, -radPx, lenPx * 0.72, radPx * 2);
        ctx.fillStyle = spec.secondaryColor;
        ctx.fillRect(-lenPx * 0.5, -radPx * 1.05, lenPx * 0.25, radPx * 2.1);
        ctx.fillStyle = '#e2e8f0';
        ctx.fillRect(lenPx * 0.22, -radPx * 0.55, lenPx * 0.28, radPx * 1.1);
        ctx.restore();
      }
    }
  }

  private startLoop() {
    const tick = () => {
      if (this.disposed) return;
      const dt = Math.min(0.05, this.clock.getDelta());

      if (this.onFrameTick) {
        this.onFrameTick(dt);
      }

      if (this.useFallback2D) {
        this.renderFallback2D();
        this.frameId = requestAnimationFrame(tick);
        return;
      }

      if (!this.renderer) return;

      if (this.mode === 'showcase') {
        if (!this.showcaseDragging) {
          this.showcaseSpinAngle += dt * 0.14;
        }
        this.showcaseGroup.rotation.y = this.showcaseSpinAngle;
      }

      const elapsed = this.clock.elapsedTime;
      if (this.activeGlowRing && this.activeGlowRing.visible) {
        const s = 1 + Math.sin(elapsed * 4.5) * 0.1;
        this.activeGlowRing.scale.set(s, 1, s);
      }

      if (this.dustPoints) {
        this.dustPoints.rotation.y = Math.sin(elapsed * 0.15) * 0.08;
      }

      if (this.clockMinuteHand && this.clockHourHand) {
        this.clockMinuteHand.rotation.x = -elapsed * 0.06;
        this.clockHourHand.rotation.x = -elapsed * 0.005 - 0.85;
      }

      if (this.knockoutCam) {
        this.knockoutCam.remaining -= dt;
        if (this.knockoutCam.remaining <= 0) {
          this.knockoutCam = null;
        }
      }

      this.spawnPenTrails(performance.now());

      for (let i = this.trails.length - 1; i >= 0; i--) {
        const tr = this.trails[i];
        tr.life += dt;
        if (tr.life >= tr.maxLife) {
          this.scene.remove(tr.mesh);
          (tr.mesh.material as THREE.Material).dispose();
          this.trails.splice(i, 1);
          continue;
        }
        const t = 1 - tr.life / tr.maxLife;
        tr.mesh.scale.setScalar(t);
        (tr.mesh.material as THREE.MeshBasicMaterial).opacity = t * 0.4;
      }

      for (let i = this.shockwaves.length - 1; i >= 0; i--) {
        const sw = this.shockwaves[i];
        sw.life += dt;
        if (sw.life >= sw.maxLife) {
          this.scene.remove(sw.mesh);
          (sw.mesh.material as THREE.Material).dispose();
          this.shockwaves.splice(i, 1);
          continue;
        }
        const prog = sw.life / sw.maxLife;
        sw.mesh.scale.setScalar(1 + prog * 4.2);
        (sw.mesh.material as THREE.MeshBasicMaterial).opacity = (1 - prog) * 0.8;
      }

      for (let i = this.sparks.length - 1; i >= 0; i--) {
        const sp = this.sparks[i];
        sp.life += dt;
        if (sp.life >= sp.maxLife) {
          this.scene.remove(sp.mesh);
          this.sparks.splice(i, 1);
          continue;
        }
        sp.vy -= 14 * dt;
        sp.mesh.position.x += sp.vx * dt;
        sp.mesh.position.y += sp.vy * dt;
        sp.mesh.position.z += sp.vz * dt;
        sp.mesh.scale.setScalar(1 - sp.life / sp.maxLife);
      }

      if (this.introActive && this.mode === 'match') {
        this.introTimer += dt;
        const aspect = Math.max(1.1, this.camera.aspect);
        const ultraWide = aspect > 1.9 ? 1.07 : 1.0;
        const penA = this.activePensState[0];
        const penB = this.activePensState[1] ?? this.activePensState[0];
        const p1x = penA?.x ?? -3.2;
        const p1z = penA?.z ?? 0;
        const p2x = penB?.x ?? 3.2;
        const p2z = penB?.z ?? 0;
        const midX = (p1x + p2x) * 0.5;
        const midZ = (p1z + p2z) * 0.5;

        if (this.introTimer < this.introShot1Duration) {
          // Shot 1: Slow push-in behind Pen 1 toward Pen 2
          const t1 = Math.min(1, this.introTimer / this.introShot1Duration);
          const pos1 = new THREE.Vector3(
            p1x - (1.65 - 0.58 * t1) * ultraWide,
            (1.68 - 0.18 * t1) * ultraWide,
            p1z + (2.35 - 0.34 * t1) * ultraWide
          );
          const look1 = new THREE.Vector3(midX + 0.65 - 0.18 * t1, 0.04, midZ - 0.35);
          this.camPos.lerp(pos1, Math.min(1, dt * 6.5));
          this.camLook.lerp(look1, Math.min(1, dt * 7.5));
        } else if (this.introTimer < this.introTotalDuration) {
          // Shot 2: Crisp cut to reverse diagonal angle behind Pen 2 toward Pen 1
          const t2 = Math.min(
            1,
            (this.introTimer - this.introShot1Duration) /
              (this.introTotalDuration - this.introShot1Duration)
          );
          const pos2 = new THREE.Vector3(
            p2x + (1.65 - 0.58 * t2) * ultraWide,
            (1.68 - 0.18 * t2) * ultraWide,
            p2z + (2.35 - 0.34 * t2) * ultraWide
          );
          const look2 = new THREE.Vector3(midX - 0.65 + 0.18 * t2, 0.04, midZ - 0.35);
          if (!this.introCutApplied) {
            this.introCutApplied = true;
            this.camPos.copy(pos2);
            this.camLook.copy(look2);
          } else {
            this.camPos.lerp(pos2, Math.min(1, dt * 6.5));
            this.camLook.lerp(look2, Math.min(1, dt * 7.5));
          }
        } else {
          this.introActive = false;
          if (
            this.canControlPlayer &&
            this.activePensState.length > 0 &&
            !this.dragActive &&
            this.activeGlowRing
          ) {
            const target = this.activePensState.find((p) => p.id === this.canControlPlayer);
            if (target && !target.fallen) {
              this.activeGlowRing.visible = true;
              this.activeGlowRing.position.set(target.x, 0.016, target.z);
              (this.activeGlowRing.material as THREE.MeshBasicMaterial).color.setHex(
                SLOT_HEX_COLORS[this.canControlPlayer]
              );
            }
          }
        }
      }

      if (!this.introActive || this.mode !== 'match') {
        const target = this.getTargetCamera(this.camera.aspect);
        const speed = this.knockoutCam ? 9.5 : 6.2;
        this.camPos.x = THREE.MathUtils.damp(this.camPos.x, target.pos.x, speed, dt);
        this.camPos.y = THREE.MathUtils.damp(this.camPos.y, target.pos.y, speed, dt);
        this.camPos.z = THREE.MathUtils.damp(this.camPos.z, target.pos.z, speed, dt);
        this.camLook.x = THREE.MathUtils.damp(this.camLook.x, target.look.x, speed + 1.2, dt);
        this.camLook.y = THREE.MathUtils.damp(this.camLook.y, target.look.y, speed + 1.2, dt);
        this.camLook.z = THREE.MathUtils.damp(this.camLook.z, target.look.z, speed + 1.2, dt);
      }

      _vec3.copy(this.camPos);
      if (this.shakeIntensity > 0.002) {
        _vec3.x += (Math.random() - 0.5) * this.shakeIntensity;
        _vec3.y += (Math.random() - 0.5) * this.shakeIntensity;
        this.shakeIntensity = THREE.MathUtils.damp(this.shakeIntensity, 0, 14, dt);
      }

      _targetVec.copy(this.camLook);
      this.camera.position.copy(_vec3);
      this.camera.lookAt(_targetVec);

      this.renderer.render(this.scene, this.camera);

      if (this.isSoftwareGl) {
        this.afterDraw(tick);
      } else {
        this.frameId = requestAnimationFrame(tick);
      }
    };

    this.frameId = requestAnimationFrame(tick);
  }

  private afterDraw(cb: () => void) {
    if (!this.renderer) return;
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (!gl || typeof gl.fenceSync !== 'function') {
      this.frameId = window.setTimeout(cb, 50);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    if (!sync) {
      this.frameId = window.setTimeout(cb, 50);
      return;
    }
    gl.flush();
    const poll = () => {
      if (this.disposed) {
        gl.deleteSync(sync);
        return;
      }
      const state = gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  public dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    const dom = this.renderer?.domElement ?? this.fallbackCanvas;
    if (dom) {
      dom.removeEventListener('pointerdown', this.onPointerDown);
      dom.removeEventListener('pointermove', this.onPointerMove);
      dom.removeEventListener('pointerup', this.onPointerUp);
      dom.removeEventListener('pointercancel', this.onPointerUp);
      if (dom.parentElement === this.container) {
        this.container.removeChild(dom);
      }
    }
    window.removeEventListener('resize', this.onResize);
    this.renderer?.dispose();
  }
}
