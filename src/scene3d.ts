import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import {
  DELAY_TOWERS,
  JIS_DIMENSIONS,
  SECTIONS,
  TICKET_CATEGORIES,
  baseBowlPointByBearing,
  bowlPointAtOffset,
  clampSelection,
  computeSeatPosition,
  getSectionById,
  tier1RowProfile,
  tier2RowProfile,
  tier3RowProfile,
  type ConcertAtmosphere,
  type SeatPositionResult,
  type SeatSelection,
  type ViewerParams,
} from './stadiumData.ts';
import { computePerformerPositions, focalLengthToVFovDeg } from './concertGuide.ts';
import {
  bakeGeometryColor,
  createEtfePillowTexture,
  createFlameTexture,
  createFloorFoldingChairGeometries,
  createGlobalSpectatorGeometry,
  createJisWaveFacadeTexture,
  createLowPolyGlobalChairGeometry,
  createRadialGlowTexture,
  createRibbonLedTexture,
  createSeatedSpectatorGeometries,
  createSoftBeamTexture,
  createStageDeckTexture,
  createStandingSpectatorGeometries,
  createTribuneChairGeometries,
  createTrussLatticeTexture,
  mergeIndexedGeometries,
} from './proceduralAssets.ts';

export type CameraViewMode = 'pov' | 'overview';
export type GraphicsQuality = 'high' | 'lite';
export type EuphoriaPhase = 'opening' | 'chorus' | 'ocean' | 'encore';

interface FireworkBurst {
  points: THREE.Points;
  velocities: Float32Array;
  age: number;
  maxAge: number;
}

interface LocalCrowdAnimEntry {
  personIdx: number;
  bongIdx: number;
  fx: number;
  fy: number;
  fz: number;
  yaw: number;
  fwdX: number;
  fwdZ: number;
  rightX: number;
  rightZ: number;
  heightM: number;
  widthScale: number;
  isStandingPose: boolean;
  hasBong: boolean;
  phaseOffset: number;
}

interface ConfettiPiece {
  x: number;
  y: number;
  z: number;
  fallSpeed: number;
  driftPhase: number;
  spinSpeed: number;
}

const MAX_LOCAL_SLOTS = 210;
const CONFETTI_COUNT = 480;
const EUPHORIA_PHASES: readonly EuphoriaPhase[] = ['opening', 'chorus', 'ocean', 'encore'];

function seededRand(row: number, seat: number, salt: number): number {
  const v = Math.sin(row * 12.9898 + seat * 78.233 + salt * 37.719) * 43758.5453123;
  return v - Math.floor(v);
}

function randomSpectatorHeightM(row: number, seat: number): number {
  // Natural triangular distribution 1.50 m – 1.78 m (avg ~1.63 m) for Indonesian concertgoers
  const u = 0.5 * (seededRand(row, seat, 1) + seededRand(row, seat, 2));
  return 1.50 + u * 0.28;
}

const CROWD_LEG_COLORS = [0x11151d, 0x1e293b, 0x263248, 0x18181b, 0x292524];
const CROWD_OUTFIT_COLORS = [
  0x141821, 0x1f2430, 0x3b1822, 0x1b263b, 0x2d242c, 0x18181b, 0x4c1d2b, 0x262936, 0x3b3532, 0x2a3441,
];
const CROWD_SKIN_COLORS = [0xd4a684, 0xc3916e, 0xb27e5a, 0xddb697, 0xa26f4d];
const CROWD_HAIR_COLORS = [0x0c0e14, 0x181414, 0x241b17, 0x11151d];

export class StadiumScene3D {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private orbitControls: OrbitControls;

  private mode: CameraViewMode = 'pov';
  private quality: GraphicsQuality = 'high';
  private euphoriaActive = false;
  private euphoriaPhase: EuphoriaPhase = 'opening';
  private euphoriaAutoCycle = true;
  private euphoriaPhaseStartTime = 0;
  private onEuphoriaPhaseChange?: (phase: EuphoriaPhase) => void;
  private yawOffset = 0;
  private pitchOffset = 0;
  private baseYaw = 0;
  private basePitch = 0;
  private isDragging = false;
  private lastPointerX = 0;
  private lastPointerY = 0;
  private isPageHidden = false;

  private currentSeatPos: SeatPositionResult | null = null;
  private currentViewer: ViewerParams | null = null;
  private lastSelection: SeatSelection | null = null;

  // Dynamic & atmosphere refs
  private skyMesh!: THREE.Mesh;
  private hemiLight!: THREE.HemisphereLight;
  private sunLight!: THREE.DirectionalLight;
  private stageKeyLight!: THREE.SpotLight;
  private stageCrimsonLight!: THREE.PointLight;
  private pyroGlowLight!: THREE.PointLight;
  private roofFixedMesh!: THREE.Mesh;
  private roofRetractableMesh!: THREE.Mesh;
  private roofTrussMesh!: THREE.Mesh;
  private overviewFloorGroup = new THREE.Group();
  private performersGroup = new THREE.Group();
  private performerMeshes: THREE.Group[] = [];
  private seatPinGroup = new THREE.Group();
  private sightlineRay: THREE.Line | null = null;
  private spotBeamGroup = new THREE.Group();
  private fireworksGroup = new THREE.Group();
  private fireworkBursts: FireworkBurst[] = [];

  // Euphoria effects (pyro jets, overhead lasers, metallic confetti)
  private pyroMesh!: THREE.InstancedMesh;
  private pyroNozzles: [number, number, number][] = [];
  private laserGroup = new THREE.Group();
  private laserMat!: THREE.MeshBasicMaterial;
  private laserMeshes: { mesh: THREE.Mesh; baseRotZ: number; phase: number }[] = [];
  private confettiMesh!: THREE.InstancedMesh;
  private confettiPieces: ConfettiPiece[] = [];
  private localCrowdAnim: LocalCrowdAnimEntry[] = [];
  private animDummy = new THREE.Object3D();

  // Global crowd, seats & ENGENE Bong ocean (1 draw call each)
  private globalCrowdMesh!: THREE.InstancedMesh;
  private crowdBaseMatrices: THREE.Matrix4[] = [];
  private crowdBasePos!: Float32Array;
  private totalCrowdCount = 0;
  private soundcheckCrowdCount = 0;
  private globalSeatsMesh!: THREE.InstancedMesh;
  private seatBaseMatrices: THREE.Matrix4[] = [];
  private seatBasePos!: Float32Array;
  private totalSeatCount = 0;
  private bongPoints!: THREE.Points;
  private bongBasePos!: Float32Array;
  private bongBaseCol!: Float32Array;
  private bongPhases!: Float32Array;
  private bongAngles!: Float32Array;
  private bongHeights!: Float32Array;
  private bongDists!: Float32Array;
  private bongCount = 0;

  // Pooled zero-allocation local neighborhood InstancedMeshes
  private localStepsMesh!: THREE.InstancedMesh;
  private localTribuneFramesMesh!: THREE.InstancedMesh;
  private localTribuneShellsMesh!: THREE.InstancedMesh;
  private localFloorFramesMesh!: THREE.InstancedMesh;
  private localFloorShellsMesh!: THREE.InstancedMesh;
  private localTribuneShellsMat!: THREE.MeshStandardMaterial;
  private localFloorShellsMat!: THREE.MeshStandardMaterial;
  private localSeatLight!: THREE.PointLight;
  private localSeatedLegsMesh!: THREE.InstancedMesh;
  private localSeatedOutfitMesh!: THREE.InstancedMesh;
  private localSeatedSkinMesh!: THREE.InstancedMesh;
  private localSeatedHairMesh!: THREE.InstancedMesh;
  private localStandLegsMesh!: THREE.InstancedMesh;
  private localStandOutfitMesh!: THREE.InstancedMesh;
  private localStandSkinMesh!: THREE.InstancedMesh;
  private localStandHairMesh!: THREE.InstancedMesh;
  private localArmsMesh!: THREE.InstancedMesh;
  private localBongHandlesMesh!: THREE.InstancedMesh;
  private localBongGlobesMesh!: THREE.InstancedMesh;
  private localBongGlowPoints!: THREE.Points;
  private localRailGroup = new THREE.Group();
  private localFrontRailMesh!: THREE.Mesh;
  private localFrontGlassMesh!: THREE.Mesh;

  // Shared procedural textures & animated LED canvas
  private softBeamTex: THREE.CanvasTexture;
  private radialGlowTex: THREE.CanvasTexture;
  private flameTex: THREE.CanvasTexture;
  private trussTex: THREE.CanvasTexture;
  private etfeTex: THREE.CanvasTexture;
  private waveFacadeTex: THREE.CanvasTexture;
  private stageDeckTex: THREE.CanvasTexture;
  private ribbonLedTex: THREE.CanvasTexture;

  private ledCanvas: HTMLCanvasElement;
  private ledCtx: CanvasRenderingContext2D;
  private ledTexture: THREE.CanvasTexture;

  private animFrameId = 0;
  private clock = new THREE.Clock();
  private lastLedUpdate = 0;
  private lastBongWaveUpdate = 0;
  private lastFireworkSpawn = 0;
  private onFocalLengthChange?: (focalMm: number) => void;
  private onPovAnglesChange?: (yawDeg: number, pitchDeg: number) => void;

  constructor(
    container: HTMLElement,
    callbacks?: {
      onFocalLengthChange?: (focalMm: number) => void;
      onPovAnglesChange?: (yawDeg: number, pitchDeg: number) => void;
    }
  ) {
    this.container = container;
    this.onFocalLengthChange = callbacks?.onFocalLengthChange;
    this.onPovAnglesChange = callbacks?.onPovAnglesChange;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x030e17);
    this.scene.fog = new THREE.FogExp2(0x030e17, 0.0011);

    const w = Math.max(320, container.clientWidth);
    const h = Math.max(240, container.clientHeight);
    this.camera = new THREE.PerspectiveCamera(46, w / h, 0.25, 1100);

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: true,
    });
    this.renderer.setSize(w, h);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.18;
    container.appendChild(this.renderer.domElement);

    this.orbitControls = new OrbitControls(this.camera, this.renderer.domElement);
    this.orbitControls.enableDamping = true;
    this.orbitControls.dampingFactor = 0.08;
    this.orbitControls.maxDistance = 320;
    this.orbitControls.minDistance = 18;
    this.orbitControls.maxPolarAngle = Math.PI * 0.485;
    this.orbitControls.enabled = false;

    // Procedural lightweight textures (cached once, 0 KB external downloads)
    this.softBeamTex = createSoftBeamTexture();
    this.radialGlowTex = createRadialGlowTexture();
    this.flameTex = createFlameTexture();
    this.trussTex = createTrussLatticeTexture();
    this.etfeTex = createEtfePillowTexture();
    this.waveFacadeTex = createJisWaveFacadeTexture();
    this.stageDeckTex = createStageDeckTexture();
    this.ribbonLedTex = createRibbonLedTexture();

    this.ledCanvas = document.createElement('canvas');
    this.ledCanvas.width = 1024;
    this.ledCanvas.height = 512;
    this.ledCtx = this.ledCanvas.getContext('2d')!;
    this.ledTexture = new THREE.CanvasTexture(this.ledCanvas);
    this.ledTexture.colorSpace = THREE.SRGBColorSpace;
    this.drawLedFrame(0);

    this.buildLightingAndSky();
    this.buildPitchAndFloorZones();
    this.buildJisTribunes();
    this.buildJisRetractableRoof();
    this.buildBloodSagaStage();
    this.buildFohAndDelayTowers();
    this.buildCrowdAndBongOcean();
    this.buildGlobalSeats();
    this.initLocalNeighborhoodPool();
    this.buildEuphoriaEffects();

    this.scene.add(this.fireworksGroup);
    this.buildSeatPin();
    this.scene.add(this.seatPinGroup);

    this.bindInputEvents();
    window.addEventListener('resize', this.handleResize);
    document.addEventListener('visibilitychange', this.handleVisibilityChange);
    this.animate();
  }

  public getGraphicsQuality(): GraphicsQuality {
    return this.quality;
  }

  public setGraphicsQuality(q: GraphicsQuality): void {
    this.quality = q;
    const dpr = q === 'high' ? Math.min(window.devicePixelRatio || 1, 2) : 1;
    this.renderer.setPixelRatio(dpr);
    const w = Math.max(320, this.container.clientWidth);
    const h = Math.max(240, this.container.clientHeight);
    this.renderer.setSize(w, h);
    if (this.currentViewer) {
      this.applyAtmosphere(this.currentViewer.atmosphere);
    }
  }

  public getDrawCallCount(): number {
    return this.renderer.info.render.calls;
  }

  public isEuphoriaActive(): boolean {
    return this.euphoriaActive;
  }

  public getEuphoriaPhase(): EuphoriaPhase {
    return this.euphoriaPhase;
  }

  public setEuphoria(active: boolean, onPhaseChange?: (phase: EuphoriaPhase) => void): void {
    this.euphoriaActive = active;
    this.onEuphoriaPhaseChange = onPhaseChange;
    this.euphoriaAutoCycle = true;
    this.euphoriaPhase = 'opening';
    this.euphoriaPhaseStartTime = this.clock.elapsedTime;

    if (!active) {
      this.pyroMesh.visible = false;
      this.laserGroup.visible = false;
      this.confettiMesh.visible = false;
      this.pyroGlowLight.intensity = 0;
      this.stageKeyLight.intensity = 2400;
      this.stageCrimsonLight.color.setHex(0xef2323);
      this.stageCrimsonLight.intensity = 1250;
      this.globalCrowdMesh.position.y = 0;
      if (this.mode === 'pov') {
        this.applyPovCamera();
      }
    } else {
      this.onEuphoriaPhaseChange?.(this.euphoriaPhase);
    }

    if (this.currentViewer) {
      this.rebuildPerformers(this.currentViewer);
    }
    if (this.currentSeatPos && this.currentViewer && this.lastSelection) {
      this.rebuildLocalNeighborhood(this.lastSelection, this.currentSeatPos, this.currentViewer);
    }
    this.drawLedFrame(this.clock.elapsedTime);
  }

  public setEuphoriaPhase(phase: EuphoriaPhase, lockAutoCycle = false): void {
    this.euphoriaPhase = phase;
    this.euphoriaPhaseStartTime = this.clock.elapsedTime;
    if (lockAutoCycle) {
      this.euphoriaAutoCycle = false;
    }
    this.onEuphoriaPhaseChange?.(phase);
    this.drawLedFrame(this.clock.elapsedTime);
  }

  private createSkyTexture(atmosphere: ConcertAtmosphere): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 64;
    canvas.height = 256;
    const ctx = canvas.getContext('2d')!;
    const grad = ctx.createLinearGradient(0, 0, 0, 256);

    if (atmosphere === 'soundcheck') {
      grad.addColorStop(0.0, '#1e3a8a');
      grad.addColorStop(0.45, '#60a5fa');
      grad.addColorStop(0.78, '#fbbf24');
      grad.addColorStop(1.0, '#9a3412');
    } else if (atmosphere === 'encore') {
      grad.addColorStop(0.0, '#02060d');
      grad.addColorStop(0.55, '#120711');
      grad.addColorStop(0.84, '#3b0712');
      grad.addColorStop(1.0, '#041824');
    } else {
      grad.addColorStop(0.0, '#01070d');
      grad.addColorStop(0.55, '#030e17');
      grad.addColorStop(0.86, '#081d2b');
      grad.addColorStop(1.0, '#140912');
    }

    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 64, 256);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  private buildLightingAndSky(): void {
    const skyGeo = new THREE.SphereGeometry(520, 24, 16);
    const skyMat = new THREE.MeshBasicMaterial({
      map: this.createSkyTexture('night'),
      side: THREE.BackSide,
      fog: false,
    });
    this.skyMesh = new THREE.Mesh(skyGeo, skyMat);
    this.scene.add(this.skyMesh);

    this.hemiLight = new THREE.HemisphereLight(0x8fa8c8, 0x050d16, 0.72);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xdbeafe, 0.38);
    this.sunLight.position.set(-45, 95, 45);
    this.scene.add(this.sunLight);

    // Subtle short-range rim light near active seat so 3D chair contours & armrests read clearly
    this.localSeatLight = new THREE.PointLight(0xe2e8f0, 16, 11, 1.5);
    this.scene.add(this.localSeatLight);

    // Focused concert stage key spotlight aimed onto Main Stage (prevents washout on VIP A/B pit)
    this.stageKeyLight = new THREE.SpotLight(0xffffff, 2400, 95, Math.PI * 0.28, 0.55, 1.3);
    this.stageKeyLight.position.set(0, 22, -32);
    this.stageKeyLight.target.position.set(0, 2.2, -41);
    this.scene.add(this.stageKeyLight, this.stageKeyLight.target);

    this.stageCrimsonLight = new THREE.PointLight(0xef2323, 1250, 90, 1.45);
    this.stageCrimsonLight.position.set(0, 12, -26);
    this.scene.add(this.stageCrimsonLight);

    this.pyroGlowLight = new THREE.PointLight(0xff7b24, 0, 95, 1.4);
    this.pyroGlowLight.position.set(0, 7, -30);
    this.scene.add(this.pyroGlowLight);

    const extWash = new THREE.PointLight(0xf8fafc, 650, 68, 1.45);
    extWash.position.set(0, 10, -8);
    this.scene.add(extWash);

    // Subtle stadium architectural rim lights
    [0, Math.PI].forEach((a) => {
      const fl = new THREE.PointLight(0xcbd5e1, 950, 220, 1.4);
      fl.position.set(Math.cos(a) * 52, 62, Math.sin(a) * 68);
      this.scene.add(fl);
    });

    // Soft volumetric spotlight cones (zero hard edges using softBeamTex)
    this.scene.add(this.spotBeamGroup);
    const beamMatRed = new THREE.MeshBasicMaterial({
      color: 0xef2323,
      map: this.softBeamTex,
      transparent: true,
      opacity: 0.24,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const beamMatIce = new THREE.MeshBasicMaterial({
      color: 0xe2e8f0,
      map: this.softBeamTex,
      transparent: true,
      opacity: 0.16,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const beamGeo = new THREE.ConeGeometry(7.2, 32, 16, 1, true);
    for (let i = 0; i < 6; i++) {
      const bx = -16 + i * 6.4;
      const beam = new THREE.Mesh(beamGeo, i % 2 === 0 ? beamMatRed : beamMatIce);
      beam.position.set(bx, 18, -35);
      beam.rotation.x = 0.24;
      beam.rotation.z = (i - 2.5) * -0.07;
      this.spotBeamGroup.add(beam);
    }
    // Two extended diamond B-stage accent beams
    [-5.5, 5.5].forEach((bx) => {
      const beam = new THREE.Mesh(beamGeo, beamMatRed);
      beam.position.set(bx, 17, -10);
      beam.scale.set(0.75, 0.9, 0.75);
      beam.rotation.z = bx > 0 ? 0.12 : -0.12;
      this.spotBeamGroup.add(beam);
    });
  }

  private applyAtmosphere(atmosphere: ConcertAtmosphere): void {
    const mat = this.skyMesh.material as THREE.MeshBasicMaterial;
    if (mat.map) mat.map.dispose();
    mat.map = this.createSkyTexture(atmosphere);
    mat.needsUpdate = true;

    const retractMat = this.roofRetractableMesh.material as THREE.MeshStandardMaterial;
    const isLite = this.quality === 'lite';

    if (atmosphere === 'soundcheck') {
      this.scene.fog = new THREE.FogExp2(0x64748b, 0.00045);
      this.hemiLight.color.setHex(0xe0f2fe);
      this.hemiLight.groundColor.setHex(0x334155);
      this.hemiLight.intensity = 2.15;
      this.sunLight.color.setHex(0xfff7ed);
      this.sunLight.intensity = 1.9;
      this.renderer.toneMappingExposure = 1.3;
      this.spotBeamGroup.visible = false;
      this.roofRetractableMesh.visible = false;
      this.bongPoints.visible = false;
      this.globalCrowdMesh.count = this.soundcheckCrowdCount;
      this.localSeatLight.intensity = 0;
    } else if (atmosphere === 'encore') {
      this.scene.fog = new THREE.FogExp2(0x0c050d, 0.001);
      this.hemiLight.color.setHex(0xfda4af);
      this.hemiLight.groundColor.setHex(0x11050b);
      this.hemiLight.intensity = 0.85;
      this.sunLight.color.setHex(0xfde68a);
      this.sunLight.intensity = 0.45;
      this.renderer.toneMappingExposure = 1.24;
      this.spotBeamGroup.visible = !isLite;
      this.roofRetractableMesh.visible = true;
      retractMat.opacity = this.mode === 'overview' ? 0.08 : 0.78;
      this.bongPoints.visible = true;
      this.globalCrowdMesh.count = isLite ? Math.floor(this.totalCrowdCount * 0.55) : this.totalCrowdCount;
      this.localSeatLight.intensity = 16;
    } else {
      this.scene.fog = new THREE.FogExp2(0x030e17, 0.0011);
      this.hemiLight.color.setHex(0x8fa8c8);
      this.hemiLight.groundColor.setHex(0x050d16);
      this.hemiLight.intensity = 0.72;
      this.sunLight.color.setHex(0xdbeafe);
      this.sunLight.intensity = 0.38;
      this.renderer.toneMappingExposure = 1.18;
      this.spotBeamGroup.visible = !isLite;
      this.roofRetractableMesh.visible = true;
      retractMat.opacity = this.mode === 'overview' ? 0.08 : 0.78;
      this.bongPoints.visible = true;
      this.globalCrowdMesh.count = isLite ? Math.floor(this.totalCrowdCount * 0.55) : this.totalCrowdCount;
      this.localSeatLight.intensity = 16;
    }
  }

  private buildPitchAndFloorZones(): void {
    const ground = new THREE.Mesh(
      new THREE.CircleGeometry(210, 48),
      new THREE.MeshStandardMaterial({ color: 0x050d16, roughness: 0.95 })
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -0.05;
    this.scene.add(ground);

    // Football-specific inner arena apron (NO running track at JIS)
    const apronShape = new THREE.Shape();
    const segs = 64;
    for (let i = 0; i <= segs; i++) {
      const b = (i / segs) * 360;
      const p = baseBowlPointByBearing(b, JIS_DIMENSIONS.bowlSemiMinorM - 0.1, JIS_DIMENSIONS.bowlSemiMajorM - 0.1);
      if (i === 0) apronShape.moveTo(p.x, -p.z);
      else apronShape.lineTo(p.x, -p.z);
    }
    const apronMesh = new THREE.Mesh(
      new THREE.ShapeGeometry(apronShape),
      new THREE.MeshStandardMaterial({ color: 0x111a24, roughness: 0.9, side: THREE.DoubleSide })
    );
    apronMesh.rotation.x = -Math.PI / 2;
    apronMesh.position.y = 0.0;
    this.scene.add(apronMesh);

    // Covered FIFA pitch concert floor (dark matte protective turf cover)
    const pitch = new THREE.Mesh(
      new THREE.PlaneGeometry(JIS_DIMENSIONS.pitchWidthM, JIS_DIMENSIONS.pitchLengthM),
      new THREE.MeshStandardMaterial({ color: 0x0c131c, roughness: 0.9, side: THREE.DoubleSide })
    );
    pitch.rotation.x = -Math.PI / 2;
    pitch.position.y = 0.025;
    this.scene.add(pitch);

    // Dark POV floor section mats + glowing colored perimeter outlines + Overview color overlay
    const darkFloorGeos: THREE.BufferGeometry[] = [];
    const overviewFloorGeos: THREE.BufferGeometry[] = [];
    const linePts: number[] = [];

    for (const sec of SECTIONS) {
      if (sec.xMin === undefined || sec.xMax === undefined || sec.zMin === undefined || sec.zMax === undefined) {
        continue;
      }
      const w = sec.xMax - sec.xMin;
      const d = sec.zMax - sec.zMin;
      const cx = (sec.xMin + sec.xMax) * 0.5;
      const cz = (sec.zMin + sec.zMax) * 0.5;
      const catColor = new THREE.Color(TICKET_CATEGORIES[sec.category].colorHex);

      // Matte charcoal mat for realistic concert floor in POV mode
      const darkMatGeo = new THREE.BoxGeometry(w, 0.06, d);
      darkMatGeo.translate(cx, 0.055, cz);
      darkFloorGeos.push(darkMatGeo);

      // Colored overlay plate shown only in 3D Overview mode
      const overGeo = new THREE.PlaneGeometry(w, d);
      overGeo.rotateX(-Math.PI / 2);
      overGeo.translate(cx, 0.095, cz);
      bakeGeometryColor(overGeo, catColor.getHex());
      overviewFloorGeos.push(overGeo);

      // Crisp category-colored perimeter tape on the floor
      const yLine = 0.1;
      const corners = [
        [sec.xMin, sec.zMin],
        [sec.xMax, sec.zMin],
        [sec.xMax, sec.zMax],
        [sec.xMin, sec.zMax],
      ];
      for (let k = 0; k < 4; k++) {
        const a = corners[k];
        const b = corners[(k + 1) % 4];
        linePts.push(a[0], yLine, a[1], b[0], yLine, b[1]);
      }
    }

    this.scene.add(
      new THREE.Mesh(
        mergeIndexedGeometries(darkFloorGeos),
        new THREE.MeshStandardMaterial({ color: 0x161f2c, roughness: 0.88 })
      )
    );

    const floorBorderGeo = new THREE.BufferGeometry();
    floorBorderGeo.setAttribute('position', new THREE.Float32BufferAttribute(linePts, 3));
    this.scene.add(
      new THREE.LineSegments(
        floorBorderGeo,
        new THREE.LineBasicMaterial({ color: 0xef4444, transparent: true, opacity: 0.55 })
      )
    );

    this.overviewFloorGroup.add(
      new THREE.Mesh(
        mergeIndexedGeometries(overviewFloorGeos),
        new THREE.MeshBasicMaterial({
          vertexColors: true,
          transparent: true,
          opacity: 0.78,
          side: THREE.DoubleSide,
        })
      )
    );
    this.overviewFloorGroup.visible = false;
    this.scene.add(this.overviewFloorGroup);
  }

  private createSteppedQuadGeometry(
    bStart: number,
    bEnd: number,
    segs: number,
    innerOffset: number,
    innerY: number,
    outerOffset: number,
    outerY: number,
    uvMode: 'ring' | 'vertical' = 'ring'
  ): THREE.BufferGeometry {
    const positions: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];

    for (let i = 0; i <= segs; i++) {
      const u = i / segs;
      const b = bStart + u * (bEnd - bStart);
      const pIn = bowlPointAtOffset(b, innerOffset);
      const pOut = bowlPointAtOffset(b, outerOffset);
      positions.push(pIn.x, innerY, pIn.z);
      positions.push(pOut.x, outerY, pOut.z);
      if (uvMode === 'vertical') {
        uvs.push(u, 0);
        uvs.push(u, 1);
      } else {
        uvs.push(u, 1);
        uvs.push(u, 0);
      }
    }

    for (let i = 0; i < segs; i++) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      indices.push(a, c, b);
      indices.push(b, c, d);
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return geo;
  }

  private buildJisTribunes(): void {
    const uStart = 64.0;
    const uEnd = 296.0;
    const segs = 72;

    const concreteGeos: THREE.BufferGeometry[] = [];
    const coloredTreadGeos: THREE.BufferGeometry[] = [];
    const portalGeos: THREE.BufferGeometry[] = [];

    // 1. Retaining wall 360° around pitch apron (Y = 0 -> 2.4 m)
    concreteGeos.push(this.createSteppedQuadGeometry(0, 360, 84, 0.0, 0.0, 0.45, JIS_DIMENSIONS.tier1StartHeightM));

    // 2. North Behind-Stage Stand (296° .. 424°) closed dark architectural bowl
    const t1Top = tier1RowProfile(22);
    const t2Bot = tier2RowProfile(1);
    const t2Top = tier2RowProfile(18);
    const t3Bot = tier3RowProfile(1);
    const t3Top = tier3RowProfile(28);
    concreteGeos.push(
      this.createSteppedQuadGeometry(296, 424, 28, 0.45, JIS_DIMENSIONS.tier1StartHeightM, t1Top.offsetM + 0.6, t1Top.floorYM),
      this.createSteppedQuadGeometry(296, 424, 28, t2Bot.offsetM - 0.5, t2Bot.floorYM, t2Top.offsetM + 0.6, t2Top.floorYM),
      this.createSteppedQuadGeometry(296, 424, 28, t3Bot.offsetM - 0.5, t3Bot.floorYM, t3Top.offsetM + 0.8, t3Top.floorYM)
    );

    // 3. Dark concrete Tier 1/2/3 bases & aisle dividers (64°..296°)
    concreteGeos.push(
      this.createSteppedQuadGeometry(uStart, uEnd, segs, 0.45, JIS_DIMENSIONS.tier1StartHeightM - 0.08, t1Top.offsetM + 0.8, t1Top.floorYM - 0.08),
      this.createSteppedQuadGeometry(uStart, uEnd, segs, t2Bot.offsetM - 0.45, t2Bot.floorYM - 0.08, t2Top.offsetM + 0.8, t2Top.floorYM - 0.08),
      this.createSteppedQuadGeometry(uStart, uEnd, segs, t3Bot.offsetM - 0.45, t3Bot.floorYM - 0.08, t3Top.offsetM + 0.8, t3Top.floorYM - 0.08)
    );

    // 4. Merge all stepped risers + vertex-colored section treads across Tier 1, 2, 3
    for (const sec of SECTIONS) {
      if (sec.bearingStartDeg === undefined || sec.bearingEndDeg === undefined) continue;
      const cat = TICKET_CATEGORIES[sec.category];
      const colorHex = new THREE.Color(cat.colorHex).multiplyScalar(0.82).getHex();
      const sSegs = Math.max(4, Math.round((sec.bearingEndDeg - sec.bearingStartDeg) / 5));

      if (cat.kind === 'tier_1') {
        for (let r = 1; r <= 22; r++) {
          const prof = tier1RowProfile(r);
          const prevY = r === 1 ? prof.floorYM : tier1RowProfile(r - 1).floorYM;
          if (r > 1) {
            concreteGeos.push(
              this.createSteppedQuadGeometry(sec.bearingStartDeg, sec.bearingEndDeg, sSegs, prof.offsetM - 0.42, prevY, prof.offsetM - 0.42, prof.floorYM)
            );
          }
          coloredTreadGeos.push(
            bakeGeometryColor(
              this.createSteppedQuadGeometry(sec.bearingStartDeg, sec.bearingEndDeg, sSegs, prof.offsetM - 0.42, prof.floorYM, prof.offsetM + 0.43, prof.floorYM),
              colorHex
            )
          );
        }
      } else if (cat.kind === 'tier_2') {
        for (let r = 1; r <= 18; r++) {
          const prof = tier2RowProfile(r);
          const prevY = r === 1 ? prof.floorYM : tier2RowProfile(r - 1).floorYM;
          if (r > 1) {
            concreteGeos.push(
              this.createSteppedQuadGeometry(sec.bearingStartDeg, sec.bearingEndDeg, sSegs, prof.offsetM - 0.42, prevY, prof.offsetM - 0.42, prof.floorYM)
            );
          }
          coloredTreadGeos.push(
            bakeGeometryColor(
              this.createSteppedQuadGeometry(sec.bearingStartDeg, sec.bearingEndDeg, sSegs, prof.offsetM - 0.42, prof.floorYM, prof.offsetM + 0.42, prof.floorYM),
              colorHex
            )
          );
        }
      } else if (cat.kind === 'tier_3') {
        for (let r = 1; r <= 28; r++) {
          const prof = tier3RowProfile(r);
          const prevY = r === 1 ? prof.floorYM : tier3RowProfile(r - 1).floorYM;
          if (r > 1) {
            concreteGeos.push(
              this.createSteppedQuadGeometry(sec.bearingStartDeg, sec.bearingEndDeg, sSegs, prof.offsetM - 0.41, prevY, prof.offsetM - 0.41, prof.floorYM)
            );
          }
          coloredTreadGeos.push(
            bakeGeometryColor(
              this.createSteppedQuadGeometry(sec.bearingStartDeg, sec.bearingEndDeg, sSegs, prof.offsetM - 0.41, prof.floorYM, prof.offsetM + 0.41, prof.floorYM),
              colorHex
            )
          );
        }
      }

      // Vomitory tunnel portal at section midpoint
      const midB = (sec.bearingStartDeg + sec.bearingEndDeg) * 0.5;
      const vProf = cat.kind === 'tier_1' ? tier1RowProfile(16) : cat.kind === 'tier_2' ? tier2RowProfile(12) : tier3RowProfile(16);
      const pt = bowlPointAtOffset(midB, vProf.offsetM + 0.5);
      const portal = new THREE.BoxGeometry(2.2, 2.5, 1.2);
      portal.rotateY(Math.atan2(pt.nx, pt.nz));
      portal.translate(pt.x, vProf.floorYM + 1.2, pt.z);
      portalGeos.push(portal);
    }

    // 5. Tier 2 & Tier 3 Concrete Balcony Soffits & Parapet Walls
    const t2SoffOutY =
      JIS_DIMENSIONS.tier2SoffitStartHeightM +
      (JIS_DIMENSIONS.tier2SoffitEndOffsetM - JIS_DIMENSIONS.tier2SoffitStartOffsetM) * JIS_DIMENSIONS.tier2SoffitSlope;
    const t3SoffOutY =
      JIS_DIMENSIONS.tier3SoffitStartHeightM +
      (JIS_DIMENSIONS.tier3SoffitEndOffsetM - JIS_DIMENSIONS.tier3SoffitStartOffsetM) * JIS_DIMENSIONS.tier3SoffitSlope;
    concreteGeos.push(
      this.createSteppedQuadGeometry(0, 360, 80, JIS_DIMENSIONS.tier2SoffitStartOffsetM, JIS_DIMENSIONS.tier2SoffitStartHeightM, JIS_DIMENSIONS.tier2SoffitEndOffsetM, t2SoffOutY),
      this.createSteppedQuadGeometry(0, 360, 80, JIS_DIMENSIONS.tier3SoffitStartOffsetM, JIS_DIMENSIONS.tier3SoffitStartHeightM, JIS_DIMENSIONS.tier3SoffitEndOffsetM, t3SoffOutY),
      this.createSteppedQuadGeometry(0, 360, 80, JIS_DIMENSIONS.tier3SoffitStartOffsetM, JIS_DIMENSIONS.tier3SoffitStartHeightM, t3Bot.offsetM - 0.42, t3Bot.floorYM + 0.8),
      this.createSteppedQuadGeometry(0, 360, 80, t1Top.offsetM + 0.7, t1Top.floorYM, t2Bot.offsetM - 0.45, t2Bot.floorYM + 0.6)
    );

    // Emit just 3 merged draw calls for the entire 82,000-capacity concrete & colored JIS bowl!
    this.scene.add(
      new THREE.Mesh(
        mergeIndexedGeometries(concreteGeos),
        new THREE.MeshStandardMaterial({ color: 0x1b2634, roughness: 0.85, side: THREE.DoubleSide })
      )
    );
    this.scene.add(
      new THREE.Mesh(
        mergeIndexedGeometries(coloredTreadGeos),
        new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72, metalness: 0.06, side: THREE.DoubleSide })
      )
    );
    this.scene.add(
      new THREE.Mesh(
        mergeIndexedGeometries(portalGeos),
        new THREE.MeshBasicMaterial({ color: 0x050910 })
      )
    );

    // 6. Tier-2 Illuminated BLOOD SAGA LED Ribbon Board (64°..296°, left-to-right unmirrored!)
    const ribbonGeo = this.createSteppedQuadGeometry(
      uStart,
      uEnd,
      64,
      t2Bot.offsetM - 0.55,
      14.9,
      t2Bot.offsetM - 0.55,
      16.55,
      'vertical'
    );
    this.scene.add(
      new THREE.Mesh(
        ribbonGeo,
        new THREE.MeshBasicMaterial({ map: this.ribbonLedTex, side: THREE.DoubleSide })
      )
    );

    // 7. Iconic JIS Curved Perforated Metallic Wave Exterior Facade (Y = 0..69 m)
    const facadeGeo = this.createSteppedQuadGeometry(
      0,
      360,
      84,
      JIS_DIMENSIONS.outerWallOffsetM,
      0.0,
      JIS_DIMENSIONS.outerWallOffsetM + 1.6,
      69.0,
      'vertical'
    );
    this.scene.add(
      new THREE.Mesh(
        facadeGeo,
        new THREE.MeshStandardMaterial({
          map: this.waveFacadeTex,
          roughness: 0.65,
          metalness: 0.35,
          side: THREE.DoubleSide,
        })
      )
    );
  }

  private buildJisRetractableRoof(): void {
    const segs = 64;

    // Outer fixed roof ring
    this.roofFixedMesh = new THREE.Mesh(
      this.createSteppedQuadGeometry(0, 360, segs, 27.0, 71.5, 56.0, 69.0),
      new THREE.MeshStandardMaterial({
        color: 0x263244,
        roughness: 0.55,
        metalness: 0.5,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 1.0,
      })
    );
    this.scene.add(this.roofFixedMesh);

    // Center Retractable ETFE Membrane Dome (closes in Night/Encore, opens in Soundcheck)
    const rectShape = new THREE.Shape();
    for (let i = 0; i <= segs; i++) {
      const b = (i / segs) * 360;
      const p = bowlPointAtOffset(b, 27.2);
      if (i === 0) rectShape.moveTo(p.x, -p.z);
      else rectShape.lineTo(p.x, -p.z);
    }
    const rectGeo = new THREE.ShapeGeometry(rectShape);
    // Normalize UVs across the center roof dome for the ETFE pillow grid texture
    const pos = rectGeo.getAttribute('position');
    const uvs = new Float32Array(pos.count * 2);
    for (let i = 0; i < pos.count; i++) {
      uvs[i * 2] = (pos.getX(i) + 70) / 140;
      uvs[i * 2 + 1] = (pos.getY(i) + 88) / 176;
    }
    rectGeo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));

    this.roofRetractableMesh = new THREE.Mesh(
      rectGeo,
      new THREE.MeshStandardMaterial({
        map: this.etfeTex,
        color: 0x64748b,
        emissive: 0x09131d,
        emissiveIntensity: 0.35,
        roughness: 0.48,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.78,
      })
    );
    this.roofRetractableMesh.rotation.x = -Math.PI / 2;
    this.roofRetractableMesh.position.y = 71.8;
    this.scene.add(this.roofRetractableMesh);

    // Merge all 40 radial spaceframe ribs + JIS's Twin North-South Arched Mega-Trusses into 1 draw call!
    const trussGeos: THREE.BufferGeometry[] = [];
    const dummy = new THREE.Object3D();

    for (let i = 0; i < 40; i++) {
      const b = (i / 40) * 360;
      const pIn = bowlPointAtOffset(b, 27.0);
      const pOut = bowlPointAtOffset(b, 55.0);
      const vIn = new THREE.Vector3(pIn.x, 71.2, pIn.z);
      const vOut = new THREE.Vector3(pOut.x, 68.8, pOut.z);
      const len = vIn.distanceTo(vOut);
      const mid = new THREE.Vector3().addVectors(vIn, vOut).multiplyScalar(0.5);
      const rib = new THREE.BoxGeometry(0.45, 0.75, len);
      dummy.position.copy(mid);
      dummy.lookAt(vOut);
      dummy.updateMatrix();
      rib.applyMatrix4(dummy.matrix);
      trussGeos.push(rib);
    }

    // Signature JIS Twin Arched Mega-Trusses spanning North-South at X = ±26 m
    [-26, 26].forEach((tx) => {
      const archSteps = 18;
      for (let s = 0; s < archSteps; s++) {
        const t0 = s / archSteps;
        const t1 = (s + 1) / archSteps;
        const z0 = -84 + t0 * 168;
        const z1 = -84 + t1 * 168;
        const y0 = 70.5 + Math.sin(t0 * Math.PI) * 7.5;
        const y1 = 70.5 + Math.sin(t1 * Math.PI) * 7.5;
        const p0 = new THREE.Vector3(tx, y0, z0);
        const p1 = new THREE.Vector3(tx, y1, z1);
        const segLen = p0.distanceTo(p1);
        const chord = new THREE.BoxGeometry(1.1, 1.3, segLen);
        dummy.position.copy(p0).add(p1).multiplyScalar(0.5);
        dummy.lookAt(p1);
        dummy.updateMatrix();
        chord.applyMatrix4(dummy.matrix);
        trussGeos.push(chord);
      }
    });

    this.roofTrussMesh = new THREE.Mesh(
      mergeIndexedGeometries(trussGeos),
      new THREE.MeshStandardMaterial({
        color: 0x94a3b8,
        metalness: 0.7,
        roughness: 0.35,
        transparent: true,
        opacity: 1.0,
      })
    );
    this.scene.add(this.roofTrussMesh);
  }

  private buildBloodSagaStage(): void {
    const stageGroup = new THREE.Group();
    this.scene.add(stageGroup);

    const deckTopMat = new THREE.MeshStandardMaterial({
      map: this.stageDeckTex,
      roughness: 0.32,
      metalness: 0.4,
    });
    const deckSideMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.55, metalness: 0.3 });
    const crimsonRimMat = new THREE.MeshBasicMaterial({ color: 0xef2323 });
    const silverRimMat = new THREE.MeshBasicMaterial({ color: 0xe2e8f0 });

    // Main Stage Deck (46 m x 16 m x 2.2 m)
    const mainDeck = new THREE.Mesh(
      new THREE.BoxGeometry(
        JIS_DIMENSIONS.mainStageWidthM,
        JIS_DIMENSIONS.mainStageDeckHeightM,
        JIS_DIMENSIONS.mainStageDepthM
      ),
      [deckSideMat, deckSideMat, deckTopMat, deckSideMat, deckSideMat, deckSideMat]
    );
    mainDeck.position.set(0, JIS_DIMENSIONS.mainStageDeckHeightM * 0.5, -43.0);
    stageGroup.add(mainDeck);

    const mainRim = new THREE.Mesh(
      new THREE.BoxGeometry(JIS_DIMENSIONS.mainStageWidthM + 0.22, 0.14, JIS_DIMENSIONS.mainStageDepthM + 0.22),
      crimsonRimMat
    );
    mainRim.position.set(0, JIS_DIMENSIONS.mainStageDeckHeightM + 0.04, -43.0);
    stageGroup.add(mainRim);

    // Stage Truss Towers, Overhead Roof Canopy & Curved Main PA Speaker Hangs (merged into 2 clean meshes!)
    const stageRoof = new THREE.Mesh(
      new THREE.BoxGeometry(44.5, 1.1, 15.2),
      new THREE.MeshStandardMaterial({ color: 0x0b121c, roughness: 0.55, metalness: 0.45 })
    );
    stageRoof.position.set(0, 18.2, -43.5);
    stageGroup.add(stageRoof);

    const latticeMat = new THREE.MeshStandardMaterial({
      map: this.trussTex,
      transparent: true,
      alphaTest: 0.25,
      side: THREE.DoubleSide,
      roughness: 0.45,
      metalness: 0.65,
    });
    const trussGeos: THREE.BufferGeometry[] = [];
    [
      [-21.5, -36.5],
      [21.5, -36.5],
      [-21.5, -50.0],
      [21.5, -50.0],
    ].forEach(([px, pz]) => {
      const col = new THREE.BoxGeometry(1.15, 16.5, 1.15);
      col.translate(px, 10.2, pz);
      trussGeos.push(col);
    });
    stageGroup.add(new THREE.Mesh(mergeIndexedGeometries(trussGeos), latticeMat));

    // Curved J-array Main PA speaker hangs flanking Main LED
    const speakerGeos: THREE.BufferGeometry[] = [];
    [-19.2, 19.2].forEach((sx) => {
      for (let k = 0; k < 7; k++) {
        const box = new THREE.BoxGeometry(1.6, 0.52, 1.15);
        box.rotateX(k * 0.06);
        box.translate(sx, 15.6 - k * 0.56, -37.2 + k * 0.1);
        speakerGeos.push(box);
      }
    });
    stageGroup.add(
      new THREE.Mesh(
        mergeIndexedGeometries(speakerGeos),
        new THREE.MeshStandardMaterial({ color: 0x090d14, roughness: 0.5, metalness: 0.4 })
      )
    );

    // Main Backdrop LED Wall (32 m x 12 m) facing South (+Z) — FrontSide so strictly unmirrored!
    const ledMat = new THREE.MeshBasicMaterial({ map: this.ledTexture, side: THREE.FrontSide });
    const ledBackMat = new THREE.MeshStandardMaterial({ color: 0x080d14, roughness: 0.7 });

    const mainLedBacking = new THREE.Mesh(
      new THREE.BoxGeometry(JIS_DIMENSIONS.mainLedWidthM, JIS_DIMENSIONS.mainLedHeightM, 0.45),
      ledBackMat
    );
    mainLedBacking.position.set(0, 8.5, JIS_DIMENSIONS.mainLedZ);
    stageGroup.add(mainLedBacking);

    const mainLedFront = new THREE.Mesh(
      new THREE.PlaneGeometry(JIS_DIMENSIONS.mainLedWidthM, JIS_DIMENSIONS.mainLedHeightM),
      ledMat
    );
    mainLedFront.position.set(0, 8.5, JIS_DIMENSIONS.mainLedZ + 0.25);
    mainLedFront.lookAt(0, 8.5, 0);
    stageGroup.add(mainLedFront);

    // Two Angled Side IMAG LED Screens facing West/SW & East/SE (unmirrored!)
    const addSideImag = (x: number, z: number, lookX: number, lookZ: number) => {
      const grp = new THREE.Group();
      grp.position.set(x, 8.8, z);
      grp.lookAt(lookX, 8.8, lookZ);
      const back = new THREE.Mesh(new THREE.BoxGeometry(11.0, 8.5, 0.35), ledBackMat);
      const screen = new THREE.Mesh(new THREE.PlaneGeometry(11.0, 8.5), ledMat);
      screen.position.z = 0.2;
      grp.add(back, screen);
      stageGroup.add(grp);
    };
    addSideImag(-22.8, -38.5, -22.8 - 6.0, -38.5 + 8.0);
    addSideImag(22.8, -38.5, 22.8 + 6.0, -38.5 + 8.0);

    // Seamless Unified Extended BLOOD SAGA Stage (Thrust + Diamond B-Stage + Swept Wings) via ExtrudeGeometry
    const extShape = new THREE.Shape();
    extShape.moveTo(-2.1, 35.0);
    extShape.lineTo(2.1, 35.0);
    extShape.lineTo(2.1, 15.0);
    extShape.lineTo(15.5, 11.5);
    extShape.lineTo(15.5, 8.0);
    extShape.lineTo(6.2, 8.2);
    extShape.lineTo(0.0, 2.0);
    extShape.lineTo(-6.2, 8.2);
    extShape.lineTo(-15.5, 8.0);
    extShape.lineTo(-15.5, 11.5);
    extShape.lineTo(-2.1, 15.0);
    extShape.closePath();

    const extGeo = new THREE.ExtrudeGeometry(extShape, {
      depth: JIS_DIMENSIONS.extendedStageDeckHeightM,
      bevelEnabled: false,
    });
    // Normalize UVs across extended stage footprint for the obsidian/crimson stage deck texture
    const extPos = extGeo.getAttribute('position');
    const extUv = extGeo.getAttribute('uv');
    for (let i = 0; i < extPos.count; i++) {
      extUv.setXY(i, (extPos.getX(i) + 16) / 32, (extPos.getY(i) - 2) / 33);
    }

    const extDeck = new THREE.Mesh(extGeo, [deckTopMat, deckSideMat]);
    extDeck.rotation.x = -Math.PI / 2;
    stageGroup.add(extDeck);

    // Crisp glowing crimson & silver perimeter rim tracing the seamless Extended Stage silhouette
    const extPts = extShape.getPoints();
    const rimVerts = extPts.map((p) => new THREE.Vector3(p.x, JIS_DIMENSIONS.extendedStageDeckHeightM + 0.04, -p.y));
    stageGroup.add(new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(rimVerts), crimsonRimMat));

    const hubRing = new THREE.Mesh(new THREE.RingGeometry(4.2, 4.45, 4), silverRimMat);
    hubRing.rotation.x = -Math.PI / 2;
    hubRing.position.set(0, JIS_DIMENSIONS.extendedStageDeckHeightM + 0.03, JIS_DIMENSIONS.extendedStageCenterZ);
    stageGroup.add(hubRing);

    stageGroup.add(this.performersGroup);
  }

  private buildFohAndDelayTowers(): void {
    // Detailed FOH Sound & Lighting Compound
    const foh = JIS_DIMENSIONS.fohBounds;
    const fw = foh.xMax - foh.xMin;
    const fd = foh.zMax - foh.zMin;
    const fz = (foh.zMin + foh.zMax) * 0.5;

    const fohGroup = new THREE.Group();
    const fohBase = new THREE.Mesh(
      new THREE.BoxGeometry(fw, 1.35, fd),
      new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.75 })
    );
    fohBase.position.set(0, 0.68, fz);
    fohGroup.add(fohBase);

    const fohCanopy = new THREE.Mesh(
      new THREE.BoxGeometry(fw + 0.5, 0.42, fd + 0.5),
      new THREE.MeshStandardMaterial({ color: 0x0b111c, roughness: 0.6 })
    );
    fohCanopy.position.set(0, foh.heightM - 0.2, fz);
    fohGroup.add(fohCanopy);

    // Glowing Sound/Lighting Mixing Console Monitors inside FOH
    const desk = new THREE.Mesh(
      new THREE.BoxGeometry(fw - 2.4, 0.3, 1.4),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8 })
    );
    desk.position.set(0, 1.5, fz - 1.2);
    fohGroup.add(desk);

    const trussMat = new THREE.MeshStandardMaterial({
      map: this.trussTex,
      transparent: true,
      alphaTest: 0.25,
      side: THREE.DoubleSide,
      roughness: 0.45,
      metalness: 0.65,
    });
    const fohPostGeos: THREE.BufferGeometry[] = [];
    [
      [foh.xMin + 0.35, foh.zMin + 0.35],
      [foh.xMax - 0.35, foh.zMin + 0.35],
      [foh.xMin + 0.35, foh.zMax - 0.35],
      [foh.xMax - 0.35, foh.zMax - 0.35],
    ].forEach(([px, pz]) => {
      const post = new THREE.BoxGeometry(0.4, foh.heightM, 0.4);
      post.translate(px, foh.heightM * 0.5, pz);
      fohPostGeos.push(post);
    });
    fohGroup.add(new THREE.Mesh(mergeIndexedGeometries(fohPostGeos), trussMat));
    this.scene.add(fohGroup);

    // 4 Lattice-Truss Delay Towers with Curved J-Line-Array Speakers + Relay Screens
    const delayScreenMat = new THREE.MeshBasicMaterial({ map: this.ledTexture, side: THREE.FrontSide });
    const towerMastGeos: THREE.BufferGeometry[] = [];
    const towerHardwareGeos: THREE.BufferGeometry[] = [];

    for (const dt of DELAY_TOWERS) {
      const mast = new THREE.BoxGeometry(1.15, dt.heightM, 1.15);
      mast.translate(dt.x, dt.heightM * 0.5, dt.z);
      towerMastGeos.push(mast);

      const cap = new THREE.BoxGeometry(2.5, 0.45, 2.5);
      cap.translate(dt.x, dt.heightM, dt.z);
      towerHardwareGeos.push(cap);

      // 8 curved J-array speaker cabinets per delay tower
      for (let k = 0; k < 8; k++) {
        const spk = new THREE.BoxGeometry(1.45, 0.44, 0.95);
        spk.rotateX(k * 0.075);
        spk.translate(dt.x, 14.2 - k * 0.48, dt.z + 0.9 + k * 0.08);
        towerHardwareGeos.push(spk);
      }

      if (dt.id === 'side_left' || dt.id === 'side_right') {
        const back = new THREE.BoxGeometry(5.6, 3.4, 0.25);
        back.translate(dt.x, 14.8, dt.z + 1.15);
        towerHardwareGeos.push(back);

        const screen = new THREE.Mesh(new THREE.PlaneGeometry(5.6, 3.4), delayScreenMat);
        screen.position.set(dt.x, 14.8, dt.z + 1.32);
        screen.lookAt(dt.x, 14.8, dt.z + 30);
        this.scene.add(screen);
      }
    }

    this.scene.add(new THREE.Mesh(mergeIndexedGeometries(towerMastGeos), trussMat));
    this.scene.add(
      new THREE.Mesh(
        mergeIndexedGeometries(towerHardwareGeos),
        new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.55, metalness: 0.4 })
      )
    );
  }

  private buildCrowdAndBongOcean(): void {
    const crowdMatrices: THREE.Matrix4[] = [];
    const crowdColors: THREE.Color[] = [];
    const bongCoords: number[] = [];
    const bongColors: number[] = [];
    const bongPhases: number[] = [];
    const dummy = new THREE.Object3D();

    const addFan = (x: number, floorY: number, z: number, yaw: number, isFloor: boolean) => {
      const heightM = 1.50 + 0.5 * (Math.random() + Math.random()) * 0.28;
      const seatedDrop = isFloor ? 0 : 0.34;
      dummy.position.set(x, floorY - seatedDrop, z);
      dummy.rotation.set(0, yaw, 0);
      dummy.scale.set(0.95 + Math.random() * 0.12, heightM, 0.95 + Math.random() * 0.12);
      dummy.updateMatrix();
      crowdMatrices.push(dummy.matrix.clone());
      // Varied dark & muted concert outfits
      const r = 0.08 + Math.random() * 0.16;
      const g = 0.08 + Math.random() * 0.12;
      const b = 0.10 + Math.random() * 0.16;
      crowdColors.push(new THREE.Color(r, g, b));

      bongCoords.push(x, floorY + (isFloor ? 1.52 : 1.30) + Math.random() * 0.24, z);
      bongColors.push(0.95, 0.95, 0.98);
      bongPhases.push(Math.atan2(x, z) + Math.hypot(x, z) * 0.06);
    };

    // VIP & Floor fans first so Soundcheck slice cleanly shows VIP pit only!
    for (const sec of SECTIONS) {
      if (sec.xMin === undefined || sec.xMax === undefined || sec.zMin === undefined || sec.zMax === undefined) continue;
      const isVip = sec.category === 'vip';
      if (!isVip) continue;
      for (let r = sec.rowMin; r <= sec.rowMax; r += 2) {
        const z = sec.zMin + 0.7 + ((r - sec.rowMin) / Math.max(1, sec.rowMax - sec.rowMin)) * (sec.zMax - sec.zMin - 1.4);
        for (let s = 1; s <= sec.seatsPerRow; s += 2) {
          const x = sec.xMin + 0.8 + ((s - 1) / Math.max(1, sec.seatsPerRow - 1)) * (sec.xMax - sec.xMin - 1.6);
          addFan(x, 0.05, z, 0, true);
        }
      }
    }
    this.soundcheckCrowdCount = crowdMatrices.length;

    // CAT 1 & CAT 2C Floor fans
    for (const sec of SECTIONS) {
      if (sec.xMin === undefined || sec.xMax === undefined || sec.zMin === undefined || sec.zMax === undefined) continue;
      if (sec.category === 'vip') continue;
      for (let r = sec.rowMin; r <= sec.rowMax; r += 2) {
        const z = sec.zMin + 0.7 + ((r - sec.rowMin) / Math.max(1, sec.rowMax - sec.rowMin)) * (sec.zMax - sec.zMin - 1.4);
        for (let s = 1; s <= sec.seatsPerRow; s += 2) {
          const x = sec.xMin + 0.8 + ((s - 1) / Math.max(1, sec.seatsPerRow - 1)) * (sec.xMax - sec.xMin - 1.6);
          addFan(x, 0.05, z, 0, true);
        }
      }
    }

    // Tier 1, Tier 2 & Tier 3 Tribune fans across the entire JIS U-bowl
    for (const sec of SECTIONS) {
      if (sec.bearingStartDeg === undefined || sec.bearingEndDeg === undefined) continue;
      const cat = TICKET_CATEGORIES[sec.category];
      const span = sec.bearingEndDeg - sec.bearingStartDeg;
      const angularCount = Math.max(7, Math.round(span * 0.72));
      const rowStep = cat.kind === 'tier_3' ? 3 : 2;

      for (let r = sec.rowMin; r <= sec.rowMax; r += rowStep) {
        const prof =
          cat.kind === 'tier_1' ? tier1RowProfile(r) : cat.kind === 'tier_2' ? tier2RowProfile(r) : tier3RowProfile(r);
        for (let i = 0; i < angularCount; i++) {
          const b = sec.bearingStartDeg + ((i + 0.5) / angularCount) * span;
          const pt = bowlPointAtOffset(b, prof.offsetM);
          addFan(pt.x, prof.floorYM, pt.z, Math.atan2(-pt.nx, -pt.nz), false);
        }
      }
    }

    this.totalCrowdCount = crowdMatrices.length;
    this.crowdBaseMatrices = crowdMatrices;
    this.crowdBasePos = new Float32Array(this.totalCrowdCount * 3);

    // Low-poly full-body concertgoer silhouette (1 draw call for entire stadium)
    const fanGeo = createGlobalSpectatorGeometry();

    this.globalCrowdMesh = new THREE.InstancedMesh(
      fanGeo,
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9 }),
      this.totalCrowdCount
    );
    const tmpPos = new THREE.Vector3();
    crowdMatrices.forEach((m, idx) => {
      this.globalCrowdMesh.setMatrixAt(idx, m);
      this.globalCrowdMesh.setColorAt(idx, crowdColors[idx]);
      tmpPos.setFromMatrixPosition(m);
      this.crowdBasePos[idx * 3] = tmpPos.x;
      this.crowdBasePos[idx * 3 + 1] = tmpPos.y;
      this.crowdBasePos[idx * 3 + 2] = tmpPos.z;
    });
    this.globalCrowdMesh.instanceMatrix.needsUpdate = true;
    if (this.globalCrowdMesh.instanceColor) this.globalCrowdMesh.instanceColor.needsUpdate = true;
    this.scene.add(this.globalCrowdMesh);

    // Soft additive ENGENE Bong Ocean Points (1 draw call + proximity filtered around active seat!)
    this.bongCount = bongPhases.length;
    this.bongBasePos = new Float32Array(bongCoords);
    this.bongBaseCol = new Float32Array(bongColors);
    this.bongPhases = new Float32Array(bongPhases);
    this.bongAngles = new Float32Array(this.bongCount);
    this.bongHeights = new Float32Array(this.bongCount);
    this.bongDists = new Float32Array(this.bongCount);
    for (let i = 0; i < this.bongCount; i++) {
      const bx = this.bongBasePos[i * 3];
      const by = this.bongBasePos[i * 3 + 1];
      const bz = this.bongBasePos[i * 3 + 2];
      this.bongAngles[i] = Math.atan2(bx, -bz);
      this.bongHeights[i] = by;
      this.bongDists[i] = Math.hypot(bx, bz + 42);
    }

    const bongGeo = new THREE.BufferGeometry();
    bongGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.bongBasePos), 3));
    bongGeo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(this.bongBaseCol), 3));

    this.bongPoints = new THREE.Points(
      bongGeo,
      new THREE.PointsMaterial({
        size: 0.52,
        map: this.radialGlowTex,
        vertexColors: true,
        transparent: true,
        opacity: 0.92,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        sizeAttenuation: true,
      })
    );
    this.scene.add(this.bongPoints);
  }

  private buildGlobalSeats(): void {
    const matrices: THREE.Matrix4[] = [];
    const colors: THREE.Color[] = [];
    const dummy = new THREE.Object3D();

    for (const sec of SECTIONS) {
      const cat = TICKET_CATEGORIES[sec.category];
      // Strictly exclude VIP Standing pits (no chairs in standing areas)
      if (cat.kind === 'floor_standing') continue;

      const seatColor = new THREE.Color(cat.colorHex).multiplyScalar(0.8);

      if (cat.kind === 'floor_seated') {
        if (sec.xMin === undefined || sec.xMax === undefined || sec.zMin === undefined || sec.zMax === undefined) continue;
        for (let r = sec.rowMin; r <= sec.rowMax; r += 2) {
          const z =
            sec.zMin +
            0.55 +
            ((r - sec.rowMin) / Math.max(1, sec.rowMax - sec.rowMin)) * (sec.zMax - sec.zMin - 1.1);
          for (let s = 1; s <= sec.seatsPerRow; s += 2) {
            const x =
              sec.xMin + 0.65 + ((s - 1) / Math.max(1, sec.seatsPerRow - 1)) * (sec.xMax - sec.xMin - 1.3);
            dummy.position.set(x, 0.05, z);
            dummy.rotation.set(0, Math.PI, 0);
            dummy.updateMatrix();
            matrices.push(dummy.matrix.clone());
            colors.push(seatColor);
          }
        }
      } else if (sec.bearingStartDeg !== undefined && sec.bearingEndDeg !== undefined) {
        const span = sec.bearingEndDeg - sec.bearingStartDeg;
        const angularCount = Math.max(8, Math.round(span * 0.78));
        const rowStep = cat.kind === 'tier_3' ? 2 : 1;

        for (let r = sec.rowMin; r <= sec.rowMax; r += rowStep) {
          const prof =
            cat.kind === 'tier_1'
              ? tier1RowProfile(r)
              : cat.kind === 'tier_2'
              ? tier2RowProfile(r)
              : tier3RowProfile(r);
          for (let i = 0; i < angularCount; i++) {
            const b = sec.bearingStartDeg + ((i + 0.5) / angularCount) * span;
            const pt = bowlPointAtOffset(b, prof.offsetM);
            dummy.position.set(pt.x, prof.floorYM, pt.z);
            dummy.rotation.set(0, Math.atan2(-pt.nx, -pt.nz), 0);
            dummy.updateMatrix();
            matrices.push(dummy.matrix.clone());
            colors.push(seatColor);
          }
        }
      }
    }

    this.totalSeatCount = matrices.length;
    this.seatBaseMatrices = matrices;
    this.seatBasePos = new Float32Array(this.totalSeatCount * 3);

    this.globalSeatsMesh = new THREE.InstancedMesh(
      createLowPolyGlobalChairGeometry(),
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.62 }),
      this.totalSeatCount
    );
    this.globalSeatsMesh.frustumCulled = false;

    const tmpPos = new THREE.Vector3();
    matrices.forEach((m, idx) => {
      this.globalSeatsMesh.setMatrixAt(idx, m);
      this.globalSeatsMesh.setColorAt(idx, colors[idx]);
      tmpPos.setFromMatrixPosition(m);
      this.seatBasePos[idx * 3] = tmpPos.x;
      this.seatBasePos[idx * 3 + 1] = tmpPos.y;
      this.seatBasePos[idx * 3 + 2] = tmpPos.z;
    });
    this.globalSeatsMesh.instanceMatrix.needsUpdate = true;
    if (this.globalSeatsMesh.instanceColor) this.globalSeatsMesh.instanceColor.needsUpdate = true;
    this.scene.add(this.globalSeatsMesh);
  }

  private initLocalNeighborhoodPool(): void {
    // Pre-allocate pooled InstancedMeshes once -> ZERO geometry/material allocations on slider drag!
    const stepGeo = new THREE.BoxGeometry(8.2, 0.36, 0.85);
    this.localStepsMesh = new THREE.InstancedMesh(
      stepGeo,
      new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.88 }),
      20
    );

    const tribuneChair = createTribuneChairGeometries();
    this.localTribuneFramesMesh = new THREE.InstancedMesh(
      tribuneChair.frameGeo,
      new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.48, metalness: 0.35 }),
      MAX_LOCAL_SLOTS
    );
    this.localTribuneShellsMat = new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      vertexColors: true,
      roughness: 0.52,
    });
    this.localTribuneShellsMesh = new THREE.InstancedMesh(
      tribuneChair.shellGeo,
      this.localTribuneShellsMat,
      MAX_LOCAL_SLOTS
    );

    const floorChair = createFloorFoldingChairGeometries();
    this.localFloorFramesMesh = new THREE.InstancedMesh(
      floorChair.frameGeo,
      new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45, metalness: 0.45 }),
      MAX_LOCAL_SLOTS
    );
    this.localFloorShellsMat = new THREE.MeshStandardMaterial({
      color: 0xf200b8,
      vertexColors: true,
      roughness: 0.55,
    });
    this.localFloorShellsMesh = new THREE.InstancedMesh(
      floorChair.shellGeo,
      this.localFloorShellsMat,
      MAX_LOCAL_SLOTS
    );

    // Anatomically proportioned local seated & standing human spectator pools
    const seatedHuman = createSeatedSpectatorGeometries();
    const standHuman = createStandingSpectatorGeometries();

    const makeSpecMesh = (geo: THREE.BufferGeometry) =>
      new THREE.InstancedMesh(geo, new THREE.MeshLambertMaterial({ color: 0xffffff }), MAX_LOCAL_SLOTS);

    this.localSeatedLegsMesh = makeSpecMesh(seatedHuman.legsGeo);
    this.localSeatedOutfitMesh = makeSpecMesh(seatedHuman.outfitGeo);
    this.localSeatedSkinMesh = makeSpecMesh(seatedHuman.skinGeo);
    this.localSeatedHairMesh = makeSpecMesh(seatedHuman.hairGeo);

    this.localStandLegsMesh = makeSpecMesh(standHuman.legsGeo);
    this.localStandOutfitMesh = makeSpecMesh(standHuman.outfitGeo);
    this.localStandSkinMesh = makeSpecMesh(standHuman.skinGeo);
    this.localStandHairMesh = makeSpecMesh(standHuman.hairGeo);

    const armGeo = new THREE.CapsuleGeometry(0.032, 0.22, 3, 6);
    this.localArmsMesh = new THREE.InstancedMesh(
      armGeo,
      new THREE.MeshLambertMaterial({ color: 0xffffff }),
      MAX_LOCAL_SLOTS
    );

    // Realistic miniature ENGENE Bong (slim handle + small glowing globe + soft additive halo)
    const handleGeo = new THREE.CylinderGeometry(0.015, 0.013, 0.16, 6);
    this.localBongHandlesMesh = new THREE.InstancedMesh(
      handleGeo,
      new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.5 }),
      MAX_LOCAL_SLOTS
    );

    const globeGeo = new THREE.SphereGeometry(0.044, 8, 8);
    this.localBongGlobesMesh = new THREE.InstancedMesh(
      globeGeo,
      new THREE.MeshBasicMaterial({ color: 0xfecaca }),
      MAX_LOCAL_SLOTS
    );

    const localGlowGeo = new THREE.BufferGeometry();
    localGlowGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(MAX_LOCAL_SLOTS * 3), 3));
    this.localBongGlowPoints = new THREE.Points(
      localGlowGeo,
      new THREE.PointsMaterial({
        size: 0.28,
        color: 0xef4444,
        map: this.radialGlowTex,
        transparent: true,
        opacity: 0.85,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        sizeAttenuation: true,
      })
    );

    // Front glass safety railing on Row 1
    this.localFrontRailMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.038, 0.038, 7.5, 8),
      new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.75, roughness: 0.25 })
    );
    this.localFrontGlassMesh = new THREE.Mesh(
      new THREE.BoxGeometry(7.5, 0.9, 0.03),
      new THREE.MeshBasicMaterial({ color: 0x93c5fd, transparent: true, opacity: 0.14 })
    );
    this.localRailGroup.add(this.localFrontRailMesh, this.localFrontGlassMesh);

    // Pooled InstancedMeshes move dynamically across the 180m stadium, so disable origin-bound frustum culling
    [
      this.localStepsMesh,
      this.localTribuneFramesMesh,
      this.localTribuneShellsMesh,
      this.localFloorFramesMesh,
      this.localFloorShellsMesh,
      this.localSeatedLegsMesh,
      this.localSeatedOutfitMesh,
      this.localSeatedSkinMesh,
      this.localSeatedHairMesh,
      this.localStandLegsMesh,
      this.localStandOutfitMesh,
      this.localStandSkinMesh,
      this.localStandHairMesh,
      this.localArmsMesh,
      this.localBongHandlesMesh,
      this.localBongGlobesMesh,
      this.localBongGlowPoints,
    ].forEach((obj) => {
      obj.frustumCulled = false;
    });

    this.scene.add(
      this.localStepsMesh,
      this.localTribuneFramesMesh,
      this.localTribuneShellsMesh,
      this.localFloorFramesMesh,
      this.localFloorShellsMesh,
      this.localSeatedLegsMesh,
      this.localSeatedOutfitMesh,
      this.localSeatedSkinMesh,
      this.localSeatedHairMesh,
      this.localStandLegsMesh,
      this.localStandOutfitMesh,
      this.localStandSkinMesh,
      this.localStandHairMesh,
      this.localArmsMesh,
      this.localBongHandlesMesh,
      this.localBongGlobesMesh,
      this.localBongGlowPoints,
      this.localRailGroup
    );
  }

  private buildEuphoriaEffects(): void {
    // 1. 12 Stage Pyro Flame Jets (8 across Main Stage lip + 4 across Extended B-Stage)
    this.pyroNozzles = [
      [-21, 2.25, -35.2],
      [-15, 2.25, -35.2],
      [-9, 2.25, -35.2],
      [-3, 2.25, -35.2],
      [3, 2.25, -35.2],
      [9, 2.25, -35.2],
      [15, 2.25, -35.2],
      [21, 2.25, -35.2],
      [0, 2.0, -2.6],
      [-14.8, 2.0, -9.8],
      [14.8, 2.0, -9.8],
      [0, 2.0, -14.5],
    ];
    const flameGeo = new THREE.ConeGeometry(1.05, 1.0, 8, 1, true);
    flameGeo.translate(0, 0.5, 0);
    this.pyroMesh = new THREE.InstancedMesh(
      flameGeo,
      new THREE.MeshBasicMaterial({
        map: this.flameTex,
        transparent: true,
        opacity: 0.94,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
      this.pyroNozzles.length
    );
    this.pyroMesh.frustumCulled = false;
    this.pyroMesh.visible = false;
    this.scene.add(this.pyroMesh);

    // 2. 6 Sweeping Overhead Concert Lasers
    this.laserMat = new THREE.MeshBasicMaterial({
      color: 0xef2323,
      map: this.softBeamTex,
      transparent: true,
      opacity: 0.42,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const laserGeo = new THREE.PlaneGeometry(1.1, 96);
    laserGeo.translate(0, 48, 0);
    for (let i = 0; i < 6; i++) {
      const lx = -17.5 + i * 7.0;
      const beam = new THREE.Mesh(laserGeo, this.laserMat);
      beam.position.set(lx, 17.6, -36.5);
      beam.rotation.x = 1.18;
      const baseRotZ = (i - 2.5) * -0.14;
      beam.rotation.z = baseRotZ;
      this.laserGroup.add(beam);
      this.laserMeshes.push({ mesh: beam, baseRotZ, phase: i * 0.85 });
    }
    this.laserGroup.visible = false;
    this.scene.add(this.laserGroup);

    // 3. 480 Fluttering Metallic Confetti Pieces (Encore celebration)
    const confettiGeo = new THREE.PlaneGeometry(0.36, 0.2);
    this.confettiMesh = new THREE.InstancedMesh(
      confettiGeo,
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
        side: THREE.DoubleSide,
      }),
      CONFETTI_COUNT
    );
    this.confettiMesh.frustumCulled = false;
    this.confettiMesh.visible = false;

    const palette = [0xef2323, 0xf8fafc, 0xfb7185, 0xfde047];
    const col = new THREE.Color();
    for (let i = 0; i < CONFETTI_COUNT; i++) {
      this.confettiPieces.push({
        x: (Math.random() - 0.5) * 108,
        y: 1 + Math.random() * 55,
        z: -38 + Math.random() * 100,
        fallSpeed: 3.6 + Math.random() * 3.2,
        driftPhase: Math.random() * Math.PI * 2,
        spinSpeed: 2.5 + Math.random() * 4.5,
      });
      col.setHex(palette[i % palette.length]);
      this.confettiMesh.setColorAt(i, col);
    }
    if (this.confettiMesh.instanceColor) this.confettiMesh.instanceColor.needsUpdate = true;
    this.scene.add(this.confettiMesh);
  }

  private buildSeatPin(): void {
    const pinMat = new THREE.MeshBasicMaterial({ color: 0xfacc15 });
    const beacon = new THREE.Mesh(new THREE.ConeGeometry(1.5, 4.4, 16), pinMat);
    beacon.rotation.x = Math.PI;
    beacon.position.y = 3.3;
    this.seatPinGroup.add(beacon);

    const ring = new THREE.Mesh(
      new THREE.RingGeometry(1.1, 2.0, 24),
      new THREE.MeshBasicMaterial({ color: 0xfacc15, side: THREE.DoubleSide })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.2;
    this.seatPinGroup.add(ring);
    this.seatPinGroup.visible = false;
  }

  private rebuildPerformers(viewer: ViewerParams): void {
    this.performersGroup.clear();
    this.performerMeshes = [];
    const performers = computePerformerPositions(viewer.stageFormation);
    const legMat = new THREE.MeshStandardMaterial({ color: 0x090d14, roughness: 0.6 });
    const skinMat = new THREE.MeshStandardMaterial({ color: 0xf3cfb6, roughness: 0.55 });
    const spotBeamMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      map: this.softBeamTex,
      transparent: true,
      opacity: 0.14,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    for (const p of performers) {
      const group = new THREE.Group();
      const footY = p.position.y - 0.89;
      group.position.set(p.position.x, footY, p.position.z);

      const legL = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.065, 0.84, 7), legMat);
      legL.position.set(-0.1, 0.42, 0);
      const legR = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.065, 0.84, 7), legMat);
      legR.position.set(0.1, 0.42, 0);
      group.add(legL, legR);

      // Tailored gothic stage coat with subtle member accent glow
      const coat = new THREE.Mesh(
        new THREE.CylinderGeometry(0.19, 0.22, 0.72, 9),
        new THREE.MeshStandardMaterial({
          color: new THREE.Color(p.accentHex).multiplyScalar(0.75),
          emissive: new THREE.Color(p.accentHex),
          emissiveIntensity: 0.42,
          roughness: 0.4,
        })
      );
      coat.position.y = 1.15;
      group.add(coat);

      const head = new THREE.Mesh(new THREE.SphereGeometry(0.125, 10, 8), skinMat);
      head.position.y = 1.63;
      group.add(head);

      const halo = new THREE.Mesh(
        new THREE.RingGeometry(0.36, 0.56, 18),
        new THREE.MeshBasicMaterial({ color: p.accentHex, side: THREE.DoubleSide })
      );
      halo.rotation.x = -Math.PI / 2;
      halo.position.y = 0.04;
      group.add(halo);

      if (viewer.atmosphere !== 'soundcheck' && this.quality === 'high') {
        const followSpot = new THREE.Mesh(new THREE.ConeGeometry(1.1, 14, 12, 1, true), spotBeamMat);
        followSpot.position.y = 7.0;
        group.add(followSpot);
      }

      this.performersGroup.add(group);
      this.performerMeshes.push(group);
    }
  }

  private rebuildLocalNeighborhood(
    sel: SeatSelection,
    seatPos: SeatPositionResult,
    viewer: ViewerParams
  ): void {
    const clamped = clampSelection(sel);
    const cat = TICKET_CATEGORIES[clamped.category];
    const sec = getSectionById(clamped.sectionId, clamped.category);

    const isStandingPit = cat.kind === 'floor_standing';
    const isFloorSeated = cat.kind === 'floor_seated';
    const isTribuneSeated = !isStandingPit && !isFloorSeated;

    if (isTribuneSeated) {
      this.localTribuneShellsMat.color.set(cat.colorHex);
    } else if (isFloorSeated) {
      this.localFloorShellsMat.color.set(cat.colorHex);
    }

    // Front glass safety railing / floor barricade on Row 1
    if (seatPos.hasFrontBarrier) {
      this.localRailGroup.visible = true;
      const { nx, nz } = seatPos.outwardNormal;
      const { tx, tz } = seatPos.leftToRightTangent;
      const railX = seatPos.floor.x - nx * 0.45;
      const railZ = seatPos.floor.z - nz * 0.45;
      this.localFrontRailMesh.position.set(railX, seatPos.floor.y + 1.0, railZ);
      this.localFrontRailMesh.rotation.set(0, Math.atan2(-tz, tx), Math.PI / 2);

      if (isTribuneSeated) {
        this.localFrontGlassMesh.visible = true;
        this.localFrontGlassMesh.position.set(railX, seatPos.floor.y + 0.5, railZ);
        this.localFrontGlassMesh.rotation.set(0, Math.atan2(nx, nz), 0);
      } else {
        this.localFrontGlassMesh.visible = false;
      }
    } else {
      this.localRailGroup.visible = false;
    }

    const rowOffsets = [-8, -7, -6, -5, -4, -3, -2, -1, 0, 1, 2];
    const seatOffsets = [-7, -6, -5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 5, 6, 7];

    // Keep seated sections seated unless Penonton Depan is explicitly standing; wave ENGENE Bongs when standing or in live Euphoria
    const crowdStands = isStandingPit || viewer.frontCrowd === 'standing_bong';
    const crowdWavesBongs = (crowdStands || this.euphoriaActive) && viewer.atmosphere !== 'soundcheck';

    this.localCrowdAnim = [];
    const dummy = new THREE.Object3D();
    const tmpColor = new THREE.Color();
    const glowAttr = this.localBongGlowPoints.geometry.getAttribute('position') as THREE.BufferAttribute;

    let stepIdx = 0;
    let chairIdx = 0;
    let seatedIdx = 0;
    let standIdx = 0;
    let bongIdx = 0;

    for (const dr of rowOffsets) {
      const targetRow = clamped.row + dr;
      if (targetRow < sec.rowMin || targetRow > sec.rowMax) continue;

      for (const ds of seatOffsets) {
        const targetSeat = clamped.seat + ds;
        if (targetSeat < 1 || targetSeat > sec.seatsPerRow) continue;
        const isSelf = dr === 0 && ds === 0;

        const nPos = computeSeatPosition({ ...clamped, row: targetRow, seat: targetSeat }, viewer);
        const fx = nPos.floor.x;
        const fy = nPos.floor.y;
        const fz = nPos.floor.z;
        const yawAngle = Math.atan2(-nPos.outwardNormal.nx, -nPos.outwardNormal.nz);

        if (isTribuneSeated && ds === 0 && stepIdx < 20) {
          dummy.position.set(fx, fy - 0.18, fz);
          dummy.rotation.set(0, yawAngle, 0);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          this.localStepsMesh.setMatrixAt(stepIdx++, dummy.matrix);
        }

        if (!isStandingPit && chairIdx < MAX_LOCAL_SLOTS) {
          // Place full 3D chair directly on floor slab (y = 0 in chair geometry)
          dummy.position.set(fx, fy, fz);
          dummy.rotation.set(0, yawAngle, 0);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          if (isFloorSeated) {
            this.localFloorFramesMesh.setMatrixAt(chairIdx, dummy.matrix);
            this.localFloorShellsMesh.setMatrixAt(chairIdx, dummy.matrix);
          } else {
            this.localTribuneFramesMesh.setMatrixAt(chairIdx, dummy.matrix);
            this.localTribuneShellsMesh.setMatrixAt(chairIdx, dummy.matrix);
          }
          chairIdx++;
        }

        if (isSelf) continue;

        // Deterministic unoccupied foreground seats (~32%) reveal full 3D chairs while keeping ds===0 occupied for honest sightline tests
        const isUnoccupiedSeat =
          !isStandingPit &&
          ds !== 0 &&
          ((dr === -1 && (ds === 1 || ds === -2)) ||
            (dr === -2 && (ds === -1 || ds === 2)) ||
            (dr < -2 && ((targetRow * 7 + targetSeat * 13) % 3 === 0)) ||
            dr > 0);
        if (isUnoccupiedSeat) continue;

        // Skip dr === 0 && |ds| <= 1 so side neighbor head never clips camera near-plane
        if ((dr < 0 || Math.abs(ds) >= 2) && Math.abs(ds) <= 4 && seatedIdx + standIdx < MAX_LOCAL_SLOTS) {
          const fwdShift = crowdStands ? 0.0 : 0.06;
          const px = fx - nPos.outwardNormal.nx * fwdShift;
          const pz = fz - nPos.outwardNormal.nz * fwdShift;

          const heightM = randomSpectatorHeightM(targetRow, targetSeat);
          const widthScale = 0.90 + seededRand(targetRow, targetSeat, 3) * 0.16;

          const legColorHex = CROWD_LEG_COLORS[Math.floor(seededRand(targetRow, targetSeat, 4) * CROWD_LEG_COLORS.length)];
          const outfitColorHex =
            CROWD_OUTFIT_COLORS[Math.floor(seededRand(targetRow, targetSeat, 5) * CROWD_OUTFIT_COLORS.length)];
          const skinColorHex =
            CROWD_SKIN_COLORS[Math.floor(seededRand(targetRow, targetSeat, 6) * CROWD_SKIN_COLORS.length)];
          const hairColorHex =
            CROWD_HAIR_COLORS[Math.floor(seededRand(targetRow, targetSeat, 7) * CROWD_HAIR_COLORS.length)];

          dummy.position.set(px, fy, pz);
          dummy.rotation.set(0, yawAngle, 0);
          if (crowdStands) {
            dummy.scale.set(widthScale, heightM, widthScale);
          } else {
            const seatScaleY = heightM / 1.65;
            dummy.scale.set(widthScale, seatScaleY, widthScale);
          }
          dummy.updateMatrix();

          const curPersonIdx = crowdStands ? standIdx : seatedIdx;
          if (crowdStands) {
            this.localStandLegsMesh.setMatrixAt(curPersonIdx, dummy.matrix);
            this.localStandOutfitMesh.setMatrixAt(curPersonIdx, dummy.matrix);
            this.localStandSkinMesh.setMatrixAt(curPersonIdx, dummy.matrix);
            this.localStandHairMesh.setMatrixAt(curPersonIdx, dummy.matrix);
            this.localStandLegsMesh.setColorAt(curPersonIdx, tmpColor.setHex(legColorHex));
            this.localStandOutfitMesh.setColorAt(curPersonIdx, tmpColor.setHex(outfitColorHex));
            this.localStandSkinMesh.setColorAt(curPersonIdx, tmpColor.setHex(skinColorHex));
            this.localStandHairMesh.setColorAt(curPersonIdx, tmpColor.setHex(hairColorHex));
            standIdx++;
          } else {
            this.localSeatedLegsMesh.setMatrixAt(curPersonIdx, dummy.matrix);
            this.localSeatedOutfitMesh.setMatrixAt(curPersonIdx, dummy.matrix);
            this.localSeatedSkinMesh.setMatrixAt(curPersonIdx, dummy.matrix);
            this.localSeatedHairMesh.setMatrixAt(curPersonIdx, dummy.matrix);
            this.localSeatedLegsMesh.setColorAt(curPersonIdx, tmpColor.setHex(legColorHex));
            this.localSeatedOutfitMesh.setColorAt(curPersonIdx, tmpColor.setHex(outfitColorHex));
            this.localSeatedSkinMesh.setColorAt(curPersonIdx, tmpColor.setHex(skinColorHex));
            this.localSeatedHairMesh.setColorAt(curPersonIdx, tmpColor.setHex(hairColorHex));
            seatedIdx++;
          }

          const fwdX = -nPos.outwardNormal.nx;
          const fwdZ = -nPos.outwardNormal.nz;
          const rightX = nPos.leftToRightTangent.tx;
          const rightZ = nPos.leftToRightTangent.tz;
          let curBongIdx = -1;

          if (
            crowdWavesBongs &&
            dr < 0 &&
            !(dr === -1 && Math.abs(ds) <= 1) &&
            Math.abs(ds) <= 3 &&
            bongIdx < MAX_LOCAL_SLOTS
          ) {
            const shoulderY = crowdStands ? fy + heightM * 0.785 : fy + (heightM / 1.65) * 0.915;
            const shoulderOff = (crowdStands ? 0.165 : 0.196) * widthScale;
            const handX = px + rightX * (shoulderOff + 0.04) + fwdX * 0.11;
            const handZ = pz + rightZ * (shoulderOff + 0.04) + fwdZ * 0.11;
            const handY = shoulderY + (crowdStands ? 0.19 : 0.21);

            dummy.position.set(handX, shoulderY + 0.10, handZ);
            dummy.rotation.set(0.28, yawAngle, -0.18);
            dummy.scale.set(1, 1, 1);
            dummy.updateMatrix();
            this.localArmsMesh.setMatrixAt(bongIdx, dummy.matrix);
            this.localArmsMesh.setColorAt(bongIdx, tmpColor.setHex(outfitColorHex));

            dummy.position.set(handX, handY + 0.08, handZ);
            dummy.rotation.set(0.15, yawAngle, 0);
            dummy.scale.set(1, 1, 1);
            dummy.updateMatrix();
            this.localBongHandlesMesh.setMatrixAt(bongIdx, dummy.matrix);

            const globeY = handY + 0.18;
            dummy.position.set(handX, globeY, handZ);
            dummy.rotation.set(0, 0, 0);
            dummy.scale.set(1, 1, 1);
            dummy.updateMatrix();
            this.localBongGlobesMesh.setMatrixAt(bongIdx, dummy.matrix);

            glowAttr.setXYZ(bongIdx, handX, globeY, handZ);
            curBongIdx = bongIdx;
            bongIdx++;
          }

          this.localCrowdAnim.push({
            personIdx: curPersonIdx,
            bongIdx: curBongIdx,
            fx,
            fy,
            fz,
            yaw: yawAngle,
            fwdX,
            fwdZ,
            rightX,
            rightZ,
            heightM,
            widthScale,
            isStandingPose: crowdStands,
            hasBong: curBongIdx >= 0,
            phaseOffset: targetRow * 0.7 + targetSeat * 0.55,
          });
        }
      }
    }

    this.localStepsMesh.count = stepIdx;
    this.localTribuneFramesMesh.count = isTribuneSeated ? chairIdx : 0;
    this.localTribuneShellsMesh.count = isTribuneSeated ? chairIdx : 0;
    this.localTribuneFramesMesh.visible = isTribuneSeated && chairIdx > 0;
    this.localTribuneShellsMesh.visible = isTribuneSeated && chairIdx > 0;

    this.localFloorFramesMesh.count = isFloorSeated ? chairIdx : 0;
    this.localFloorShellsMesh.count = isFloorSeated ? chairIdx : 0;
    this.localFloorFramesMesh.visible = isFloorSeated && chairIdx > 0;
    this.localFloorShellsMesh.visible = isFloorSeated && chairIdx > 0;

    this.localSeatedLegsMesh.count = seatedIdx;
    this.localSeatedOutfitMesh.count = seatedIdx;
    this.localSeatedSkinMesh.count = seatedIdx;
    this.localSeatedHairMesh.count = seatedIdx;
    const showSeated = seatedIdx > 0;
    this.localSeatedLegsMesh.visible = showSeated;
    this.localSeatedOutfitMesh.visible = showSeated;
    this.localSeatedSkinMesh.visible = showSeated;
    this.localSeatedHairMesh.visible = showSeated;

    this.localStandLegsMesh.count = standIdx;
    this.localStandOutfitMesh.count = standIdx;
    this.localStandSkinMesh.count = standIdx;
    this.localStandHairMesh.count = standIdx;
    const showStand = standIdx > 0;
    this.localStandLegsMesh.visible = showStand;
    this.localStandOutfitMesh.visible = showStand;
    this.localStandSkinMesh.visible = showStand;
    this.localStandHairMesh.visible = showStand;

    this.localArmsMesh.count = bongIdx;
    this.localArmsMesh.visible = bongIdx > 0;
    this.localBongHandlesMesh.count = bongIdx;
    this.localBongGlobesMesh.count = bongIdx;
    this.localBongGlowPoints.geometry.setDrawRange(0, bongIdx);
    this.localBongGlowPoints.visible = bongIdx > 0;

    this.localStepsMesh.instanceMatrix.needsUpdate = true;
    this.localTribuneFramesMesh.instanceMatrix.needsUpdate = true;
    this.localTribuneShellsMesh.instanceMatrix.needsUpdate = true;
    this.localFloorFramesMesh.instanceMatrix.needsUpdate = true;
    this.localFloorShellsMesh.instanceMatrix.needsUpdate = true;

    [
      this.localSeatedLegsMesh,
      this.localSeatedOutfitMesh,
      this.localSeatedSkinMesh,
      this.localSeatedHairMesh,
      this.localStandLegsMesh,
      this.localStandOutfitMesh,
      this.localStandSkinMesh,
      this.localStandHairMesh,
      this.localArmsMesh,
    ].forEach((m) => {
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    });
    this.localBongHandlesMesh.instanceMatrix.needsUpdate = true;
    this.localBongGlobesMesh.instanceMatrix.needsUpdate = true;
    glowAttr.needsUpdate = true;

    // Proximity-filter global ENGENE Bongs (5.5 m), globalSeats (7.5 m), and globalCrowd (9.0 m)
    const bongPosAttr = this.bongPoints.geometry.getAttribute('position') as THREE.BufferAttribute;
    const ex = seatPos.eye.x;
    const ey = seatPos.eye.y;
    const ez = seatPos.eye.z;
    for (let i = 0; i < this.bongCount; i++) {
      const bx = this.bongBasePos[i * 3];
      const by = this.bongBasePos[i * 3 + 1];
      const bz = this.bongBasePos[i * 3 + 2];
      const d = Math.hypot(bx - ex, by - ey, bz - ez);
      if (d < 5.5) {
        bongPosAttr.setXYZ(i, bx, -999, bz);
      } else {
        bongPosAttr.setXYZ(i, bx, by, bz);
      }
    }
    bongPosAttr.needsUpdate = true;

    const zeroMat = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let i = 0; i < this.totalSeatCount; i++) {
      const sx = this.seatBasePos[i * 3];
      const sy = this.seatBasePos[i * 3 + 1];
      const sz = this.seatBasePos[i * 3 + 2];
      const d = Math.hypot(sx - ex, sy - ey, sz - ez);
      this.globalSeatsMesh.setMatrixAt(i, d < 7.5 ? zeroMat : this.seatBaseMatrices[i]);
    }
    this.globalSeatsMesh.instanceMatrix.needsUpdate = true;

    for (let i = 0; i < this.totalCrowdCount; i++) {
      const cx = this.crowdBasePos[i * 3];
      const cy = this.crowdBasePos[i * 3 + 1];
      const cz = this.crowdBasePos[i * 3 + 2];
      const d = Math.hypot(cx - ex, cy - ey, cz - ez);
      this.globalCrowdMesh.setMatrixAt(i, d < 9.0 ? zeroMat : this.crowdBaseMatrices[i]);
    }
    this.globalCrowdMesh.instanceMatrix.needsUpdate = true;
  }

  public updateState(selection: SeatSelection, viewer: ViewerParams): SeatPositionResult {
    const clamped = clampSelection(selection);
    const seatPos = computeSeatPosition(clamped, viewer);
    this.lastSelection = clamped;
    this.currentSeatPos = seatPos;
    this.currentViewer = viewer;

    this.applyAtmosphere(viewer.atmosphere);
    this.rebuildPerformers(viewer);
    this.rebuildLocalNeighborhood(clamped, seatPos, viewer);

    this.localSeatLight.position.set(
      seatPos.eye.x + seatPos.outwardNormal.nx * 0.8,
      seatPos.eye.y + 1.3,
      seatPos.eye.z + seatPos.outwardNormal.nz * 0.8
    );

    this.camera.fov = this.mode === 'pov' ? focalLengthToVFovDeg(viewer.focalLengthMm) : 48;
    this.camera.updateProjectionMatrix();

    // Update 3D overview pin & sightline ray toward Main Stage
    this.seatPinGroup.position.set(seatPos.eye.x, seatPos.eye.y + 0.6, seatPos.eye.z);
    if (this.sightlineRay) {
      this.scene.remove(this.sightlineRay);
      this.sightlineRay.geometry.dispose();
    }
    this.sightlineRay = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(seatPos.eye.x, seatPos.eye.y, seatPos.eye.z),
        new THREE.Vector3(0, JIS_DIMENSIONS.mainStageDeckHeightM + 1.4, JIS_DIMENSIONS.mainStageCenterZ),
      ]),
      new THREE.LineBasicMaterial({ color: 0xfacc15 })
    );
    this.sightlineRay.visible = this.mode === 'overview';
    this.scene.add(this.sightlineRay);

    const aimZ = seatPos.eye.z < -14 ? JIS_DIMENSIONS.mainStageCenterZ : -28.0;
    const dx = -seatPos.eye.x;
    const dz = aimZ - seatPos.eye.z;
    const dy = 4.2 - seatPos.eye.y;
    const horiz = Math.hypot(dx, dz) || 1;
    this.baseYaw = Math.atan2(-dx, -dz);
    this.basePitch = Math.atan2(dy, horiz);

    if (this.mode === 'pov') {
      this.applyPovCamera();
    }

    return seatPos;
  }

  public setMode(mode: CameraViewMode): void {
    this.mode = mode;
    const fixedMat = this.roofFixedMesh.material as THREE.MeshStandardMaterial;
    const retractMat = this.roofRetractableMesh.material as THREE.MeshStandardMaterial;
    const trussMat = this.roofTrussMesh.material as THREE.MeshStandardMaterial;

    if (mode === 'pov') {
      this.orbitControls.enabled = false;
      this.seatPinGroup.visible = false;
      this.overviewFloorGroup.visible = false;
      if (this.sightlineRay) this.sightlineRay.visible = false;
      fixedMat.opacity = 1.0;
      fixedMat.depthWrite = true;
      retractMat.opacity = 0.78;
      retractMat.depthWrite = true;
      trussMat.opacity = 1.0;
      trussMat.depthWrite = true;
      if (this.currentViewer) {
        this.camera.fov = focalLengthToVFovDeg(this.currentViewer.focalLengthMm);
        this.camera.updateProjectionMatrix();
      }
      this.applyPovCamera();
    } else {
      this.orbitControls.enabled = true;
      this.seatPinGroup.visible = true;
      this.overviewFloorGroup.visible = true;
      if (this.sightlineRay) this.sightlineRay.visible = true;
      fixedMat.opacity = 0.1;
      fixedMat.depthWrite = false;
      retractMat.opacity = 0.08;
      retractMat.depthWrite = false;
      trussMat.opacity = 0.14;
      trussMat.depthWrite = false;
      this.camera.fov = 48;
      this.camera.updateProjectionMatrix();

      if (this.currentSeatPos) {
        const ex = this.currentSeatPos.eye.x;
        const ez = this.currentSeatPos.eye.z;
        const len = Math.hypot(ex, ez) || 1;
        this.camera.position.set((ex / len) * 145, 118, (ez / len) * 145);
      } else {
        this.camera.position.set(100, 118, 120);
      }
      this.orbitControls.target.set(0, 6, -6);
      this.orbitControls.update();
    }
  }

  public resetPovLook(): void {
    this.yawOffset = 0;
    this.pitchOffset = 0;
    if (this.mode === 'pov') {
      this.applyPovCamera();
    }
  }

  public captureSnapshotPng(ticketLabel: string): void {
    this.renderer.render(this.scene, this.camera);
    const glCanvas = this.renderer.domElement;

    const out = document.createElement('canvas');
    out.width = glCanvas.width;
    out.height = glCanvas.height;
    const ctx = out.getContext('2d')!;
    ctx.drawImage(glCanvas, 0, 0);

    const barH = Math.max(54, Math.round(out.height * 0.08));
    ctx.fillStyle = 'rgba(4, 24, 36, 0.9)';
    ctx.fillRect(0, out.height - barH, out.width, barH);
    ctx.fillStyle = '#f8fafc';
    ctx.font = `bold ${Math.round(barH * 0.34)}px sans-serif`;
    ctx.fillText("ENHYPEN WORLD TOUR 'BLOOD SAGA' IN JAKARTA • JIS (23 JAN 2027)", 20, out.height - barH * 0.56);
    ctx.fillStyle = '#fde047';
    ctx.font = `bold ${Math.round(barH * 0.28)}px sans-serif`;
    ctx.fillText(ticketLabel, 20, out.height - barH * 0.18);

    const a = document.createElement('a');
    a.href = out.toDataURL('image/png');
    a.download = 'pov-konser-enhypen-jis.png';
    a.click();
  }

  private applyPovCamera(swayPitch = 0, swayYaw = 0): void {
    if (!this.currentSeatPos) return;
    const { eye } = this.currentSeatPos;
    this.camera.position.set(eye.x, eye.y, eye.z);
    const yaw = this.baseYaw + this.yawOffset + swayYaw;
    const pitch = Math.max(-0.95, Math.min(1.15, this.basePitch + this.pitchOffset + swayPitch));
    this.camera.quaternion.setFromEuler(new THREE.Euler(pitch, yaw, 0, 'YXZ'));

    if (this.onPovAnglesChange) {
      this.onPovAnglesChange((this.yawOffset * 180) / Math.PI, (pitch * 180) / Math.PI);
    }
  }

  private bindInputEvents(): void {
    const dom = this.renderer.domElement;

    dom.addEventListener('pointerdown', (e) => {
      if (this.mode !== 'pov') return;
      this.isDragging = true;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
      dom.setPointerCapture(e.pointerId);
    });

    dom.addEventListener('pointermove', (e) => {
      if (this.mode !== 'pov' || !this.isDragging) return;
      const dx = e.clientX - this.lastPointerX;
      const dy = e.clientY - this.lastPointerY;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;

      const sensitivity = (this.camera.fov / 45) * 0.0042;
      this.yawOffset = Math.max(-2.6, Math.min(2.6, this.yawOffset + dx * sensitivity));
      this.pitchOffset = Math.max(-1.05, Math.min(1.15, this.pitchOffset + dy * sensitivity));
      this.applyPovCamera();
    });

    const stopDrag = () => {
      this.isDragging = false;
    };
    dom.addEventListener('pointerup', stopDrag);
    dom.addEventListener('pointercancel', stopDrag);

    dom.addEventListener(
      'wheel',
      (e) => {
        if (this.mode !== 'pov' || !this.currentViewer || !this.onFocalLengthChange) return;
        e.preventDefault();
        const delta = e.deltaY < 0 ? 6 : -6;
        const nextF = Math.max(14, Math.min(240, Math.round(this.currentViewer.focalLengthMm + delta)));
        if (nextF !== this.currentViewer.focalLengthMm) {
          this.onFocalLengthChange(nextF);
        }
      },
      { passive: false }
    );
  }

  private drawLedFrame(t: number): void {
    const ctx = this.ledCtx;
    const w = this.ledCanvas.width;
    const h = this.ledCanvas.height;

    const grad = ctx.createLinearGradient(0, 0, w, h);
    if (this.euphoriaActive && this.euphoriaPhase === 'ocean') {
      grad.addColorStop(0, '#021526');
      grad.addColorStop(0.5, '#0c2d48');
      grad.addColorStop(1, '#1e1b4b');
    } else if (this.euphoriaActive && this.euphoriaPhase === 'encore') {
      grad.addColorStop(0, '#1e0614');
      grad.addColorStop(0.5, '#7f1d1d');
      grad.addColorStop(1, '#581c87');
    } else {
      grad.addColorStop(0, '#041420');
      grad.addColorStop(0.5, '#3b070c');
      grad.addColorStop(1, '#7f1d1d');
    }
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Glowing BLOOD SAGA eclipse moon (+ beat shockwave ring during Euphoria)
    const beatPulse = this.euphoriaActive ? Math.pow(0.5 + 0.5 * Math.sin(t * 13.4), 2) : 0;
    const moonR = 140 + beatPulse * 35;
    const moonGrad = ctx.createRadialGradient(w * 0.5, h * 0.44, 18, w * 0.5, h * 0.44, moonR);
    moonGrad.addColorStop(0, this.euphoriaActive && this.euphoriaPhase === 'ocean' ? 'rgba(56, 189, 248, 0.85)' : 'rgba(239, 35, 35, 0.92)');
    moonGrad.addColorStop(0.6, 'rgba(153, 27, 27, 0.35)');
    moonGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = moonGrad;
    ctx.beginPath();
    ctx.arc(w * 0.5, h * 0.44, moonR, 0, Math.PI * 2);
    ctx.fill();

    if (this.euphoriaActive) {
      const ringR = 80 + ((t * 140) % 180);
      ctx.strokeStyle = `rgba(253, 224, 71, ${(1 - (ringR - 80) / 180) * 0.55})`;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(w * 0.5, h * 0.44, ringR, 0, Math.PI * 2);
      ctx.stroke();

      // Sparkling stadium camera flashes
      for (let f = 0; f < 10; f++) {
        const fx = ((Math.sin(f * 73.1 + Math.floor(t * 6)) * 0.5 + 0.5) * 0.9 + 0.05) * w;
        const fy = ((Math.cos(f * 41.7 + Math.floor(t * 5)) * 0.5 + 0.5) * 0.65 + 0.18) * h;
        ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
        ctx.beginPath();
        ctx.arc(fx, fy, 4 + (f % 3) * 2, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Gothic arch framing
    ctx.strokeStyle = 'rgba(248, 250, 252, 0.25)';
    ctx.lineWidth = 4;
    ctx.strokeRect(24, 24, w - 48, h - 48);

    // Animated stage audio equalizer bars
    const eqBoost = this.euphoriaActive ? 1.45 : 1.0;
    ctx.fillStyle = this.euphoriaActive && this.euphoriaPhase === 'ocean' ? 'rgba(125, 211, 252, 0.38)' : 'rgba(248, 113, 113, 0.35)';
    for (let i = 0; i < 32; i++) {
      const bh = 30 + Math.abs(Math.sin(t * (this.euphoriaActive ? 5.2 : 2.4) + i * 0.45)) * 125 * eqBoost;
      ctx.fillRect(i * (w / 32) + 3, h - bh, w / 32 - 6, bh);
    }

    // Center live-cam silhouette
    ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
    ctx.beginPath();
    ctx.arc(w * 0.5, h * 0.44, 52, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillRect(w * 0.5 - 38, h * 0.56, 76, 150);

    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 54px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText("ENHYPEN 'BLOOD SAGA'", w * 0.5, 96);

    ctx.fillStyle = '#fecaca';
    ctx.font = 'bold 34px sans-serif';
    ctx.fillText('JAKARTA INTERNATIONAL STADIUM • 23 JAN 2027', w * 0.5, 148);

    let subBanner = 'LIVE 7PM • 6 MEMBERS STAGE CAM';
    if (this.euphoriaActive) {
      if (this.euphoriaPhase === 'opening') subBanner = 'OPENING • BLOOD MOON AWAKENS';
      else if (this.euphoriaPhase === 'chorus') subBanner = 'JAKARTA, MAKE SOME NOISE!!';
      else if (this.euphoriaPhase === 'ocean') subBanner = 'ENGENE OCEAN • LIGHT UP JIS!';
      else subBanner = 'ENCORE • THANK YOU JAKARTA!!';
    }
    ctx.fillStyle = '#fde047';
    ctx.font = 'bold 28px sans-serif';
    ctx.fillText(subBanner, w * 0.5, h - 42);

    this.ledTexture.needsUpdate = true;
  }

  private spawnFirework(): void {
    const count = 36;
    const pos = new Float32Array(count * 3);
    const vel = new Float32Array(count * 3);
    const origin = new THREE.Vector3(
      (Math.random() - 0.5) * 38,
      20 + Math.random() * 14,
      -42 + (Math.random() - 0.5) * 18
    );
    for (let i = 0; i < count; i++) {
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      const speed = 8 + Math.random() * 11;
      vel[i * 3] = Math.sin(phi) * Math.cos(theta) * speed;
      vel[i * 3 + 1] = Math.cos(phi) * speed;
      vel[i * 3 + 2] = Math.sin(phi) * Math.sin(theta) * speed;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const palette = [0xef4444, 0xfde047, 0xf8fafc, 0xfb7185];
    const mat = new THREE.PointsMaterial({
      color: palette[Math.floor(Math.random() * palette.length)],
      size: 1.6,
      map: this.radialGlowTex,
      transparent: true,
      opacity: 1.0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const pts = new THREE.Points(geo, mat);
    pts.position.copy(origin);
    this.fireworksGroup.add(pts);
    this.fireworkBursts.push({ points: pts, velocities: vel, age: 0, maxAge: 1.4 });
  }

  private updateFireworks(dt: number, active: boolean): void {
    if (active && this.clock.elapsedTime - this.lastFireworkSpawn > 0.55) {
      this.spawnFirework();
      this.lastFireworkSpawn = this.clock.elapsedTime;
    }

    for (let i = this.fireworkBursts.length - 1; i >= 0; i--) {
      const fw = this.fireworkBursts[i];
      fw.age += dt;
      if (fw.age >= fw.maxAge) {
        this.fireworksGroup.remove(fw.points);
        fw.points.geometry.dispose();
        (fw.points.material as THREE.PointsMaterial).dispose();
        this.fireworkBursts.splice(i, 1);
        continue;
      }
      const attr = fw.points.geometry.getAttribute('position') as THREE.BufferAttribute;
      for (let k = 0; k < attr.count; k++) {
        attr.setXYZ(
          k,
          fw.velocities[k * 3] * fw.age,
          fw.velocities[k * 3 + 1] * fw.age - 4.9 * fw.age * fw.age,
          fw.velocities[k * 3 + 2] * fw.age
        );
      }
      attr.needsUpdate = true;
      (fw.points.material as THREE.PointsMaterial).opacity = Math.max(0, 1 - fw.age / fw.maxAge);
    }
  }

  private handleVisibilityChange = (): void => {
    this.isPageHidden = document.hidden;
    if (!this.isPageHidden) {
      this.clock.getDelta();
    }
  };

  private handleResize = (): void => {
    const w = Math.max(320, this.container.clientWidth);
    const h = Math.max(240, this.container.clientHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  };

  private animate = (): void => {
    this.animFrameId = requestAnimationFrame(this.animate);
    if (this.isPageHidden) return;

    const dt = Math.min(0.05, this.clock.getDelta());
    const t = this.clock.elapsedTime;

    // Auto-cycle Euphoria concert moments every 12 seconds
    if (this.euphoriaActive && this.euphoriaAutoCycle && t - this.euphoriaPhaseStartTime > 12.0) {
      const nextIdx = (EUPHORIA_PHASES.indexOf(this.euphoriaPhase) + 1) % EUPHORIA_PHASES.length;
      this.euphoriaPhase = EUPHORIA_PHASES[nextIdx];
      this.euphoriaPhaseStartTime = t;
      this.onEuphoriaPhaseChange?.(this.euphoriaPhase);
    }

    const ledInterval = this.quality === 'lite' ? 0.14 : 0.085;
    if (t - this.lastLedUpdate > ledInterval) {
      this.drawLedFrame(t);
      this.lastLedUpdate = t;
    }

    // Subtle Tier-2 LED ribbon ticker scroll (faster during Euphoria)
    this.ribbonLedTex.offset.x = (t * (this.euphoriaActive ? 0.065 : 0.028)) % 1;

    const beatRad = t * (128 / 60) * Math.PI;
    const beatHit = Math.pow(Math.max(0, Math.sin(beatRad)), 4);

    if (this.euphoriaActive) {
      this.updateEuphoriaAnimations(t, dt, beatRad, beatHit);
    } else {
      this.performersGroup.position.y = Math.sin(t * 2.2) * 0.05;
      this.spotBeamGroup.rotation.y = Math.sin(t * 0.35) * 0.12;
    }

    // Choreographed ENGENE Bong Ocean (~20 FPS)
    if (this.bongPoints.visible && t - this.lastBongWaveUpdate > 0.05) {
      this.lastBongWaveUpdate = t;
      const colAttr = this.bongPoints.geometry.getAttribute('color') as THREE.BufferAttribute;
      const arr = colAttr.array as Float32Array;
      const bongMat = this.localBongGlowPoints.material as THREE.PointsMaterial;

      if (!this.euphoriaActive) {
        bongMat.color.setHex(0xef4444);
        for (let i = 0; i < this.bongCount; i++) {
          const w = 0.5 + 0.5 * Math.sin(t * 2.4 - this.bongPhases[i]);
          arr[i * 3] = 0.95;
          arr[i * 3 + 1] = 0.25 + w * 0.7;
          arr[i * 3 + 2] = 0.28 + w * 0.68;
        }
      } else if (this.euphoriaPhase === 'opening') {
        bongMat.color.setHex(0xef2323);
        for (let i = 0; i < this.bongCount; i++) {
          // Rising crimson blood-moon flame wave Tier 1 -> Tier 2 -> Tier 3
          const wave = 0.5 + 0.5 * Math.sin(t * 3.8 - this.bongHeights[i] * 0.18);
          arr[i * 3] = 0.72 + wave * 0.28;
          arr[i * 3 + 1] = 0.06 + wave * 0.26;
          arr[i * 3 + 2] = 0.08 + wave * 0.22;
        }
      } else if (this.euphoriaPhase === 'chorus') {
        bongMat.color.setHex(beatHit > 0.55 ? 0xffffff : 0xef2323);
        for (let i = 0; i < this.bongCount; i++) {
          // Radial 128 BPM shockwave expanding from Main Stage outward + beat strobe
          const shock = Math.pow(0.5 + 0.5 * Math.sin(t * 7.0 - this.bongDists[i] * 0.14), 3);
          const flash = Math.max(shock, beatHit * 0.75);
          arr[i * 3] = 0.96;
          arr[i * 3 + 1] = 0.12 + flash * 0.85;
          arr[i * 3 + 2] = 0.14 + flash * 0.84;
        }
      } else if (this.euphoriaPhase === 'ocean') {
        const oceanMix = 0.5 + 0.5 * Math.sin(t * 1.4);
        bongMat.color.setRGB(0.25 + oceanMix * 0.7, 0.65 + (1 - oceanMix) * 0.3, 0.95 - oceanMix * 0.55);
        for (let i = 0; i < this.bongCount; i++) {
          // Iconic 360° swirling JIS Mexican Wave: crimson <-> icy blue <-> warm gold
          const swirl = Math.sin(this.bongAngles[i] * 2.0 - t * 2.2 + this.bongHeights[i] * 0.06);
          if (swirl > 0.3) {
            arr[i * 3] = 0.35;
            arr[i * 3 + 1] = 0.82;
            arr[i * 3 + 2] = 1.0;
          } else if (swirl < -0.3) {
            arr[i * 3] = 0.98;
            arr[i * 3 + 1] = 0.22;
            arr[i * 3 + 2] = 0.3;
          } else {
            arr[i * 3] = 1.0;
            arr[i * 3 + 1] = 0.88;
            arr[i * 3 + 2] = 0.45;
          }
        }
      } else {
        // encore sparkle finale
        bongMat.color.setHex(beatHit > 0.45 ? 0xfde047 : 0xfb7185);
        for (let i = 0; i < this.bongCount; i++) {
          const tw = 0.5 + 0.5 * Math.sin(t * 9.0 + i * 1.7);
          arr[i * 3] = 0.85 + tw * 0.15;
          arr[i * 3 + 1] = 0.32 + tw * 0.65;
          arr[i * 3 + 2] = 0.38 + (1 - tw) * 0.58;
        }
      }
      colAttr.needsUpdate = true;
    }

    const encoreActive = this.currentViewer?.atmosphere === 'encore' || (this.euphoriaActive && this.euphoriaPhase === 'encore');
    this.updateFireworks(dt, encoreActive);

    if (this.mode === 'overview') {
      this.orbitControls.update();
    }

    this.renderer.render(this.scene, this.camera);
  };

  private updateEuphoriaAnimations(t: number, dt: number, beatRad: number, beatHit: number): void {
    const dummy = this.animDummy;
    const phase = this.euphoriaPhase;
    const isLite = this.quality === 'lite';

    // 1. Dynamic Stage Lighting Pulses
    if (phase === 'ocean') {
      this.stageKeyLight.intensity = 1750;
      this.stageCrimsonLight.color.setHex(0x38bdf8);
      this.stageCrimsonLight.intensity = 1050 + Math.sin(t * 2.0) * 250;
    } else if (phase === 'chorus') {
      this.stageKeyLight.intensity = 2100 + beatHit * 1100;
      this.stageCrimsonLight.color.setHex(0xef2323);
      this.stageCrimsonLight.intensity = 1350 + beatHit * 950;
    } else if (phase === 'encore') {
      this.stageKeyLight.intensity = 2400 + beatHit * 900;
      this.stageCrimsonLight.color.setHex(beatHit > 0.5 ? 0xfde047 : 0xef2323);
      this.stageCrimsonLight.intensity = 1400 + beatHit * 700;
    } else {
      this.stageKeyLight.intensity = 2200 + Math.sin(t * 3.0) * 350;
      this.stageCrimsonLight.color.setHex(0xef2323);
      this.stageCrimsonLight.intensity = 1500 + Math.sin(t * 4.0) * 400;
    }

    this.spotBeamGroup.rotation.y = Math.sin(t * 1.45) * 0.28;

    // 2. Sweeping Overhead Lasers
    this.laserGroup.visible = !isLite || phase === 'opening' || phase === 'chorus';
    this.laserMat.color.setHex(phase === 'ocean' ? 0x38bdf8 : phase === 'encore' ? 0xfbbf24 : 0xef2323);
    this.laserMat.opacity = phase === 'ocean' ? 0.26 : 0.45 + beatHit * 0.25;
    for (const l of this.laserMeshes) {
      l.mesh.rotation.z = l.baseRotZ + Math.sin(t * 1.9 + l.phase) * 0.36;
      l.mesh.rotation.x = 1.15 + Math.cos(t * 1.3 + l.phase) * 0.14;
    }

    // 3. 12 Stage Pyro Flame Jets (Chorus & Encore)
    const pyroActive = phase === 'chorus' || phase === 'encore';
    this.pyroMesh.visible = pyroActive;
    if (pyroActive) {
      const burst = phase === 'chorus' ? 0.72 + 0.28 * Math.sin(t * 2.1) : 0.6 + 0.4 * Math.sin(t * 1.7 + 0.9);
      const flicker = 0.88 + 0.12 * Math.sin(t * 28.0);
      const flameH = Math.max(2.2, (7.4 * burst + beatHit * 3.4) * flicker);
      for (let i = 0; i < this.pyroNozzles.length; i++) {
        const [nx, ny, nz] = this.pyroNozzles[i];
        const perNozzle = flameH * (0.85 + 0.25 * Math.sin(t * 14.0 + i * 1.3));
        dummy.position.set(nx, ny, nz);
        dummy.rotation.set(0, t * 2.5 + i, 0);
        dummy.scale.set(1.0 + beatHit * 0.3, Math.max(0.05, perNozzle), 1.0 + beatHit * 0.3);
        dummy.updateMatrix();
        this.pyroMesh.setMatrixAt(i, dummy.matrix);
      }
      this.pyroMesh.instanceMatrix.needsUpdate = true;
      this.pyroGlowLight.intensity = flameH > 2 ? 1200 + flameH * 140 : 0;
    } else {
      this.pyroGlowLight.intensity = 0;
    }

    // 4. 480 Metallic Confetti Pieces (Encore)
    const confettiActive = phase === 'encore';
    this.confettiMesh.visible = confettiActive;
    if (confettiActive) {
      const activeCount = isLite ? Math.floor(CONFETTI_COUNT * 0.45) : CONFETTI_COUNT;
      this.confettiMesh.count = activeCount;
      const ex = this.currentSeatPos?.eye.x ?? 0;
      const ey = this.currentSeatPos?.eye.y ?? 0;
      const ez = this.currentSeatPos?.eye.z ?? 0;

      for (let i = 0; i < activeCount; i++) {
        const cp = this.confettiPieces[i];
        cp.y -= cp.fallSpeed * dt;
        if (cp.y < 0.2) {
          cp.y = 54 + Math.random() * 8;
        }
        const cx = cp.x + Math.sin(t * 1.8 + cp.driftPhase) * 1.4;
        const cz = cp.z + Math.cos(t * 1.5 + cp.driftPhase) * 1.2;
        if (Math.hypot(cx - ex, cp.y - ey, cz - ez) < 2.5) {
          dummy.scale.set(0, 0, 0);
        } else {
          dummy.scale.set(1, 1, 1);
        }
        dummy.position.set(cx, cp.y, cz);
        dummy.rotation.set(t * cp.spinSpeed + cp.driftPhase, t * 1.7 + i, cp.driftPhase);
        dummy.updateMatrix();
        this.confettiMesh.setMatrixAt(i, dummy.matrix);
      }
      this.confettiMesh.instanceMatrix.needsUpdate = true;
    }

    // 5. Global & Local Crowd Bounce + Waving ENGENE Bongs
    const globalBounceAmp = phase === 'chorus' || phase === 'encore' ? 0.14 : 0.04;
    this.globalCrowdMesh.position.y = Math.abs(Math.sin(beatRad)) * globalBounceAmp;

    if (this.localCrowdAnim.length > 0) {
      const glowAttr = this.localBongGlowPoints.geometry.getAttribute('position') as THREE.BufferAttribute;
      const localBounceAmp = phase === 'chorus' || phase === 'encore' ? 0.11 : 0.035;
      for (const fan of this.localCrowdAnim) {
        const bounce = Math.abs(Math.sin(beatRad + fan.phaseOffset * 0.35)) * localBounceAmp;
        const sway = Math.sin(beatRad * 0.5 + fan.phaseOffset) * 0.032;
        const fwdShift = fan.isStandingPose ? 0.0 : 0.06;
        const px = fan.fx + fan.fwdX * fwdShift + fan.rightX * sway;
        const pz = fan.fz + fan.fwdZ * fwdShift + fan.rightZ * sway;

        if (fan.isStandingPose) {
          dummy.position.set(px, fan.fy + bounce, pz);
          dummy.rotation.set(0, fan.yaw, 0);
          dummy.scale.set(fan.widthScale, fan.heightM, fan.widthScale);
          dummy.updateMatrix();
          this.localStandLegsMesh.setMatrixAt(fan.personIdx, dummy.matrix);
          this.localStandOutfitMesh.setMatrixAt(fan.personIdx, dummy.matrix);
          this.localStandSkinMesh.setMatrixAt(fan.personIdx, dummy.matrix);
          this.localStandHairMesh.setMatrixAt(fan.personIdx, dummy.matrix);
        } else {
          // Seated fans keep thighs & shoes anchored while upper body grooves gently
          const seatScaleY = fan.heightM / 1.65;
          dummy.position.set(px, fan.fy + bounce * 0.45, pz);
          dummy.rotation.set(0, fan.yaw, 0);
          dummy.scale.set(fan.widthScale, seatScaleY, fan.widthScale);
          dummy.updateMatrix();
          this.localSeatedOutfitMesh.setMatrixAt(fan.personIdx, dummy.matrix);
          this.localSeatedSkinMesh.setMatrixAt(fan.personIdx, dummy.matrix);
          this.localSeatedHairMesh.setMatrixAt(fan.personIdx, dummy.matrix);
        }

        if (fan.hasBong) {
          const waveSwing = Math.sin(beatRad * 0.5 + fan.phaseOffset) * 0.14;
          const shoulderY = fan.isStandingPose
            ? fan.fy + bounce + fan.heightM * 0.785
            : fan.fy + bounce * 0.45 + (fan.heightM / 1.65) * 0.915;
          const shoulderOff = (fan.isStandingPose ? 0.165 : 0.196) * fan.widthScale;
          const handX = px + fan.rightX * (shoulderOff + 0.04 + waveSwing) + fan.fwdX * 0.11;
          const handZ = pz + fan.rightZ * (shoulderOff + 0.04 + waveSwing) + fan.fwdZ * 0.11;
          const handY = shoulderY + (fan.isStandingPose ? 0.19 : 0.21) + Math.abs(waveSwing) * 0.08;

          dummy.position.set(handX, shoulderY + 0.10, handZ);
          dummy.rotation.set(0.28, fan.yaw, -0.18 - waveSwing * 1.1);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          this.localArmsMesh.setMatrixAt(fan.bongIdx, dummy.matrix);

          dummy.position.set(handX, handY + 0.08, handZ);
          dummy.rotation.set(0.15, fan.yaw, -waveSwing * 1.1);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          this.localBongHandlesMesh.setMatrixAt(fan.bongIdx, dummy.matrix);

          const globeY = handY + 0.18;
          dummy.position.set(handX, globeY, handZ);
          dummy.rotation.set(0, 0, 0);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          this.localBongGlobesMesh.setMatrixAt(fan.bongIdx, dummy.matrix);

          glowAttr.setXYZ(fan.bongIdx, handX, globeY, handZ);
        }
      }
      if (this.localStandLegsMesh.visible) {
        this.localStandLegsMesh.instanceMatrix.needsUpdate = true;
        this.localStandOutfitMesh.instanceMatrix.needsUpdate = true;
        this.localStandSkinMesh.instanceMatrix.needsUpdate = true;
        this.localStandHairMesh.instanceMatrix.needsUpdate = true;
      }
      if (this.localSeatedOutfitMesh.visible) {
        this.localSeatedOutfitMesh.instanceMatrix.needsUpdate = true;
        this.localSeatedSkinMesh.instanceMatrix.needsUpdate = true;
        this.localSeatedHairMesh.instanceMatrix.needsUpdate = true;
      }
      if (this.localBongHandlesMesh.count > 0) {
        this.localArmsMesh.instanceMatrix.needsUpdate = true;
        this.localBongHandlesMesh.instanceMatrix.needsUpdate = true;
        this.localBongGlobesMesh.instanceMatrix.needsUpdate = true;
        glowAttr.needsUpdate = true;
      }
    }

    // 6. Live Choreography for the 6 ENHYPEN Members
    const targetFormation =
      phase === 'opening' ? 'main' : phase === 'chorus' ? 'extended' : 'spread';
    const targetPos = computePerformerPositions(targetFormation);
    const lerpAlpha = Math.min(1, dt * 2.2);
    for (let i = 0; i < this.performerMeshes.length && i < targetPos.length; i++) {
      const m = this.performerMeshes[i];
      const tgt = targetPos[i].position;
      const footY = tgt.y - 0.89;
      const memberBounce = Math.abs(Math.sin(beatRad + i * 0.7)) * (phase === 'chorus' || phase === 'encore' ? 0.18 : 0.05);
      m.position.x += (tgt.x - m.position.x) * lerpAlpha;
      m.position.z += (tgt.z - m.position.z) * lerpAlpha;
      m.position.y += (footY + memberBounce - m.position.y) * Math.min(1, dt * 8.0);
    }

    // 7. Subtle Handheld Immersion Bass Micro-Pulse (High Quality POV only)
    if (this.mode === 'pov' && !isLite && !this.isDragging) {
      const swayP = Math.sin(beatRad) * 0.002;
      const swayY = Math.cos(beatRad * 0.5) * 0.0018;
      this.applyPovCamera(swayP, swayY);
    }
  }

  public dispose(): void {
    cancelAnimationFrame(this.animFrameId);
    window.removeEventListener('resize', this.handleResize);
    document.removeEventListener('visibilitychange', this.handleVisibilityChange);
    this.orbitControls.dispose();
    this.softBeamTex.dispose();
    this.radialGlowTex.dispose();
    this.flameTex.dispose();
    this.trussTex.dispose();
    this.etfeTex.dispose();
    this.waveFacadeTex.dispose();
    this.stageDeckTex.dispose();
    this.ribbonLedTex.dispose();
    this.ledTexture.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentElement === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
