import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { VignetteShader } from 'three/addons/shaders/VignetteShader.js';
import {
  ChapterMissionLayout,
  createChapterLayout,
  createInitialKinematics,
  dist3,
  FlightInput,
  GliderKinematics,
  respawnAtCheckpoint,
  stepFlightPhysics,
} from '../game/flightPhysics';
import {
  createInitialPart1FinaleState,
  FINALE_CLAY_INSPECT_POS,
  FINALE_STAR_INSPECT_POS,
  FinaleShotId,
  isFinaleShotSkippable,
  Part1FinaleState,
  stepPart1Finale,
} from '../game/part1FinaleLogic';
import {
  createInitialSetBossState,
  findNearestActiveWeakPoint,
  isInsideMesaSkimZone,
  isInsidePhase2Pillar,
  resetSetPhaseToCheckpoint,
  SET_CATAPULT_PADS,
  SET_COLOSSUS_POS,
  SET_MIN_ATTACK_SPEED,
  SET_PHASE3_EARNED_CALM_SEC,
  SetBossState,
  SetTelegraphDirection,
  stepSetBossEncounter,
} from '../game/setBossLogic';
import {
  DifficultyLevel,
  GraphicsQuality,
  HudFlightState,
  KeyBindings,
  LanguageCode,
  SceneId,
} from '../types/game';
import {
  CHAPTER_1_6_LINES,
  CHAPTER_1_7_LINES,
  localizeSpeaker,
  localizeStageDirection,
  pickDialogueText,
} from '../story/part1';
import { MusicTheme, soundEngine } from '../audio/soundEngine';
import { buildArchitectureLayer } from './world/ArchitectureLayer';
import { buildEntitiesAndBoss } from './world/EntitiesAndBoss';
import { buildSaqqaraGlider } from './world/GliderModel';
import { createProceduralMaterials } from './world/materials';
import { buildNatureLayer, groundHeightAt } from './world/NatureLayer';
import { disposeSharedKtx2Loader } from './world/textureCache';

export type EngineViewMode = 'menu' | 'transition' | 'flight' | 'static_backdrop';

export interface EngineCallbacks {
  onHudUpdate: (hud: HudFlightState) => void;
  onChapterProgressEvent: (event:
    | { type: '1_3_takeoff' }
    | { type: '1_3_post'; totalPosts: number }
    | { type: '1_3_thermal_detour' }
    | { type: '1_3_anomaly' }
    | { type: '1_4_mission'; mission: 'thermals' | 'boatSlalom' | 'headwindFin' }
    | { type: '1_5_portal' }
    | { type: '1_5_trail_done' }
    | { type: '1_6_memphis_done' }
    | { type: '1_7_phase'; phase: 1 | 2 | 3 }
    | { type: '1_7_horus' }
    | { type: '1_7_witness_done' }
    | { type: 'flight_complete' }
  ) => void;
  onHeroPreviewClicked: () => void;
  onTransitionComplete: () => void;
  onChapterTransitionProgress?: (progress: number) => void;
  onChapterTransitionComplete?: () => void;
  onAssetProgress?: (progress: number, stage: 'textures' | 'world' | 'shaders' | 'ready') => void;
  onRequestRestartFlight: () => void;
  onRequestPause: () => void;
}

const _camTarget = new THREE.Vector3();
const _camDesired = new THREE.Vector3();
const _raycaster = new THREE.Raycaster();
const _pointerNdc = new THREE.Vector2();
const _groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -1.5);
const _rayHitPoint = new THREE.Vector3();
const _aimDirVec = new THREE.Vector3();
const _panDelta = new THREE.Vector3();
const _lerpColor = new THREE.Color();
const _preShakePos = new THREE.Vector3();
const _preShakeQuat = new THREE.Quaternion();

const SET_STRIKE_REASON_RU: Record<string, string> = {
  eyes_fail: 'Удар сверху достал: прижмись в нижний слой (до 50 м)',
  nostrils_fail: 'Жерло снизу ударило с земли: уйди в верхний коридор',
  mouth_fail: 'Волна догнала в коридоре: зайди за скальную гряду или выше 175 м',
  phase2_corridor_fail: 'Вихрь по коридору: взлети на катапульте у стоп Сета',
  stillness_jerk: 'Резкое движение дало удар: держи крен и тангаж в допуске ±12°',
  arm_swipe_hit: 'Лапа Сета смела крыло: уходи манёвром вверх или в сторону',
  sand_spear_hit: 'Песчаное копьё задело крыло: уклонись манёвром',
  anti_stall_swat: 'Не замедляйся рядом с Сетом (<78 м/с) — бей на скорости и отходи',
};

const SET_STRIKE_REASON_EN: Record<string, string> = {
  eyes_fail: 'Top blast struck: hug the low layer below 50 m',
  nostrils_fail: 'Ground vent erupted: climb to the upper corridor',
  mouth_fail: 'Shockwave caught you: slip behind a sandstone mesa or climb above 175 m',
  phase2_corridor_fail: 'Corridor blast hit: ride the Foot Catapults upward',
  stillness_jerk: 'Sudden movement broke stillness: keep roll and pitch within ±12°',
  arm_swipe_hit: 'Set’s sweeping claw caught your wing: climb or bank clear',
  sand_spear_hit: 'A sand spear clipped your wing: bank sharply to evade',
  anti_stall_swat: 'Do not stall near Set (<78 m/s) — strike at speed and break away',
};

function sceneIdToMusicTheme(sceneId: SceneId): MusicTheme {
  if (sceneId === '1_1') return 'excavation';
  if (sceneId === '1_2') return 'workshop';
  if (sceneId === '1_3' || sceneId === '1_4') return 'flight_dawn';
  if (sceneId === '1_5') return 'portal_duat';
  if (sceneId === '1_6') return 'memphis';
  if (sceneId === '1_7') return 'boss_set';
  if (sceneId === 'hook_part_2') return 'hook';
  return 'menu';
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(32, 32, 4, 32, 32, 30);
  g.addColorStop(0, 'rgba(18, 12, 6, 0.55)');
  g.addColorStop(0.55, 'rgba(18, 12, 6, 0.22)');
  g.addColorStop(1, 'rgba(18, 12, 6, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function detectSoftwareGl(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export class FlightEngine {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private composer: EffectComposer | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private isSoftwareGl: boolean;

  private mats: ReturnType<typeof createProceduralMaterials>;
  private glider: ReturnType<typeof buildSaqqaraGlider>;
  private nature: ReturnType<typeof buildNatureLayer>;
  private arch: ReturnType<typeof buildArchitectureLayer>;
  private entities: ReturnType<typeof buildEntitiesAndBoss>;
  private keyLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;
  private rimLight: THREE.DirectionalLight;

  private callbacks: EngineCallbacks;
  private mode: EngineViewMode = 'menu';
  private paused = false;
  private quality: GraphicsQuality = 'high';
  private difficulty: DifficultyLevel = 'adept';
  private language: LanguageCode = 'en';
  private bindings: KeyBindings;
  private portalActive = false;

  private sceneId: SceneId = '1_3';
  private layout: ChapterMissionLayout = createChapterLayout('1_3');
  private kinematics: GliderKinematics = createInitialKinematics('1_3');
  private waypointIdx = 0;
  private flightRunId = 1;
  private bossPhase: 0 | 1 | 2 | 3 = 0;
  private setBossState: SetBossState = createInitialSetBossState();
  private witnessVisible = false;
  private part1Finale: Part1FinaleState | null = null;
  private finaleSubtitleText: string | null = null;
  private finaleSubtitleTimer = 0;
  private finaleBootConsumed = false;
  private flightCompleted = false;

  private modelCardNote: string | null = null;
  private activeDialogue: HudFlightState['activeDialogue'] = null;
  private dialogueTimer = 0;
  private checkpointFlash: string | null = null;
  private flashTimer = 0;
  private memphisPriestPlayed = false;
  private memphisWarriorPlayed = false;
  private lastAvoidThermalWarn = 0;
  private inThermal = false;
  private shakeTrauma = 0;
  private hitstopTimer = 0;
  private fovKick = 0;
  private nearMissTriggeredLastFrame = false;
  private prevInCatapult = false;
  private prevSurgeActive = false;
  private lastArrowGrazeAt = -10;
  private scratchAimDir = { x: 0, y: 0, z: 0 };
  private scratchFlightInput: FlightInput = {
    pitchUp: false,
    pitchDown: false,
    turnLeft: false,
    turnRight: false,
    wingSurge: false,
    brakeHold: false,
    touchX: 0,
    touchY: 0,
    cursorAimActive: false,
    aimTargetDir: undefined,
  };
  private scratchStepOpts: {
    bossPhase: 0 | 1 | 2 | 3;
    bossPillarActive: boolean;
    setCrownActive: boolean;
    inMesaSkim: boolean;
    refreshSurgeCooldown: boolean;
  } = {
    bossPhase: 0,
    bossPillarActive: false,
    setCrownActive: false,
    inMesaSkim: false,
    refreshSurgeCooldown: false,
  };
  private scratchSetInput = {
    dt: 0,
    altitude: 0,
    posX: 0,
    posZ: 0,
    speed: 0,
    rudderAngle: 0,
    pitch: 0,
    roll: 0,
    wingSurge: false,
    horusSignAccepted: false,
    difficulty: 'adept' as DifficultyLevel,
  };
  private setStillnessWarning = false;
  private horusSignAcceptedQueued = false;
  private lastTelegraphCueAt = -10;
  private setFailureReason: string | null = null;
  private setFailureReasonTimer = 0;

  private contactShadowTex: THREE.CanvasTexture;
  private contactShadowMat: THREE.MeshBasicMaterial;
  private contactShadowGeo: THREE.PlaneGeometry;
  private contactShadowMesh: THREE.Mesh;

  private keysHeld = new Set<string>();
  private mouseButtonsHeld = new Set<string>();
  private touchAxis = { x: 0, y: 0 };
  private touchSurge = false;

  private controls: OrbitControls;
  private cursorAimEnabled = true;
  private cursorNdc = new THREE.Vector2(0, 0);
  private hasCursorMoved = false;
  private isOrbitDragging = false;
  private resettingCamera = false;
  private envTarget: THREE.WebGLRenderTarget;
  private vignettePass: ShaderPass | null = null;
  private cachedCanvasRect: { left: number; top: number; width: number; height: number } = {
    left: 0,
    top: 0,
    width: 1,
    height: 1,
  };
  private prevGliderPos = new THREE.Vector3();
  private lastAppliedAtmosphere: 'menu' | SceneId | null = null;
  private setBossShadersCompiled = false;
  private resizeObserver: ResizeObserver | null = null;
  private resizeRafId = 0;
  private lastViewportW = 0;
  private lastViewportH = 0;

  private transitionTimer = 0;
  private transitionDuration = 1.1;
  private transitionKind: 'menu' | '1_to_2' | '2_to_3' | '3_to_4' = 'menu';
  private lastFrameMs = performance.now();
  private elapsed = 0;
  private lastHudEmit = 0;
  private frameId = 0;
  private disposed = false;

  constructor(
    container: HTMLElement,
    callbacks: EngineCallbacks,
    initialBindings: KeyBindings
  ) {
    this.container = container;
    this.callbacks = callbacks;
    this.bindings = { ...initialBindings };
    this.isSoftwareGl = detectSoftwareGl();

    const width = Math.max(1, container.clientWidth);
    const height = Math.max(1, container.clientHeight);
    this.lastViewportW = width;
    this.lastViewportH = height;

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.setSize(width, height);
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.96;
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0xcfa87c);
    this.scene.fog = new THREE.FogExp2(0xcfa87c, 0.0044);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const roomEnv = new RoomEnvironment();
    this.envTarget = pmrem.fromScene(roomEnv, 0.04);
    this.scene.environment = this.envTarget.texture;
    roomEnv.dispose();
    pmrem.dispose();

    this.camera = new THREE.PerspectiveCamera(58, width / height, 0.4, 7600);
    this.camera.position.set(6, 5.5, 118);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.075;
    this.controls.enableRotate = true;
    this.controls.enableZoom = true;
    this.controls.enablePan = true;
    this.controls.minDistance = 5.5;
    this.controls.maxDistance = 42;
    this.controls.maxPolarAngle = Math.PI * 0.49;
    this.controls.touches = {
      ONE: THREE.TOUCH.ROTATE,
      TWO: THREE.TOUCH.DOLLY_PAN,
    };
    this.controls.enabled = false;
    this.syncControlMouseButtons();

    // 3-Point Dusty Matte Lighting Rig (keyLight <= 1.2 to preserve matte stone/wood values)
    this.hemiLight = new THREE.HemisphereLight(0xa3bad0, 0x866844, 0.92);
    this.scene.add(this.hemiLight);

    this.keyLight = new THREE.DirectionalLight(0xf7d6a5, 1.18);
    this.keyLight.position.set(55, 72, 145);
    this.keyLight.target.position.set(0, 0, 100);
    this.keyLight.castShadow = !this.isSoftwareGl;
    this.keyLight.shadow.mapSize.set(1024, 1024);
    this.keyLight.shadow.camera.near = 10;
    this.keyLight.shadow.camera.far = 260;
    this.keyLight.shadow.camera.left = -85;
    this.keyLight.shadow.camera.right = 85;
    this.keyLight.shadow.camera.top = 85;
    this.keyLight.shadow.camera.bottom = -85;
    this.keyLight.shadow.bias = -0.0005;
    this.keyLight.shadow.normalBias = 0.02;
    this.scene.add(this.keyLight, this.keyLight.target);

    this.rimLight = new THREE.DirectionalLight(0x88a8cc, 0.48);
    this.rimLight.position.set(-45, 30, -60);
    this.scene.add(this.rimLight);

    // Build modular AAA layers
    this.callbacks.onAssetProgress?.(0.15, 'textures');
    this.mats = createProceduralMaterials(this.renderer, this.isSoftwareGl);
    this.callbacks.onAssetProgress?.(0.45, 'world');
    this.nature = buildNatureLayer(this.mats);
    this.arch = buildArchitectureLayer(this.mats);
    this.glider = buildSaqqaraGlider(this.mats);
    this.entities = buildEntitiesAndBoss(this.mats);
    this.callbacks.onAssetProgress?.(0.75, 'world');

    // Soft projected ground/water contact shadow under glider for razor-sharp altitude perception
    this.contactShadowTex = createContactShadowTexture();
    this.contactShadowMat = new THREE.MeshBasicMaterial({
      map: this.contactShadowTex,
      transparent: true,
      opacity: 0.5,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    });
    this.contactShadowGeo = new THREE.PlaneGeometry(7.2, 5.2);
    this.contactShadowGeo.rotateX(-Math.PI / 2);
    this.contactShadowMesh = new THREE.Mesh(this.contactShadowGeo, this.contactShadowMat);
    this.contactShadowMesh.visible = false;

    this.scene.add(
      this.nature.group,
      this.arch.root,
      this.glider.root,
      this.contactShadowMesh,
      this.entities.root
    );

    // Setup Post-Processing (GPU High/Cinematic only, strict 2-source bloom budget)
    if (!this.isSoftwareGl) {
      this.composer = new EffectComposer(this.renderer);
      this.composer.addPass(new RenderPass(this.scene, this.camera));
      this.bloomPass = new UnrealBloomPass(new THREE.Vector2(width, height), 0.18, 0.15, 0.98);
      this.composer.addPass(this.bloomPass);
      const vignette = new ShaderPass(VignetteShader);
      vignette.uniforms['offset'].value = 1.05;
      vignette.uniforms['darkness'].value = 0.92;
      this.vignettePass = vignette;
      this.composer.addPass(vignette);
    }

    this.callbacks.onAssetProgress?.(0.9, 'shaders');
    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.refreshCanvasRect();
    this.bindEvents();
    this.applySceneAtmosphere('menu');
    this.callbacks.onAssetProgress?.(1, 'ready');
    this.startLoop();
  }

  private bindEvents(): void {
    window.addEventListener('resize', this.handleResize);
    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(this.handleResize);
      this.resizeObserver.observe(this.container);
    }
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleBlur);
    this.renderer.domElement.addEventListener('pointerdown', this.handlePointerDown);
    this.renderer.domElement.addEventListener('pointermove', this.handlePointerMove);
    this.renderer.domElement.addEventListener('pointerup', this.handlePointerUp);
    this.renderer.domElement.addEventListener('contextmenu', this.handleContextMenu);
    this.renderer.domElement.addEventListener('webglcontextlost', this.handleContextLost);
    this.controls.addEventListener('start', this.handleOrbitStart);
    this.controls.addEventListener('end', this.handleOrbitEnd);
  }

  private handleOrbitStart = () => {
    this.isOrbitDragging = true;
    this.resettingCamera = false;
  };

  private handleOrbitEnd = () => {
    this.isOrbitDragging = false;
  };

  private syncControlMouseButtons(): void {
    const rmbFree = this.bindings.wingSurge !== 'MouseRight';
    this.controls.mouseButtons = {
      LEFT: THREE.MOUSE.ROTATE,
      MIDDLE: THREE.MOUSE.PAN,
      RIGHT: rmbFree ? THREE.MOUSE.PAN : (null as unknown as THREE.MOUSE),
    };
  }

  private handleContextMenu = (e: MouseEvent) => {
    e.preventDefault();
  };

  private handleContextLost = (e: Event) => {
    e.preventDefault();
  };

  private handleBlur = () => {
    this.keysHeld.clear();
    this.mouseButtonsHeld.clear();
    this.isOrbitDragging = false;
  };

  private refreshCanvasRect(): void {
    const r = this.renderer.domElement.getBoundingClientRect();
    if (r.width > 0 && r.height > 0) {
      this.cachedCanvasRect.left = r.left;
      this.cachedCanvasRect.top = r.top;
      this.cachedCanvasRect.width = r.width;
      this.cachedCanvasRect.height = r.height;
    }
  }

  private handleResize = () => {
    if (this.disposed || this.resizeRafId !== 0) return;
    this.resizeRafId = requestAnimationFrame(() => {
      this.resizeRafId = 0;
      if (this.disposed) return;
      const w = Math.max(1, this.container.clientWidth);
      const h = Math.max(1, this.container.clientHeight);
      this.refreshCanvasRect();
      if (w === this.lastViewportW && h === this.lastViewportH) return;
      this.lastViewportW = w;
      this.lastViewportH = h;
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(w, h);
      if (this.composer) {
        this.composer.setSize(w, h);
      }
    });
  };

  private mapMouseCode(button: number): string {
    if (button === 0) return 'MouseLeft';
    if (button === 2) return 'MouseRight';
    return `Mouse${button}`;
  }

  private handleKeyDown = (e: KeyboardEvent) => {
    soundEngine.unlock();
    this.keysHeld.add(e.code);

    if (this.mode === 'flight' && !this.paused) {
      if (e.code === this.bindings.toggleCursorAim) {
        e.preventDefault();
        this.toggleCursorAim();
        return;
      }
      if (e.code === this.bindings.resetCamera || e.code === 'KeyV') {
        e.preventDefault();
        this.resetCamera();
        return;
      }
      if (e.code === this.bindings.restartFlight) {
        e.preventDefault();
        this.callbacks.onRequestRestartFlight();
        return;
      }
      if (e.code === this.bindings.pauseMenu || e.code === 'KeyP') {
        e.preventDefault();
        this.callbacks.onRequestPause();
        return;
      }
      if (
        this.sceneId === '1_7' &&
        !this.part1Finale?.active &&
        this.bossPhase === 3 &&
        this.setBossState.horusWingPromptReady &&
        (e.code === 'KeyE' || e.code === 'Space' || e.code === this.bindings.wingSurge)
      ) {
        e.preventDefault();
        this.acceptHorusSign();
        return;
      }
      if (!this.part1Finale?.active && (e.code === this.bindings.wingSurge || e.code === 'Space')) {
        soundEngine.playWingSurge();
      }
    }
  };

  private handleKeyUp = (e: KeyboardEvent) => {
    this.keysHeld.delete(e.code);
  };

  private handlePointerMove = (e: PointerEvent) => {
    if (e.pointerType === 'touch') return;
    const rect = this.cachedCanvasRect;
    if (rect.width <= 0 || rect.height <= 0) return;
    this.cursorNdc.x = THREE.MathUtils.clamp(((e.clientX - rect.left) / rect.width) * 2 - 1, -1, 1);
    this.cursorNdc.y = THREE.MathUtils.clamp(-((e.clientY - rect.top) / rect.height) * 2 + 1, -1, 1);
    this.hasCursorMoved = true;
  };

  private handlePointerDown = (e: PointerEvent) => {
    soundEngine.unlock();
    const code = this.mapMouseCode(e.button);
    this.mouseButtonsHeld.add(code);

    if (this.mode === 'menu' && e.button === 0) {
      const rect = this.renderer.domElement.getBoundingClientRect();
      _pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      _pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      _raycaster.setFromCamera(_pointerNdc, this.camera);
      const hits = _raycaster.intersectObject(this.glider.root, true);
      if (hits.length > 0) {
        this.glider.triggerInspectPulse();
        soundEngine.playWoodFlutter();
        this.callbacks.onHeroPreviewClicked();
      }
      return;
    }

    if (this.mode === 'flight' && !this.paused) {
      if (
        this.sceneId === '1_7' &&
        !this.part1Finale?.active &&
        this.bossPhase === 3 &&
        this.setBossState.horusWingPromptReady &&
        code === this.bindings.wingSurge
      ) {
        this.acceptHorusSign();
        return;
      }
      if (!this.part1Finale?.active && code === this.bindings.wingSurge) {
        soundEngine.playWingSurge();
      }
    }
  };

  private handlePointerUp = (e: PointerEvent) => {
    this.mouseButtonsHeld.delete(this.mapMouseCode(e.button));
  };

  public setSettings(
    quality: GraphicsQuality,
    difficulty: DifficultyLevel,
    language: LanguageCode,
    bindings: KeyBindings
  ): void {
    this.quality = quality;
    this.difficulty = difficulty;
    this.language = language;
    this.bindings = { ...bindings };
    this.syncControlMouseButtons();

    const highSpec = quality === 'high' || quality === 'cinematic';
    const dprCap =
      quality === 'low' ? 1.0 : quality === 'balanced' ? 1.35 : quality === 'high' ? 1.75 : 2.0;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, dprCap));
    this.renderer.shadowMap.enabled = !this.isSoftwareGl && highSpec;
    this.keyLight.castShadow = !this.isSoftwareGl && highSpec;
    if (this.bloomPass) {
      this.bloomPass.strength = 0.18;
      this.bloomPass.threshold = 0.98;
      this.syncBloomEnabled(this.mode === 'flight' ? this.sceneId : 'menu');
    }
    this.nature.setQuality(quality);
  }

  private syncBloomEnabled(target: 'menu' | SceneId): void {
    if (!this.bloomPass) return;
    const highSpec = this.quality === 'high' || this.quality === 'cinematic';
    // Strict Canon Bloom Rule: ONLY permitted for (1) Chapter 1 / Menu kerosene lantern or (2) Chapter 5 starry trail
    const allowsEmissive =
      target === 'menu' || target === '1_1' || target === '1_2' || target === '1_5';
    this.bloomPass.enabled = highSpec && allowsEmissive;
  }

  public setPaused(paused: boolean): void {
    this.paused = paused;
    this.controls.enabled = this.mode === 'flight' && !paused;
    if (paused) {
      this.keysHeld.clear();
      this.mouseButtonsHeld.clear();
      this.isOrbitDragging = false;
    }
  }

  public toggleCursorAim(): boolean {
    this.cursorAimEnabled = !this.cursorAimEnabled;
    soundEngine.playUiClick();
    this.emitHud(true);
    return this.cursorAimEnabled;
  }

  public resetCamera(): void {
    this.resettingCamera = true;
    soundEngine.playUiClick();
  }

  public setTouchInput(x: number, y: number, surge: boolean): void {
    this.touchAxis.x = x;
    this.touchAxis.y = y;
    this.touchSurge = surge;
    if (surge) soundEngine.playWingSurge();
  }

  public acceptHorusSign(): void {
    if (this.sceneId === '1_7' && this.bossPhase === 3 && this.setBossState.horusWingPromptReady) {
      this.horusSignAcceptedQueued = true;
      soundEngine.playCheckpoint();
    }
  }

  public setPortalActive(active: boolean): void {
    this.portalActive = active;
  }

  public startMenuTransition(): void {
    this.mode = 'transition';
    this.transitionKind = 'menu';
    this.transitionDuration = 1.1;
    this.controls.enabled = false;
    this.transitionTimer = 0;
    this.applySceneAtmosphere('menu');
  }

  public startChapterTransition(kind: '1_to_2' | '2_to_3' | '3_to_4'): void {
    this.mode = 'transition';
    this.transitionKind = kind;
    this.transitionDuration = 9.0; // Continuous 8-12s live atmospheric chapter transition
    this.controls.enabled = false;
    this.transitionTimer = 0;

    if (kind === '1_to_2') {
      this.applySceneAtmosphere('menu');
      this.glider.root.position.set(0, 2.35, 112);
      this.glider.root.rotation.set(0.06, 0.35, 0);
    } else if (kind === '2_to_3') {
      this.applySceneAtmosphere('1_3');
      this.glider.root.position.set(0, 2.4, 112);
      this.glider.root.rotation.set(0.04, 0, 0);
    } else {
      // 3_to_4: Nile water-glass portal opens ahead at z=20
      const layout13 = createChapterLayout('1_3');
      this.entities.configureForScene('1_3', layout13, true, this.difficulty);
      this.applySceneAtmosphere('1_3');
      this.glider.root.position.set(0, 28, 72);
      this.glider.root.rotation.set(0.02, 0, 0);
    }
  }

  public enterStaticBackdrop(): void {
    this.mode = 'static_backdrop';
    this.controls.enabled = false;
    this.applySceneAtmosphere('menu');
  }

  public enterMenuMode(): void {
    this.mode = 'menu';
    this.paused = false;
    this.controls.enabled = false;
    this.part1Finale = null;
    this.finaleSubtitleText = null;
    this.finaleSubtitleTimer = 0;
    soundEngine.setFinaleAudioStage('off');
    this.glider.root.position.set(0, 2.35, 112);
    this.glider.root.rotation.set(0.08, 0.35, 0);
    this.glider.root.scale.setScalar(1.0);
    this.applySceneAtmosphere('menu');
  }

  public startFlightScene(sceneId: SceneId, runId: number, portalActive: boolean): void {
    this.sceneId = sceneId;
    this.flightRunId = runId;
    this.portalActive = portalActive;
    this.mode = 'flight';
    this.paused = false;
    this.controls.enabled = true;
    this.resettingCamera = false;
    this.isOrbitDragging = false;
    this.layout = createChapterLayout(sceneId);
    this.kinematics = createInitialKinematics(sceneId);
    this.waypointIdx = 0;
    this.setBossState = createInitialSetBossState();
    this.bossPhase = sceneId === '1_7' ? 1 : 0;
    this.witnessVisible = false;
    this.part1Finale = null;
    this.finaleSubtitleText = null;
    this.finaleSubtitleTimer = 0;
    this.flightCompleted = false;
    this.glider.root.scale.setScalar(1.0);
    soundEngine.setFinaleAudioStage('off');
    this.memphisPriestPlayed = false;
    this.memphisWarriorPlayed = false;
    this.inThermal = false;
    this.shakeTrauma = 0;
    this.hitstopTimer = 0;
    this.nearMissTriggeredLastFrame = false;
    this.prevInCatapult = false;
    this.prevSurgeActive = false;
    this.setStillnessWarning = false;
    this.horusSignAcceptedQueued = false;
    this.lastTelegraphCueAt = -10;
    this.setFailureReason = null;
    this.setFailureReasonTimer = 0;
    this.modelCardNote = null;
    this.activeDialogue = null;
    this.checkpointFlash = null;

    soundEngine.setTheme(sceneIdToMusicTheme(sceneId));

    this.camera.fov = sceneId === '1_7' ? 63 : 58;
    this.camera.updateProjectionMatrix();
    this.glider.root.position.set(
      this.kinematics.pos.x,
      this.kinematics.pos.y,
      this.kinematics.pos.z
    );
    this.glider.root.rotation.order = 'YXZ';
    this.glider.root.rotation.set(
      this.kinematics.pitch,
      this.kinematics.yaw,
      this.kinematics.roll
    );
    this.snapCameraToGlider();
    this.entities.configureForScene(sceneId, this.layout, portalActive, this.difficulty);
    this.applySceneAtmosphere(sceneId);
    const initialAtmos =
      sceneId === '1_5'
        ? 'duat'
        : sceneId === '1_6'
          ? 'memphis'
          : sceneId === '1_7'
            ? 'set'
            : 'dawn';
    this.nature.update(this.elapsed, 0, this.quality, initialAtmos);

    // Allow automated verification URL parameter ?finaleShot=... on initial 1_7 entry
    if (sceneId === '1_7' && !this.finaleBootConsumed && typeof window !== 'undefined') {
      const rawShot = new URLSearchParams(window.location.search).get('finaleShot');
      const validShots: FinaleShotId[] = ['settle', 'horus_rise', 'witness', 'testimony', 'return_shelf'];
      if (rawShot && validShots.includes(rawShot as FinaleShotId)) {
        this.finaleBootConsumed = true;
        this.bossPhase = 3;
        this.callbacks.onChapterProgressEvent({ type: '1_7_phase', phase: 3 });
        this.callbacks.onChapterProgressEvent({ type: '1_7_horus' });
        this.beginPart1Finale(rawShot as FinaleShotId);
        this.emitHud(true);
        return;
      }
    }

    if (sceneId === '1_6') {
      // Pre-build & pre-compile Set Storm Boss shaders while player flies Memphis so 1_7 entry has zero stutter
      const boss = this.entities.prewarmSetBoss();
      if (boss && !this.isSoftwareGl && !this.setBossShadersCompiled) {
        const prevRootVis = boss.root.visible;
        const prevWitnessVis = boss.witnessGroup.visible;
        boss.root.visible = true;
        boss.witnessGroup.visible = true;
        this.renderer.compile(this.scene, this.camera);
        boss.root.visible = prevRootVis;
        boss.witnessGroup.visible = prevWitnessVis;
        this.setBossShadersCompiled = true;
      }
    } else if (sceneId === '1_7') {
      this.showDialogue(CHAPTER_1_7_LINES.setStart, 6.0);
    }
    this.emitHud(true);
  }

  // [R] restarts the current segment in Chapter 1_7 (preserving extinguished faces & phase checkpoints per Section 6)
  public restartCurrentSegment(): boolean {
    if (this.sceneId !== '1_7' || this.mode !== 'flight') return false;
    this.setBossState = resetSetPhaseToCheckpoint(this.setBossState, this.setBossState.phase);
    this.bossPhase = this.setBossState.phase;
    this.witnessVisible = false;
    this.part1Finale = null;
    this.finaleSubtitleText = null;
    this.finaleSubtitleTimer = 0;
    this.flightCompleted = false;
    this.glider.root.scale.setScalar(1.0);
    soundEngine.setFinaleAudioStage('off');
    this.setStillnessWarning = false;
    this.horusSignAcceptedQueued = false;
    this.hitstopTimer = 0;
    this.nearMissTriggeredLastFrame = false;
    this.prevInCatapult = false;
    this.setFailureReason = null;
    this.setFailureReasonTimer = 0;
    this.kinematics = respawnAtCheckpoint(
      this.kinematics,
      this.bossPhase === 3 && this.setBossState.crownBroken ? 2.2 : 155
    );
    this.snapCameraToGlider();
    this.checkpointFlash =
      this.language === 'ru'
        ? 'Перезапуск текущего сегмента'
        : 'Current segment restarted';
    this.flashTimer = 2.0;
    this.emitHud(true);
    return true;
  }

  private snapCameraToGlider(): void {
    const p = this.kinematics.pos;
    const isSetScene = this.sceneId === '1_7';
    this.prevGliderPos.set(p.x, p.y, p.z);
    if (isSetScene) {
      this.controls.target.set(
        p.x - Math.sin(this.kinematics.yaw) * 11,
        p.y + 3.2,
        p.z - Math.cos(this.kinematics.yaw) * 11
      );
      const distBack = 14.5;
      const heightUp = 2.0;
      this.camera.position.set(
        p.x + Math.sin(this.kinematics.yaw) * distBack,
        Math.max(2.4, p.y + heightUp),
        p.z + Math.cos(this.kinematics.yaw) * distBack
      );
    } else {
      this.controls.target.set(p.x, p.y, p.z);
      const distBack = 12.5;
      const heightUp = 4.2;
      this.camera.position.set(
        p.x + Math.sin(this.kinematics.yaw) * distBack,
        Math.max(2.4, p.y + heightUp),
        p.z + Math.cos(this.kinematics.yaw) * distBack
      );
    }
    this.controls.update();
  }

  private applySceneAtmosphere(target: 'menu' | SceneId): void {
    const targetExposure = target === '1_7' ? 0.94 : 0.96;
    if (
      this.lastAppliedAtmosphere === target &&
      Math.abs(this.renderer.toneMappingExposure - targetExposure) < 0.001
    ) {
      return;
    }
    this.lastAppliedAtmosphere = target;

    this.renderer.toneMappingExposure = targetExposure;
    this.mats.sand.color.setHex(0xeadac2);
    this.hemiLight.intensity = 0.92;
    this.syncBloomEnabled(target);

    const setBgAndFog = (bgHex: number, fogHex: number, fogDensity: number) => {
      if (this.scene.background instanceof THREE.Color) {
        this.scene.background.setHex(bgHex);
      } else {
        this.scene.background = new THREE.Color(bgHex);
      }
      if (this.scene.fog instanceof THREE.FogExp2) {
        this.scene.fog.color.setHex(fogHex);
        this.scene.fog.density = fogDensity;
      } else {
        this.scene.fog = new THREE.FogExp2(fogHex, fogDensity);
      }
    };

    if (target === 'menu' || target === '1_3' || target === '1_4') {
      const col = target === 'menu' ? 0xc79f74 : 0xcfa87c;
      setBgAndFog(col, col, 0.0044);
      this.keyLight.color.setHex(0xf5d6a6);
      this.keyLight.intensity = 1.18;
      this.hemiLight.color.setHex(0xa3bad0);
      this.hemiLight.groundColor.setHex(0x866844);
      this.arch.setMode(target === 'menu' ? 'menu' : 'dawn');
    } else if (target === '1_5') {
      // Book of the Dead nocturnal starry sky: pitch black registers & crisp gold (Bloom on Starry Trail)
      setBgAndFog(0x060a16, 0x060a16, 0.0042);
      this.keyLight.color.setHex(0xf6da94);
      this.keyLight.intensity = 0.96;
      this.hemiLight.color.setHex(0x3a4d82);
      this.hemiLight.groundColor.setHex(0x111526);
      this.hemiLight.intensity = 0.78;
      this.arch.setMode('duat');
    } else if (target === '1_6') {
      // White city Memphis at crisp noon with sunlit limestone glare & clear canals
      setBgAndFog(0xdccbb2, 0xdccbb2, 0.0034);
      this.keyLight.color.setHex(0xfff4de);
      this.keyLight.intensity = 1.38;
      this.hemiLight.color.setHex(0xb8d8ec);
      this.hemiLight.groundColor.setHex(0x9e835c);
      this.arch.setMode('memphis');
    } else if (target === '1_7') {
      // Set Burnt Desert Ochre Storm: Red Land atmosphere, sharp horizon contrast, R=2800m arena fog
      this.mats.sand.color.setHex(0xc97b42);
      setBgAndFog(0x5c270f, 0x733214, 0.00038);
      this.keyLight.color.setHex(0xf4a958);
      this.keyLight.intensity = 1.15;
      this.hemiLight.color.setHex(0x5c7299);
      this.hemiLight.groundColor.setHex(0x4d220d);
      this.hemiLight.intensity = 0.85;
      this.arch.setMode('set');
    }
  }

  private showDialogue(
    entry: typeof CHAPTER_1_7_LINES.setStart,
    durationSec: number
  ): void {
    this.activeDialogue = {
      speaker: localizeSpeaker(entry.speaker, this.language),
      text: pickDialogueText(entry, this.language),
      stage: localizeStageDirection(entry.stageDirection, this.language),
    };
    this.dialogueTimer = durationSec;
  }

  private isActionHeld(code: string, fallbackAlt?: string): boolean {
    if (this.keysHeld.has(code) || this.mouseButtonsHeld.has(code)) return true;
    if (fallbackAlt && (this.keysHeld.has(fallbackAlt) || this.mouseButtonsHeld.has(fallbackAlt))) {
      return true;
    }
    return false;
  }

  private startLoop(): void {
    this.lastFrameMs = performance.now();
    const tick = () => {
      if (this.disposed) return;
      const now = performance.now();
      const rawDt = Math.max(0.001, (now - this.lastFrameMs) / 1000);
      this.lastFrameMs = now;
      const maxDt = this.isSoftwareGl && this.part1Finale?.active ? 0.35 : 0.05;
      const dt = Math.min(rawDt, maxDt);
      this.elapsed += dt;

      this.updateFrame(dt, rawDt);
      this.renderFrame();

      if (this.isSoftwareGl) {
        this.afterDraw(tick);
      } else {
        this.frameId = requestAnimationFrame(tick);
      }
    };

    if (this.isSoftwareGl) {
      this.afterDraw(tick);
    } else {
      this.frameId = requestAnimationFrame(tick);
    }
  }

  private afterDraw(cb: () => void): void {
    if (this.disposed) return;
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) return;
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private updateFrame(dt: number, rawDt: number): void {
    const isFinaleReturn = Boolean(this.part1Finale?.active && this.part1Finale.shot === 'return_shelf');
    const atmosphere: 'dawn' | 'duat' | 'memphis' | 'set' =
      this.mode === 'flight'
        ? isFinaleReturn
          ? 'dawn'
          : this.sceneId === '1_5'
            ? 'duat'
            : this.sceneId === '1_6'
              ? 'memphis'
              : this.sceneId === '1_7'
                ? 'set'
                : 'dawn'
        : 'dawn';
    this.nature.update(this.elapsed, dt, this.quality, atmosphere);
    this.arch.update(this.elapsed, this.camera);

    if (this.mode === 'menu' || this.mode === 'static_backdrop') {
      // Keep shadow frustum locked onto Saqqara courtyard & hero glider
      this.keyLight.target.position.set(0, 0, 108);
      this.keyLight.position.set(55, 72, 153);
      this.contactShadowMesh.visible = false;

      // Slow cinematic orbital dolly around the Saqqara pylon & glider hero
      const angle = this.elapsed * 0.14;
      const radius = 14.5 + Math.sin(this.elapsed * 0.25) * 1.8;
      _camDesired.set(
        Math.sin(angle) * radius,
        5.8 + Math.sin(this.elapsed * 0.3) * 0.9,
        112 + Math.cos(angle) * radius * 0.65
      );
      this.camera.position.lerp(_camDesired, 1 - Math.exp(-3.5 * dt));
      _camTarget.set(0, 3.2, 107);
      this.camera.lookAt(_camTarget);

      this.glider.root.position.set(0, 2.35 + Math.sin(this.elapsed * 1.6) * 0.08, 112);
      this.glider.root.rotation.set(0.06, 0.35 + Math.sin(this.elapsed * 0.5) * 0.08, 0);
      this.glider.updateVisuals(this.elapsed, dt, Math.sin(this.elapsed * 0.8) * 0.12, 0.05, 0, 20);
      return;
    }

    if (this.mode === 'transition') {
      this.transitionTimer += Math.min(rawDt, 0.25);
      const t = Math.min(1, this.transitionTimer / this.transitionDuration);
      const ease = t * t * (3 - 2 * t);

      if (this.transitionKind === '1_to_2') {
        // 1 -> 2 (9s): Courtyard dims gently while lantern sways and camera glides toward workshop
        this.lastAppliedAtmosphere = null;
        this.renderer.toneMappingExposure = THREE.MathUtils.lerp(0.96, 0.62, ease);
        this.camera.position.set(
          THREE.MathUtils.lerp(5.5, -6.2, ease),
          THREE.MathUtils.lerp(6.0, 3.8, ease),
          THREE.MathUtils.lerp(122, 114, ease)
        );
        this.camera.lookAt(
          THREE.MathUtils.lerp(0, -6.4, ease),
          THREE.MathUtils.lerp(3.2, 3.6, ease),
          THREE.MathUtils.lerp(108, 116, ease)
        );
        this.glider.updateVisuals(this.elapsed, dt, Math.sin(this.elapsed) * 0.08, 0.04, 0, 12);
        this.callbacks.onChapterTransitionProgress?.(t);
        if (t >= 1) {
          this.callbacks.onChapterTransitionComplete?.();
        }
      } else if (this.transitionKind === '2_to_3') {
        // 2 -> 3 (9s): Dawn rises, camera climbs out of courtyard above pylon toward the Nile valley
        this.camera.position.set(
          THREE.MathUtils.lerp(-3, 0, ease),
          THREE.MathUtils.lerp(4.2, 24, ease),
          THREE.MathUtils.lerp(116, 48, ease)
        );
        this.camera.lookAt(0, THREE.MathUtils.lerp(10, 18, ease), -60);
        this.glider.root.position.set(0, THREE.MathUtils.lerp(3, 18, ease), THREE.MathUtils.lerp(108, 40, ease));
        this.glider.updateVisuals(this.elapsed, dt, 0, 0.06, 0, 22);
        this.callbacks.onChapterTransitionProgress?.(t);
        if (t >= 1) {
          this.callbacks.onChapterTransitionComplete?.();
        }
      } else if (this.transitionKind === '3_to_4') {
        // 3 -> 4 (9s): River water-glass portal opens at z=20; camera glides smoothly into it
        this.entities.update(this.elapsed, dt, '1_3', 99, 0, false, this.glider.root.position);
        this.camera.position.set(
          Math.sin(ease * Math.PI) * 3.5,
          THREE.MathUtils.lerp(31, 28, ease),
          THREE.MathUtils.lerp(78, 18, ease)
        );
        this.camera.lookAt(0, 28, 0);
        this.glider.root.position.set(0, 28, THREE.MathUtils.lerp(70, 14, ease));
        this.glider.updateVisuals(this.elapsed, dt, 0, 0.05, 0, 26);
        this.callbacks.onChapterTransitionProgress?.(t);
        if (t >= 1) {
          this.callbacks.onChapterTransitionComplete?.();
        }
      } else {
        // Fast Menu -> Active Launch transition (1.1s)
        this.camera.position.set(
          THREE.MathUtils.lerp(4, 0, ease),
          THREE.MathUtils.lerp(5.5, 11.5, ease),
          THREE.MathUtils.lerp(119, 78, ease)
        );
        this.camera.lookAt(0, 12, 0);
        this.glider.updateVisuals(this.elapsed, dt, 0, 0.05, 0.2);
        if (t >= 1) {
          this.callbacks.onTransitionComplete();
        }
      }
      return;
    }

    if (this.mode === 'flight' && !this.paused) {
      this.updateFlight(dt);
    }
  }

  private updateFlight(dt: number): void {
    if (this.dialogueTimer > 0) {
      this.dialogueTimer -= dt;
      if (this.dialogueTimer <= 0) this.activeDialogue = null;
    }
    if (this.flashTimer > 0) {
      this.flashTimer -= dt;
      if (this.flashTimer <= 0) this.checkpointFlash = null;
    }
    if (this.setFailureReasonTimer > 0) {
      this.setFailureReasonTimer -= dt;
      if (this.setFailureReasonTimer <= 0) this.setFailureReason = null;
    }

    // Handle Part 1 Continuous 5-Shot Finale (Sections 9 & 9.1: "Camera tells the story, HUD is silent")
    if (this.part1Finale?.active) {
      this.updatePart1Finale(dt);
      this.emitHud(false);
      return;
    }

    // Crisp brief impact freeze-frame on weak-point breach / near-miss dodge
    if (this.hitstopTimer > 0) {
      this.hitstopTimer = Math.max(0, this.hitstopTimer - dt);
      this.shakeTrauma = Math.max(0, this.shakeTrauma - dt * 0.65);
      this.emitHud(false);
      return;
    }

    if (this.fovKick > 0.001) {
      this.fovKick *= Math.exp(-7 * dt);
      if (this.fovKick < 0.01) this.fovKick = 0;
    }

    let aimTargetDir: FlightInput['aimTargetDir'];
    if (this.cursorAimEnabled && this.hasCursorMoved && !this.isOrbitDragging) {
      _raycaster.setFromCamera(this.cursorNdc, this.camera);
      const hitGround = _raycaster.ray.intersectPlane(_groundPlane, _rayHitPoint);
      const hitDist = hitGround
        ? _rayHitPoint.distanceTo(_raycaster.ray.origin)
        : Infinity;
      if (!hitGround || hitDist > 130 || hitDist < 12) {
        _rayHitPoint
          .copy(_raycaster.ray.direction)
          .multiplyScalar(95)
          .add(_raycaster.ray.origin);
      }
      _aimDirVec
        .set(
          _rayHitPoint.x - this.kinematics.pos.x,
          _rayHitPoint.y - this.kinematics.pos.y,
          _rayHitPoint.z - this.kinematics.pos.z
        )
        .normalize();
      this.scratchAimDir.x = _aimDirVec.x;
      this.scratchAimDir.y = _aimDirVec.y;
      this.scratchAimDir.z = _aimDirVec.z;
      aimTargetDir = this.scratchAimDir;
    }

    const input = this.scratchFlightInput;
    input.pitchUp = this.isActionHeld(this.bindings.pitchUp, 'ArrowUp');
    input.pitchDown = this.isActionHeld(this.bindings.pitchDown, 'ArrowDown');
    input.turnLeft = this.isActionHeld(this.bindings.turnLeft, 'ArrowLeft');
    input.turnRight = this.isActionHeld(this.bindings.turnRight, 'ArrowRight');
    input.wingSurge = this.isActionHeld(this.bindings.wingSurge, 'Space') || this.touchSurge;
    input.brakeHold = this.isActionHeld(this.bindings.brakeHold);
    input.touchX = this.touchAxis.x;
    input.touchY = this.touchAxis.y;
    input.cursorAimActive = this.cursorAimEnabled && this.hasCursorMoved && !this.isOrbitDragging;
    input.aimTargetDir = aimTargetDir;
    this.touchSurge = false;

    const isBossScene = this.sceneId === '1_7';
    const inMesaSkim =
      isBossScene &&
      !this.setBossState.crownBroken &&
      isInsideMesaSkimZone(this.kinematics.pos, this.setBossState.ridges);
    const refreshSurge = this.nearMissTriggeredLastFrame;
    this.nearMissTriggeredLastFrame = false;

    const stepOpts = this.scratchStepOpts;
    stepOpts.bossPhase = isBossScene ? this.bossPhase : 0;
    stepOpts.bossPillarActive = isBossScene && this.setBossState.pillarActive;
    stepOpts.setCrownActive = isBossScene && !this.setBossState.crownBroken;
    stepOpts.inMesaSkim = inMesaSkim;
    stepOpts.refreshSurgeCooldown = refreshSurge;

    const step = stepFlightPhysics(
      this.kinematics,
      input,
      this.layout,
      this.difficulty,
      dt,
      stepOpts
    );
    this.kinematics = step.kinematics;
    this.inThermal = step.inThermal;
    if (!this.prevInCatapult && step.inCatapult) {
      soundEngine.playCatapultBurst();
      this.fovKick = Math.max(this.fovKick, 2.2);
      this.shakeTrauma = Math.min(1, Math.max(this.shakeTrauma, 0.24));
      if (isBossScene) {
        this.entities.triggerBossBurst(
          this.kinematics.pos.x,
          this.kinematics.pos.y,
          this.kinematics.pos.z,
          20,
          0.85
        );
      }
    }
    this.prevInCatapult = step.inCatapult;

    const surgeActive = this.kinematics.surgeTimer > 0;
    if (surgeActive && !this.prevSurgeActive) {
      this.shakeTrauma = Math.min(1, this.shakeTrauma + 0.25);
    }
    this.prevSurgeActive = surgeActive;

    if (step.crashedToCheckpoint) {
      this.snapCameraToGlider();
      if (isBossScene) {
        this.setFailureReason =
          this.language === 'ru'
            ? 'Удар о песок: держитесь выше барханов (≥ 10 м)'
            : 'Grazed the desert floor: stay above the dunes';
        this.setFailureReasonTimer = 3.5;
      } else {
        this.triggerCheckpointFlash();
      }
    }

    if (step.hitAvoidThermal && this.elapsed - this.lastAvoidThermalWarn > 2.0) {
      this.lastAvoidThermalWarn = this.elapsed;
      this.kinematics = respawnAtCheckpoint(this.kinematics, isBossScene ? 155 : 26);
      this.snapCameraToGlider();
      this.triggerCheckpointFlash();
    }

    // Chapter 1_7: Colossal Full-Body Set Hit-and-Run Encounter
    if (isBossScene && !this.part1Finale?.active && !this.flightCompleted) {
      const setIn = this.scratchSetInput;
      setIn.dt = dt;
      setIn.altitude = this.kinematics.pos.y;
      setIn.posX = this.kinematics.pos.x;
      setIn.posZ = this.kinematics.pos.z;
      setIn.speed = this.kinematics.speed;
      setIn.rudderAngle = this.kinematics.rudderAngle;
      setIn.pitch = this.kinematics.pitch;
      setIn.roll = this.kinematics.roll;
      setIn.wingSurge = input.wingSurge;
      setIn.horusSignAccepted = this.horusSignAcceptedQueued;
      setIn.difficulty = this.difficulty;

      const outcome = stepSetBossEncounter(this.setBossState, setIn);
      this.horusSignAcceptedQueued = false;
      this.setBossState = outcome.state;
      this.bossPhase = outcome.state.phase;
      this.setStillnessWarning = outcome.state.stillnessWarning;

      if (outcome.armSweepJustStarted) {
        soundEngine.playArmWhoosh();
      }

      if (outcome.nearMissJustTriggered) {
        soundEngine.playNearMissChime();
        this.nearMissTriggeredLastFrame = true;
        this.shakeTrauma = 0.28;
        this.hitstopTimer = 0.048;
        this.fovKick = Math.max(this.fovKick, 1.5);
        this.entities.triggerBossBurst(
          this.kinematics.pos.x,
          this.kinematics.pos.y,
          this.kinematics.pos.z,
          24,
          0.95
        );
        this.checkpointFlash =
          this.language === 'ru'
            ? 'УКЛОНЕНИЕ! Рывок крыла восстановлен'
            : 'NEAR MISS! Wing Surge refreshed';
        this.flashTimer = 1.65;
      }

      if (outcome.state.telegraphProgress > 0.15 && outcome.state.telegraphProgress < 0.98) {
        if (this.elapsed - this.lastTelegraphCueAt > 1.15) {
          this.lastTelegraphCueAt = this.elapsed;
          soundEngine.playTelegraphCue(outcome.state.telegraphProgress);
        }
      }

      if (outcome.weakPointStruck) {
        soundEngine.playWeakPointStrike();
        this.shakeTrauma = 0.62;
        this.hitstopTimer = 0.065;
        this.fovKick = Math.max(this.fovKick, 2.6);
        this.entities.triggerBossBurst(
          outcome.weakPointStruck.pos.x,
          outcome.weakPointStruck.pos.y,
          outcome.weakPointStruck.pos.z,
          48,
          1.25
        );
        this.setFailureReason = null;
        this.kinematics.checkpointPos = { x: 0, y: 105, z: 220 };
        this.kinematics.checkpointYaw = 0;
        this.checkpointFlash =
          this.language === 'ru'
            ? `Пробито: ${outcome.weakPointStruck.labelRu}!`
            : `Breached: ${outcome.weakPointStruck.labelEn}!`;
        this.flashTimer = 2.4;
      }

      if (outcome.crownShatteredJustNow) {
        soundEngine.playPortalAnomaly();
        soundEngine.setTheme('silence_horus');
        this.waypointIdx = 2;
        this.shakeTrauma = 0;
        this.kinematics.pos = { x: 0, y: 315, z: -260 };
        this.kinematics.yaw = 0;
        this.kinematics.pitch = 0.01;
        this.kinematics.roll = 0;
        this.kinematics.speed = 2.2;
        this.kinematics.checkpointPos = { x: 0, y: 315, z: -260 };
        this.kinematics.checkpointYaw = 0;
        this.snapCameraToGlider();
        this.callbacks.onChapterProgressEvent({ type: '1_7_phase', phase: 2 });
        this.checkpointFlash =
          this.language === 'ru'
            ? 'Корона пробита! Удержите крыло 4.5 сек перед Гором'
            : 'Crown shattered! Hold steady wing 4.5s before Horus';
        this.flashTimer = 3.8;
      }

      if (outcome.enteredBreathingToPhase === 2) {
        this.waypointIdx = 1;
        this.kinematics.checkpointPos = { x: 0, y: 110, z: 180 };
        this.kinematics.checkpointYaw = 0;
        soundEngine.playBossDrumBeat();
        this.callbacks.onChapterProgressEvent({ type: '1_7_phase', phase: 1 });
      } else if (outcome.startedPhase === 2) {
        this.shakeTrauma = 0.4;
        soundEngine.triggerSetPhase2Percussion();
        this.kinematics.checkpointPos = { x: 0, y: 110, z: 180 };
        this.kinematics.checkpointYaw = 0;
      } else if (outcome.enteredBreathingToPhase === 3) {
        this.waypointIdx = 2;
        this.shakeTrauma = 0.35;
        soundEngine.playBossDrumBeat();
        this.kinematics.checkpointPos = { x: 0, y: 160, z: 120 };
        this.kinematics.checkpointYaw = 0;
        this.callbacks.onChapterProgressEvent({ type: '1_7_phase', phase: 2 });
      } else if (outcome.startedPhase === 3) {
        this.shakeTrauma = 0.35;
        soundEngine.playPortalAnomaly();
      } else if (outcome.horusPromptJustAppeared) {
        soundEngine.playCheckpoint();
        this.checkpointFlash =
          this.language === 'ru'
            ? 'Гор поднял крыло'
            : 'Horus raised his wing';
        this.flashTimer = 3.2;
      } else if (outcome.horusJustUnlocked) {
        this.callbacks.onChapterProgressEvent({ type: '1_7_phase', phase: 3 });
        this.callbacks.onChapterProgressEvent({ type: '1_7_horus' });
        this.beginPart1Finale('settle');
      }

      if (outcome.strikeReason) {
        if (outcome.triggeredStrikeReset) {
          const resetSpd =
            this.sceneId === '1_7'
              ? this.bossPhase === 3 && this.setBossState.crownBroken
                ? 2.2
                : 155
              : 26;
          this.kinematics = respawnAtCheckpoint(this.kinematics, resetSpd);
          this.snapCameraToGlider();
          this.setStillnessWarning = false;
        }
        const langMap = this.language === 'ru' ? SET_STRIKE_REASON_RU : SET_STRIKE_REASON_EN;
        this.setFailureReason = langMap[outcome.strikeReason] ?? '';
        this.setFailureReasonTimer = 4.2;
      }

      // Dynamic PBR/Atmosphere clarity: intense desert ochre until Crown Breach opens Upper Silence
      const silenceBlend =
        this.bossPhase === 3 && this.setBossState.crownBroken
          ? 1
          : THREE.MathUtils.clamp((this.kinematics.pos.y - 290) / 140, 0, 0.52);
      if (this.scene.fog instanceof THREE.FogExp2) {
        this.scene.fog.density = THREE.MathUtils.lerp(0.00036, 0.00022, silenceBlend);
        this.scene.fog.color.setHex(0x733214).lerp(_lerpColor.setHex(0x1f2d4a), silenceBlend);
      }
      if (this.scene.background instanceof THREE.Color) {
        this.scene.background.setHex(0x5c270f).lerp(_lerpColor.setHex(0x18233d), silenceBlend);
      }
      this.hemiLight.intensity = THREE.MathUtils.lerp(0.85, 1.05, silenceBlend);
    } else {
      this.setStillnessWarning = false;
    }

    // Update Glider 3D transform & rudder/wing visuals
    this.glider.root.position.set(
      this.kinematics.pos.x,
      this.kinematics.pos.y,
      this.kinematics.pos.z
    );
    this.glider.root.rotation.order = 'YXZ';
    this.glider.root.rotation.set(
      this.kinematics.pitch,
      this.kinematics.yaw,
      this.kinematics.roll
    );
    const horusTrail =
      this.sceneId === '1_7'
        ? THREE.MathUtils.clamp(
            (this.kinematics.speed - 140) / 60 +
              (step.inCatapult ? 0.55 : 0) +
              (this.setBossState.nearMissFlashTimer > 0 ? 0.8 : 0) +
              (this.setBossState.crownBroken ? 0.65 : 0),
            0.18,
            1.0
          )
        : 0.12;
    this.glider.updateVisuals(
      this.elapsed,
      dt,
      this.kinematics.rudderAngle,
      this.kinematics.wingAngle,
      this.kinematics.surgeTimer,
      this.kinematics.speed,
      horusTrail
    );

    // Update projected ground/water contact shadow & snapped directional shadow frustum
    const surfaceY =
      this.sceneId === '1_7'
        ? 0
        : Math.max(-0.62, groundHeightAt(this.kinematics.pos.x, this.kinematics.pos.z));
    const agl = this.kinematics.pos.y - surfaceY;
    if (agl > 0.2 && agl < 28 && this.sceneId !== '1_5') {
      this.contactShadowMesh.visible = true;
      this.contactShadowMesh.position.set(this.kinematics.pos.x, surfaceY + 0.08, this.kinematics.pos.z);
      this.contactShadowMesh.rotation.y = this.kinematics.yaw;
      const fade = 1 - agl / 28;
      this.contactShadowMat.opacity = fade * 0.48;
      this.contactShadowMesh.scale.setScalar(0.85 + (agl / 28) * 0.9);
    } else {
      this.contactShadowMesh.visible = false;
    }

    const snapX = Math.round(this.kinematics.pos.x / 4) * 4;
    const snapZ = Math.round(this.kinematics.pos.z / 4) * 4;
    this.keyLight.target.position.set(snapX, 0, snapZ);
    this.keyLight.position.set(snapX + 55, 72, snapZ + 45);

    // Sync OrbitControls with glider translation in flight
    const dx = this.kinematics.pos.x - this.prevGliderPos.x;
    const dy = this.kinematics.pos.y - this.prevGliderPos.y;
    const dz = this.kinematics.pos.z - this.prevGliderPos.z;
    this.controls.target.x += dx;
    this.controls.target.y += dy;
    this.controls.target.z += dz;
    this.camera.position.x += dx;
    this.camera.position.y += dy;
    this.camera.position.z += dz;
    this.prevGliderPos.set(this.kinematics.pos.x, this.kinematics.pos.y, this.kinematics.pos.z);

    const distToColossus =
      this.sceneId === '1_7'
        ? Math.hypot(
            this.kinematics.pos.x - SET_COLOSSUS_POS.x,
            this.kinematics.pos.z - SET_COLOSSUS_POS.z
          )
        : 9999;
    const colossusProximity =
      this.sceneId === '1_7' ? THREE.MathUtils.clamp(1 - distToColossus / 680, 0, 1) : 0;

    if (this.resettingCamera) {
      const isSetScene = this.sceneId === '1_7';
      const distBack = (isSetScene ? 14.5 : 12.5) + colossusProximity * 4.5;
      const heightUp = (isSetScene ? 2.0 : 4.2) + colossusProximity * 1.2;
      _camDesired.set(
        this.kinematics.pos.x + Math.sin(this.kinematics.yaw) * distBack,
        Math.max(2.4, this.kinematics.pos.y + heightUp - Math.sin(this.kinematics.pitch) * 3.5),
        this.kinematics.pos.z + Math.cos(this.kinematics.yaw) * distBack
      );
      _camTarget.set(
        this.kinematics.pos.x - (isSetScene ? Math.sin(this.kinematics.yaw) * 11 : 0),
        this.kinematics.pos.y + (isSetScene ? 3.2 : 0),
        this.kinematics.pos.z - (isSetScene ? Math.cos(this.kinematics.yaw) * 11 : 0)
      );
      const t = 1 - Math.exp(-7.5 * dt);
      this.controls.target.lerp(_camTarget, t);
      this.camera.position.lerp(_camDesired, t);
      this.camera.lookAt(this.controls.target);
      if (
        this.camera.position.distanceTo(_camDesired) < 0.14 &&
        this.controls.target.distanceTo(_camTarget) < 0.14
      ) {
        this.camera.position.copy(_camDesired);
        this.controls.target.copy(_camTarget);
        this.resettingCamera = false;
        this.controls.update();
      }
    } else {
      // Keep pan focus within bounded radius around the glider
      _panDelta.subVectors(this.controls.target, this.prevGliderPos);
      if (_panDelta.length() > 14) {
        _panDelta.setLength(14);
        this.controls.target.copy(this.prevGliderPos).add(_panDelta);
      }
      this.controls.update();
    }

    // Decay camera shake trauma cleanly (silenced completely during Phase 3B Horus stillness)
    if (this.bossPhase === 3 && this.sceneId === '1_7' && this.setBossState.crownBroken) {
      this.shakeTrauma = 0;
      this.fovKick = 0;
    } else if (this.shakeTrauma > 0) {
      this.shakeTrauma = Math.max(0, this.shakeTrauma - dt * 1.65);
    }

    // Clamp minimum camera height above ground & Nile water so camera never clips underground
    if (this.camera.position.y < 2.4) {
      this.camera.position.y = 2.4;
    }

    // Dynamic speed + Wing Surge + Catapult + Colossus Scale FOV widening + HitStop/WeakPoint punch
    const surgeFov = this.kinematics.surgeTimer > 0 ? 4.5 : 0;
    const catapultFov = this.prevInCatapult ? 4.8 : 0;
    const colossusFov = colossusProximity * 6.5;
    const speedFov =
      this.sceneId === '1_7'
        ? (this.kinematics.speed - 135) * 0.09
        : (this.kinematics.speed - 25) * 0.35;
    const baseFov = this.sceneId === '1_7' ? 63 : 58;
    const targetFov = THREE.MathUtils.clamp(
      baseFov + speedFov + surgeFov + catapultFov + colossusFov + this.fovKick,
      55,
      82
    );
    if (Math.abs(this.camera.fov - targetFov) > 0.1) {
      this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, targetFov, 1 - Math.exp(-6 * dt));
      this.camera.updateProjectionMatrix();
    }

    // Entities & Hazards update
    const { hazards } = this.entities.update(
      this.elapsed,
      dt,
      this.sceneId,
      this.waypointIdx,
      this.bossPhase,
      this.witnessVisible,
      this.kinematics.pos,
      this.setBossState.waveIndex,
      this.setBossState.phase1Maneuver,
      this.sceneId === '1_7' ? this.setBossState : undefined
    );

    // Check collisions & near-graze with hazards (pause hazards cleanly during 3.5s breathing beats in 1_7)
    const inBreathingBeat = this.sceneId === '1_7' && this.setBossState.breathingRemainingSec > 0;
    if (!inBreathingBeat) {
      for (const h of hazards) {
        const d = dist3(this.kinematics.pos, h.pos);
        if (d < h.radius) {
          this.kinematics = respawnAtCheckpoint(this.kinematics, this.sceneId === '1_7' ? 155 : 26);
          this.snapCameraToGlider();
          if (h.kind === 'set_wind_blast') {
            this.checkpointFlash =
              this.language === 'ru'
                ? 'Штормовая волна — взлетите над пылью!'
                : 'Storm wind blast — climb above the dust layer!';
            this.flashTimer = 2.6;
          } else {
            this.triggerCheckpointFlash();
          }
          break;
        } else if (
          h.kind === 'hostile_spear' &&
          d < h.radius + 3.4 &&
          this.elapsed - this.lastArrowGrazeAt > 1.2
        ) {
          this.lastArrowGrazeAt = this.elapsed;
          this.shakeTrauma = Math.min(1, Math.max(this.shakeTrauma, 0.22));
          this.fovKick = Math.max(this.fovKick, 1.1);
          soundEngine.playNearMissChime();
        }
      }
    }

    // Chapter 1_6 scripted dialogue triggers
    if (this.sceneId === '1_6') {
      if (!this.memphisPriestPlayed && this.kinematics.pos.z < 95) {
        this.memphisPriestPlayed = true;
        this.showDialogue(CHAPTER_1_6_LINES[0], 4.5);
      }
      if (!this.memphisWarriorPlayed && this.kinematics.pos.z < 20) {
        this.memphisWarriorPlayed = true;
        this.showDialogue(CHAPTER_1_6_LINES[1], 4.5);
      }
    }

    // Evaluate Active Waypoint Progression (in 1_7, Horus corridor triggers once Phase 3 stillness completes)
    const activeWp = this.layout.waypoints[this.waypointIdx];
    if (activeWp && !this.flightCompleted) {
      const gatedBySetTimer =
        this.sceneId === '1_7' &&
        ((activeWp.id === 'set_phase_1_gate' && this.setBossState.phase === 1) ||
          (activeWp.id === 'set_phase_2_silence' && this.setBossState.phase === 2) ||
          (activeWp.id === 'set_phase_3_horus' && !this.setBossState.horusCorridorReady));

      if (!gatedBySetTimer) {
        const d = dist3(this.kinematics.pos, activeWp.pos);
        if (d <= activeWp.radius || (this.sceneId === '1_7' && activeWp.id === 'set_phase_3_horus' && this.setBossState.horusCorridorReady)) {
          this.kinematics.checkpointPos = { ...activeWp.pos };
          this.kinematics.checkpointYaw = this.kinematics.yaw;
          soundEngine.playCheckpoint();

          this.handleWaypointCleared(activeWp.id, activeWp.kind);
          this.waypointIdx += 1;

          if (this.waypointIdx >= this.layout.waypoints.length) {
            this.handleAllWaypointsCleared();
          }
        }
      }
    }

    this.emitHud(false);
  }

  private handleWaypointCleared(wpId: string, kind: string): void {
    this.shakeTrauma = Math.min(1, this.shakeTrauma + (kind === 'anomaly' ? 0.42 : 0.18));

    if (this.sceneId === '1_3') {
      if (kind === 'takeoff') {
        this.modelCardNote =
          this.language === 'ru'
            ? 'наблюдение: крыло берёт северный ветер с разбега'
            : 'observation: wing lifts cleanly into the north wind';
        this.callbacks.onChapterProgressEvent({ type: '1_3_takeoff' });
      } else if (wpId === 'post_1_a' || wpId === 'post_2_a') {
        this.modelCardNote =
          this.language === 'ru'
            ? 'наблюдение: земля видит нас и молчит'
            : 'observation: the earth sees us and stays silent';
        this.callbacks.onChapterProgressEvent({ type: '1_3_post', totalPosts: 1 });
      } else if (wpId === 'skirt_turn') {
        this.modelCardNote =
          this.language === 'ru'
            ? 'наблюдение: поток от утреннего солнца обойдён без потери высоты'
            : 'observation: sunrise thermal skirted without altitude loss';
        this.callbacks.onChapterProgressEvent({ type: '1_3_thermal_detour' });
      } else if (wpId === 'post_2_b' || wpId === 'post_1_b') {
        this.modelCardNote =
          this.language === 'ru'
            ? 'наблюдение: обратный курс по береговой тяге выдержан'
            : 'observation: return leg held cleanly along the riverbank';
        this.callbacks.onChapterProgressEvent({ type: '1_3_post', totalPosts: 2 });
      } else if (kind === 'anomaly') {
        soundEngine.playPortalAnomaly();
        this.portalActive = true;
        this.modelCardNote =
          this.language === 'ru'
            ? 'триггер: вертикальная тень пройдена · портал над Нилом открыт'
            : 'trigger: vertical shadow passed · Nile portal active';
        this.entities.configureForScene('1_3', this.layout, true, this.difficulty);
        this.callbacks.onChapterProgressEvent({ type: '1_3_anomaly' });
      }
    } else if (this.sceneId === '1_4') {
      if (wpId === 'm1_2') {
        this.modelCardNote =
          this.language === 'ru'
            ? 'карточка модели [1/3]: восходящие потоки дельты освоены'
            : 'model card [1/3]: Nile delta thermals mastered';
        this.callbacks.onChapterProgressEvent({ type: '1_4_mission', mission: 'thermals' });
      } else if (wpId === 'm2_2') {
        this.modelCardNote =
          this.language === 'ru'
            ? 'карточка модели [2/3]: слалом между ладьями завершён'
            : 'model card [2/3]: Nile felucca slalom cleared';
        this.callbacks.onChapterProgressEvent({ type: '1_4_mission', mission: 'boatSlalom' });
      } else if (wpId === 'm3_2') {
        this.modelCardNote =
          this.language === 'ru'
            ? 'карточка модели [3/3]: вертикальный плавник-руль выверен против ветра'
            : 'model card [3/3]: vertical tail-fin calibrated into headwind';
        this.callbacks.onChapterProgressEvent({ type: '1_4_mission', mission: 'headwindFin' });
      }
    } else if (this.sceneId === '1_5') {
      if (kind === 'portal') {
        soundEngine.playPortalAnomaly();
        this.modelCardNote =
          this.language === 'ru'
            ? 'наблюдение Дуата: водная гладь Нила раскрылась звёздным небом'
            : 'Duat entry: the Nile mirror opens onto star registers';
        this.callbacks.onChapterProgressEvent({ type: '1_5_portal' });
      } else if (wpId === 'duat_star_1' || wpId === 'duat_star_2') {
        this.modelCardNote =
          this.language === 'ru'
            ? 'наблюдение Дуата: Солнечная ладья не меняет курса и не смотрит вниз'
            : 'Duat log: the Solar Barque holds course without looking down';
      } else if (kind === 'exit') {
        this.modelCardNote =
          this.language === 'ru'
            ? 'наблюдение: воздух уплотняется — впереди дымы живого Мемфиса'
            : 'note: the air thickens — smoke of living Memphis ahead';
        this.callbacks.onChapterProgressEvent({ type: '1_5_trail_done' });
      }
    } else if (this.sceneId === '1_6') {
      if (wpId === 'ibis_lead_1' || wpId === 'ibis_lead_2') {
        this.modelCardNote =
          this.language === 'ru'
            ? 'запись экспедиции: белые ибисы держат восходящий поток над храмом Птаха'
            : 'expedition note: white ibises hold the updraft over Ptah’s temple';
      } else if (kind === 'exit') {
        this.modelCardNote =
          this.language === 'ru'
            ? 'запись экспедиции: на краю набережной встаёт пылевая стена Сета'
            : 'expedition note: beyond the quays rises Set’s storm wall';
        this.callbacks.onChapterProgressEvent({ type: '1_6_memphis_done' });
      }
    } else if (this.sceneId === '1_7') {
      if (wpId === 'set_phase_1_gate') {
        this.bossPhase = 2;
        this.shakeTrauma = 0.45;
        this.callbacks.onChapterProgressEvent({ type: '1_7_phase', phase: 1 });
      } else if (wpId === 'set_phase_2_silence') {
        this.bossPhase = 3;
        this.shakeTrauma = 0;
        soundEngine.setTheme('silence_horus');
        this.callbacks.onChapterProgressEvent({ type: '1_7_phase', phase: 2 });
      } else if (wpId === 'set_phase_3_horus') {
        this.callbacks.onChapterProgressEvent({ type: '1_7_phase', phase: 3 });
        this.callbacks.onChapterProgressEvent({ type: '1_7_horus' });
        this.beginPart1Finale('settle');
      }
    }
  }

  private beginPart1Finale(initialShot: FinaleShotId): void {
    this.activeDialogue = null;
    this.dialogueTimer = 0;
    this.checkpointFlash = null;
    this.flashTimer = 0;
    this.modelCardNote = null;
    this.setFailureReason = null;
    this.setFailureReasonTimer = 0;
    this.shakeTrauma = 0;
    this.hitstopTimer = 0;
    this.fovKick = 0;
    this.part1Finale = createInitialPart1FinaleState(initialShot);
    this.applyFinaleShotSetup(initialShot);
  }

  private applyFinaleShotSetup(shot: FinaleShotId): void {
    this.glider.root.scale.setScalar(1.0);
    this.finaleSubtitleText = null;
    this.finaleSubtitleTimer = 0;

    if (shot === 'settle') {
      soundEngine.setFinaleAudioStage('settle_tone');
      soundEngine.playSettleSandRumble();
      this.controls.enabled = false;
      this.kinematics.pos = {
        x: THREE.MathUtils.clamp(this.kinematics.pos.x, -180, 180),
        y: 88,
        z: -480,
      };
      this.kinematics.yaw = 0;
      this.kinematics.pitch = 0;
      this.kinematics.roll = 0;
      this.kinematics.speed = 42;
      this.arch.setMode('set');
      this.mats.sand.color.setHex(0xc97b42);
      if (this.scene.fog instanceof THREE.FogExp2) {
        this.scene.fog.density = 0.00045;
      }
      this.glider.root.position.set(this.kinematics.pos.x, this.kinematics.pos.y, this.kinematics.pos.z);
      this.camera.position.set(this.kinematics.pos.x, this.kinematics.pos.y + 3.4, this.kinematics.pos.z + 14.5);
      this.camera.lookAt(this.kinematics.pos.x, this.kinematics.pos.y + 0.4, this.kinematics.pos.z - 22);
    } else if (shot === 'horus_rise') {
      soundEngine.setFinaleAudioStage('horus_voice');
      this.controls.enabled = false;
      this.kinematics.pos = { x: -28, y: 36, z: -860 };
      this.kinematics.yaw = -0.18;
      this.kinematics.pitch = 0.05;
      this.kinematics.roll = -0.06;
      this.kinematics.speed = 18;
      this.arch.setMode('set');
      if (this.scene.fog instanceof THREE.FogExp2) {
        this.scene.fog.density = 0.00028;
        this.scene.fog.color.setHex(0x471c0c);
      }
      if (this.scene.background instanceof THREE.Color) {
        this.scene.background.setHex(0x281008);
      }
      this.keyLight.color.setHex(0xd45b24);
      this.keyLight.intensity = 0.78;
      this.hemiLight.intensity = 0.52;
      this.glider.root.position.set(-28, 36, -860);
      this.camera.position.set(22, 14, -360);
      this.camera.lookAt(0, 175, -1380);
    } else if (shot === 'witness') {
      // Witness flies airborne beside glider wing in open sunlit sky above desert dunes (clear of sunken Set at z=-760)
      soundEngine.setFinaleAudioStage('witness_silence');
      this.controls.enabled = false;
      this.kinematics.pos = { x: 165, y: 52, z: -280 };
      this.kinematics.yaw = 0;
      this.kinematics.pitch = 0.02;
      this.kinematics.roll = 0;
      this.kinematics.speed = 14;
      this.arch.setMode('set');
      this.mats.sand.color.setHex(0xc97b42);
      if (this.scene.background instanceof THREE.Color) {
        this.scene.background.setHex(0x8c4d2b);
      }
      if (this.scene.fog instanceof THREE.FogExp2) {
        this.scene.fog.color.setHex(0xb86d3b);
        this.scene.fog.density = 0.00024;
      }
      this.keyLight.color.setHex(0xffc97e);
      this.keyLight.intensity = 1.32;
      this.hemiLight.color.setHex(0xf0b27a);
      this.hemiLight.groundColor.setHex(0x7c4321);
      this.hemiLight.intensity = 0.96;
      this.glider.root.position.set(165, 52, -280);
      this.glider.root.rotation.set(0.02, 0, 0.04);
      this.camera.position.set(170.2, 53.6, -274.8);
      this.camera.lookAt(166.2, 52.2, -282.5);
    } else if (shot === 'testimony') {
      soundEngine.setFinaleAudioStage('testimony_calm');
      this.controls.enabled = true;
      this.kinematics.pos = { x: 0, y: 26, z: -800 };
      this.kinematics.yaw = 0;
      this.kinematics.pitch = -0.02;
      this.kinematics.roll = 0;
      this.kinematics.speed = 38;
      this.kinematics.checkpointPos = { x: 0, y: 26, z: -800 };
      this.kinematics.checkpointYaw = 0;
      this.arch.setMode('set');
      if (this.scene.background instanceof THREE.Color) {
        this.scene.background.setHex(0x23243b);
      }
      if (this.scene.fog instanceof THREE.FogExp2) {
        this.scene.fog.color.setHex(0x3a2b2d);
        this.scene.fog.density = 0.00042;
      }
      this.hemiLight.intensity = 0.82;
      this.keyLight.color.setHex(0xebaa6a);
      this.keyLight.intensity = 1.05;
      this.snapCameraToGlider();
    } else if (shot === 'return_shelf') {
      // Opposite side of the day: Set's battle ended at sunset; return to the workshop breaks into peaceful sunrise
      soundEngine.setFinaleAudioStage('twilight_return');
      this.controls.enabled = false;
      this.arch.setMode('dawn');
      this.mats.sand.color.setHex(0xe8cfb0);
      if (this.scene.background instanceof THREE.Color) {
        this.scene.background.setHex(0x9a8278);
      }
      if (this.scene.fog instanceof THREE.FogExp2) {
        this.scene.fog.color.setHex(0xc8a484);
        this.scene.fog.density = 0.0032;
      }
      this.keyLight.color.setHex(0xffdfa6);
      this.keyLight.intensity = 1.24;
      this.hemiLight.color.setHex(0xbcd1e6);
      this.hemiLight.groundColor.setHex(0x8c6d4c);
      this.hemiLight.intensity = 0.96;
      this.renderer.toneMappingExposure = 1.0;
      if (this.bloomPass) {
        const highSpec = this.quality === 'high' || this.quality === 'cinematic';
        this.bloomPass.enabled = highSpec;
      }
      this.kinematics.pos = { x: 0, y: 28, z: -95 };
      this.kinematics.yaw = Math.PI;
      this.kinematics.pitch = 0.02;
      this.kinematics.roll = 0;
      this.kinematics.speed = 22;
      this.camera.position.set(4, 32, -108);
      this.camera.lookAt(0, 28, 20);
    }
  }

  private updatePart1Finale(dt: number): void {
    const prev = this.part1Finale;
    if (!prev) return;

    if (this.finaleSubtitleTimer > 0) {
      this.finaleSubtitleTimer -= dt;
      if (this.finaleSubtitleTimer <= 0) {
        this.finaleSubtitleText = null;
      }
    }

    const holdSkipKey =
      this.keysHeld.has('Space') ||
      this.keysHeld.has('KeyE') ||
      this.keysHeld.has('Enter') ||
      this.mouseButtonsHeld.has('MouseLeft');

    // Player steering remains active during Shot 1 (Set settling orbit) and Shot 4 (Interactive Testimony)
    if (prev.shot === 'settle' || prev.shot === 'testimony') {
      this.scratchAimDir.x = 0;
      this.scratchAimDir.y = 0;
      this.scratchAimDir.z = 0;
      let aimTargetDir: FlightInput['aimTargetDir'];
      if (this.cursorAimEnabled && this.hasCursorMoved && !this.isOrbitDragging && prev.shot === 'testimony') {
        _raycaster.setFromCamera(this.cursorNdc, this.camera);
        _rayHitPoint.copy(_raycaster.ray.direction).multiplyScalar(95).add(_raycaster.ray.origin);
        _aimDirVec
          .set(
            _rayHitPoint.x - this.kinematics.pos.x,
            _rayHitPoint.y - this.kinematics.pos.y,
            _rayHitPoint.z - this.kinematics.pos.z
          )
          .normalize();
        this.scratchAimDir.x = _aimDirVec.x;
        this.scratchAimDir.y = _aimDirVec.y;
        this.scratchAimDir.z = _aimDirVec.z;
        aimTargetDir = this.scratchAimDir;
      }

      const input = this.scratchFlightInput;
      input.pitchUp = this.isActionHeld(this.bindings.pitchUp, 'ArrowUp');
      input.pitchDown = this.isActionHeld(this.bindings.pitchDown, 'ArrowDown');
      input.turnLeft = this.isActionHeld(this.bindings.turnLeft, 'ArrowLeft');
      input.turnRight = this.isActionHeld(this.bindings.turnRight, 'ArrowRight');
      input.wingSurge = false;
      input.brakeHold = this.isActionHeld(this.bindings.brakeHold);
      input.touchX = this.touchAxis.x;
      input.touchY = this.touchAxis.y;
      input.cursorAimActive = prev.shot === 'testimony' && this.cursorAimEnabled && this.hasCursorMoved && !this.isOrbitDragging;
      input.aimTargetDir = aimTargetDir;
      const physDt = Math.min(dt, 0.05);
      const step = stepFlightPhysics(this.kinematics, input, this.layout, this.difficulty, physDt);
      this.kinematics = step.kinematics;
      this.kinematics.speed = THREE.MathUtils.clamp(this.kinematics.speed, 26, 48);
      if (prev.shot === 'settle') {
        this.kinematics.pos.y = THREE.MathUtils.clamp(this.kinematics.pos.y, 18, 165);
      } else {
        this.kinematics.pos.x = THREE.MathUtils.clamp(this.kinematics.pos.x, -340, 340);
        this.kinematics.pos.z = THREE.MathUtils.clamp(this.kinematics.pos.z, -1240, -640);
      }
    }

    const outcome = stepPart1Finale(prev, {
      dt,
      playerPos: this.kinematics.pos,
      holdSkipKey,
    });
    this.part1Finale = outcome.state;
    const finale = outcome.state;

    if (outcome.enteredShot) {
      this.applyFinaleShotSetup(outcome.enteredShot);
    }

    if (outcome.horusLineJustTriggered) {
      const line = pickDialogueText(CHAPTER_1_7_LINES.horusEnd, this.language);
      soundEngine.playSpokenLine(line, this.language, 'horus');
      this.finaleSubtitleText = line;
      this.finaleSubtitleTimer = 10.5;
    }

    if (outcome.witnessLineJustTriggered) {
      const line = pickDialogueText(CHAPTER_1_7_LINES.witnessVoice, this.language);
      soundEngine.playSpokenLine(line, this.language, 'witness');
      this.finaleSubtitleText = line;
      this.finaleSubtitleTimer = 4.2;
    }

    if (outcome.memoryFlashJustTriggered) {
      soundEngine.playMemoryWarmFlash();
    }

    if (outcome.shelfLandedJustNow) {
      soundEngine.playShelfLandingChord();
      this.callbacks.onChapterProgressEvent({ type: '1_7_witness_done' });
    }

    if (outcome.canAdvanceJustUnlocked && !this.flightCompleted) {
      this.flightCompleted = true;
      this.callbacks.onChapterProgressEvent({ type: 'flight_complete' });
    }

    // Apply Shot-specific choreography, glider transform & camera direction
    if (finale.shot === 'settle') {
      this.glider.root.position.set(this.kinematics.pos.x, this.kinematics.pos.y, this.kinematics.pos.z);
      this.glider.root.rotation.order = 'YXZ';
      this.glider.root.rotation.set(this.kinematics.pitch, this.kinematics.yaw, this.kinematics.roll);
      this.glider.updateVisuals(
        this.elapsed,
        dt,
        this.kinematics.rudderAngle,
        this.kinematics.wingAngle,
        0,
        this.kinematics.speed
      );
      const orbitAng = finale.shotElapsedSec * 0.26;
      const rad = 14.5;
      // Subtle low-frequency world tremor while Set's 480m body settles into the desert dunes
      const tremorAmt = (1 - finale.setSettleFraction) * 0.32;
      const tremorX = Math.sin(this.elapsed * 19.3) * tremorAmt;
      const tremorY = Math.cos(this.elapsed * 23.7) * tremorAmt * 0.7;
      _camDesired.set(
        this.kinematics.pos.x + Math.sin(orbitAng) * rad + tremorX,
        Math.max(8, this.kinematics.pos.y + 3.4 + tremorY),
        this.kinematics.pos.z + Math.cos(orbitAng) * rad
      );
      this.camera.position.lerp(_camDesired, 1 - Math.exp(-3.5 * dt));
      _camTarget.set(this.kinematics.pos.x, this.kinematics.pos.y + 0.6, this.kinematics.pos.z - 22 * Math.cos(orbitAng));
      this.camera.lookAt(this.kinematics.pos.x, this.kinematics.pos.y + 0.4, this.kinematics.pos.z);
    } else if (finale.shot === 'horus_rise') {
      const hoverY = 36 + Math.sin(this.elapsed * 0.9) * 0.8;
      this.glider.root.position.set(-28, hoverY, -860);
      this.glider.root.rotation.set(0.05, -0.18, -0.06);
      this.glider.updateVisuals(this.elapsed, dt, 0, 0.04, 0, 12);

      // Low ground camera framed behind sunken Set (-760) looking up toward backlit rising Horus (-1460)
      const dollyT = Math.min(1, finale.shotElapsedSec / 15);
      _camDesired.set(
        THREE.MathUtils.lerp(22, 12, dollyT),
        THREE.MathUtils.lerp(14, 11, dollyT),
        THREE.MathUtils.lerp(-360, -420, dollyT)
      );
      this.camera.position.lerp(_camDesired, 1 - Math.exp(-3.2 * dt));
      this.camera.lookAt(0, THREE.MathUtils.lerp(175, 255, finale.horusRiseFraction), -1380);

      // Sunset drops & sky darkens ~2 tones so Horus reads clearly contrajour
      if (this.scene.background instanceof THREE.Color) {
        this.scene.background.setHex(0x5c270f).lerp(_lerpColor.setHex(0x240e07), 0.78);
      }
      if (this.scene.fog instanceof THREE.FogExp2) {
        this.scene.fog.color.setHex(0x733214).lerp(_lerpColor.setHex(0x36160b), 0.78);
      }
      this.keyLight.position.set(-15, 18, -1850);
      this.keyLight.target.position.set(0, 150, -1420);
    } else if (finale.shot === 'witness') {
      this.glider.root.position.set(this.kinematics.pos.x, this.kinematics.pos.y, this.kinematics.pos.z);
      this.glider.root.rotation.set(0.02, 0, 0.04);
      this.glider.updateVisuals(this.elapsed, dt, 0, 0.04, 0, 10);

      // Tight three-quarter close-up beside right wingtip framing glider, Witness falcon, golden dunes & horizon sky
      _camDesired.set(
        this.kinematics.pos.x + 5.2,
        this.kinematics.pos.y + 1.6,
        this.kinematics.pos.z + 5.2
      );
      this.camera.position.lerp(_camDesired, 1 - Math.exp(-4.5 * dt));
      this.camera.lookAt(
        this.kinematics.pos.x + 1.2,
        this.kinematics.pos.y + 0.25,
        this.kinematics.pos.z - 2.5
      );
    } else if (finale.shot === 'testimony') {
      this.glider.root.position.set(this.kinematics.pos.x, this.kinematics.pos.y, this.kinematics.pos.z);
      this.glider.root.rotation.order = 'YXZ';
      this.glider.root.rotation.set(this.kinematics.pitch, this.kinematics.yaw, this.kinematics.roll);
      this.glider.updateVisuals(
        this.elapsed,
        dt,
        this.kinematics.rudderAngle,
        this.kinematics.wingAngle,
        0,
        this.kinematics.speed
      );

      const dx = this.kinematics.pos.x - this.prevGliderPos.x;
      const dy = this.kinematics.pos.y - this.prevGliderPos.y;
      const dz = this.kinematics.pos.z - this.prevGliderPos.z;
      this.controls.target.x += dx;
      this.controls.target.y += dy;
      this.controls.target.z += dz;
      this.camera.position.x += dx;
      this.camera.position.y += dy;
      this.camera.position.z += dz;
      this.prevGliderPos.set(this.kinematics.pos.x, this.kinematics.pos.y, this.kinematics.pos.z);

      // Soft cinematic camera push-in when inspecting clay wing-imprint or starry Nile trace
      const inspecting = Boolean(finale.inspectTargetInRange) || finale.memoryFlashTimer > 0;
      const pushDist = inspecting ? 8.6 : 12.5;
      _camDesired.set(
        this.kinematics.pos.x + Math.sin(this.kinematics.yaw) * pushDist,
        Math.max(4, this.kinematics.pos.y + (inspecting ? 2.6 : 4.0)),
        this.kinematics.pos.z + Math.cos(this.kinematics.yaw) * pushDist
      );
      const targetPos =
        finale.inspectTargetInRange === 'clay'
          ? FINALE_CLAY_INSPECT_POS
          : finale.inspectTargetInRange === 'stars'
            ? FINALE_STAR_INSPECT_POS
            : this.kinematics.pos;
      _camTarget.set(
        THREE.MathUtils.lerp(this.kinematics.pos.x, targetPos.x, inspecting ? 0.35 : 0),
        THREE.MathUtils.lerp(this.kinematics.pos.y, targetPos.y, inspecting ? 0.35 : 0),
        THREE.MathUtils.lerp(this.kinematics.pos.z, targetPos.z, inspecting ? 0.35 : 0)
      );
      this.controls.target.lerp(_camTarget, 1 - Math.exp(-3.5 * dt));
      if (!this.isOrbitDragging) {
        this.camera.position.lerp(_camDesired, 1 - Math.exp(-3.2 * dt));
      }
      this.controls.update();
    } else if (finale.shot === 'return_shelf') {
      const p = finale.returnFlightProgress;
      const ease = p * p * (3 - 2 * p);
      // Quiet twilight return: valley -> Nile portal (0,28,20 at p~0.55) -> Courtyard Wooden Shelf (6.5, 2.88, 108.1)
      let gx: number;
      let gy: number;
      let gz: number;
      let gScale = 1.0;

      if (p < 0.56) {
        const seg = p / 0.56;
        gx = THREE.MathUtils.lerp(0, 0, seg);
        gy = 28 + Math.sin(seg * Math.PI) * 3.5;
        gz = THREE.MathUtils.lerp(-95, 20, seg);
      } else {
        const seg = (p - 0.56) / 0.44;
        const sEase = seg * seg * (3 - 2 * seg);
        gx = THREE.MathUtils.lerp(0, 5.77, sEase);
        gy = THREE.MathUtils.lerp(28, 2.72, Math.pow(sEase, 0.85));
        gz = THREE.MathUtils.lerp(20, 107.82, sEase);
        if (seg > 0.55) {
          gScale = THREE.MathUtils.lerp(1.0, 0.15, (seg - 0.55) / 0.45);
        }
      }

      this.kinematics.pos = { x: gx, y: gy, z: gz };
      this.glider.root.position.set(gx, gy, gz);
      this.glider.root.scale.setScalar(gScale);
      const settled = finale.shelfLanded;
      this.glider.root.rotation.order = 'YXZ';
      this.glider.root.rotation.set(
        settled ? 0.04 : -0.04,
        settled ? -0.34 : Math.PI + Math.atan2(5.77 - gx, 107.82 - gz) * 0.15,
        0
      );
      this.glider.updateVisuals(this.elapsed, dt, 0, 0.04, 0, settled ? 0 : 18);

      // Progressive sunrise brightening into warm golden morning over the workshop
      if (this.scene.background instanceof THREE.Color) {
        this.scene.background.setHex(0x7c7182).lerp(_lerpColor.setHex(0xdcb88c), ease);
      }
      if (this.scene.fog instanceof THREE.FogExp2) {
        this.scene.fog.color.setHex(0xa88b7b).lerp(_lerpColor.setHex(0xe4c49c), ease);
      }
      this.keyLight.target.position.set(4, 2, 108);
      this.keyLight.position.set(-32, 26, 132);

      if (p < 0.78) {
        _camDesired.set(gx + Math.sin(p * 3) * 3.5, gy + 3.2, gz - 11.5);
        this.camera.position.lerp(_camDesired, 1 - Math.exp(-3.0 * dt));
        this.camera.lookAt(gx, gy + 0.5, gz + 12);
      } else {
        // Gentle close framing of wooden catalog shelf Slot 1 + glowing courtyard lantern
        _camDesired.set(3.8, 3.25, 112.0);
        this.camera.position.lerp(_camDesired, 1 - Math.exp(-2.6 * dt));
        this.camera.lookAt(5.95, 2.55, 107.9);
      }
    }

    this.contactShadowMesh.visible = false;
    this.entities.update(
      this.elapsed,
      dt,
      this.sceneId,
      this.waypointIdx,
      3,
      finale.shot === 'witness',
      this.kinematics.pos,
      this.setBossState.waveIndex,
      this.setBossState.phase1Maneuver,
      this.setBossState,
      finale
    );
  }

  private handleAllWaypointsCleared(): void {
    if (this.sceneId === '1_7') {
      // 1_7 waits for Horus -> Witness micro-scene timer to conclude
      return;
    }
    this.flightCompleted = true;
    this.callbacks.onChapterProgressEvent({ type: 'flight_complete' });
  }

  private triggerCheckpointFlash(): void {
    this.checkpointFlash =
      this.language === 'ru'
        ? 'Возврат к последнему чекпоинту главы'
        : 'Returned to last checkpoint';
    this.flashTimer = 2.2;
  }

  private emitHud(force: boolean): void {
    if (!force && (this.paused || this.mode !== 'flight' || this.elapsed - this.lastHudEmit < 0.1)) {
      return;
    }
    this.lastHudEmit = this.elapsed;

    const activeWp = this.layout.waypoints[this.waypointIdx];
    const headingDeg = (((-this.kinematics.yaw * 180) / Math.PI) % 360 + 360) % 360;
    const nearAnomaly =
      this.sceneId === '1_3' && activeWp?.kind === 'anomaly' && dist3(this.kinematics.pos, activeWp.pos) < 55;
    const nearPortal =
      (this.sceneId === '1_3' && this.portalActive) ||
      (this.sceneId === '1_5' && activeWp?.kind === 'portal');

    let waypointDistanceM: number | undefined;
    let waypointBearingDeg: number | undefined;
    if (activeWp) {
      const dx = activeWp.pos.x - this.kinematics.pos.x;
      const dz = activeWp.pos.z - this.kinematics.pos.z;
      waypointDistanceM = Math.round(dist3(this.kinematics.pos, activeWp.pos));
      const worldAngle = Math.atan2(-dx, -dz);
      let rel = ((worldAngle - this.kinematics.yaw) * 180) / Math.PI;
      while (rel > 180) rel -= 360;
      while (rel < -180) rel += 360;
      waypointBearingDeg = Math.round(-rel);
    }

    let bossManeuverHint: string | undefined;
    let bossTargetOk: boolean | undefined;
    let bossBreathingText: string | null = null;
    let bossPhaseRemainingSec: number | undefined;
    let bossTelegraph: HudFlightState['bossTelegraph'] = null;
    let bossWeakPointsRemaining: number | undefined;
    let bossWeakPointsTotal: number | undefined;
    let bossTargetLabel: string | null = null;
    let bossCatapultReady = false;

    if (this.sceneId === '1_7') {
      const s = this.setBossState;
      const isActiveCombat = s.phase < 3 || !s.crownBroken;
      let wpTotal = 0;
      let wpRemaining = 0;
      for (let i = 0; i < s.weakPoints.length; i++) {
        const w = s.weakPoints[i];
        if (w.phase !== s.phase) continue;
        wpTotal++;
        if (!w.broken) wpRemaining++;
      }
      bossWeakPointsTotal = wpTotal;
      bossWeakPointsRemaining = wpRemaining;
      bossCatapultReady = isInsidePhase2Pillar(this.kinematics.pos);

      if (s.breathingRemainingSec > 0) {
        bossTargetOk = true;
        bossBreathingText =
          s.pendingNextPhase === 2
            ? this.language === 'ru'
              ? 'Нижние разломы пробиты · Взлетай на катапультах к плечам Сета (Фаза II)'
              : 'Lower fissures breached · Launch up the Foot Catapults to Set’s shoulders (Phase II)'
            : this.language === 'ru'
              ? 'Плечи Сета рушатся · Корона на лбу открыта для пробития (Фаза III)'
              : 'Shoulders fractured · Crown slit exposed atop Set’s head (Phase III)';
      }

      if (isActiveCombat) {
        const nearestWp = findNearestActiveWeakPoint(this.kinematics.pos, s);
        if (nearestWp.weakPoint) {
          const wp = nearestWp.weakPoint;
          bossTargetLabel = this.language === 'ru' ? wp.labelRu : wp.labelEn;
          const dx = wp.pos.x - this.kinematics.pos.x;
          const dz = wp.pos.z - this.kinematics.pos.z;
          waypointDistanceM = Math.round(nearestWp.dist);
          const worldAngle = Math.atan2(-dx, -dz);
          let rel = ((worldAngle - this.kinematics.yaw) * 180) / Math.PI;
          while (rel > 180) rel -= 360;
          while (rel < -180) rel += 360;
          waypointBearingDeg = Math.round(-rel);
        }

        const speedReady = this.kinematics.speed >= SET_MIN_ATTACK_SPEED;
        bossTargetOk = speedReady && !s.antiStallWarning;
        if (s.antiStallWarning) {
          bossManeuverHint =
            this.language === 'ru'
              ? `СЛИШКОМ МЕДЛЕННО (${Math.round(this.kinematics.speed)} < ${SET_MIN_ATTACK_SPEED} м/с) — уходи на скорости!`
              : `TOO SLOW NEAR SET (${Math.round(this.kinematics.speed)} < ${SET_MIN_ATTACK_SPEED} m/s) — build speed!`;
        } else if (bossCatapultReady) {
          bossManeuverHint =
            this.language === 'ru'
              ? `Катапульта несёт наверх! Цель: ${bossTargetLabel ?? ''} (${waypointDistanceM ?? 0}м)`
              : `Catapult launching upward! Target: ${bossTargetLabel ?? ''} (${waypointDistanceM ?? 0}m)`;
        } else if (s.phase === 2 || s.phase === 3) {
          // Guide hint subtly toward nearest foot catapult if far below target elevation
          const nearestPad = SET_CATAPULT_PADS[0];
          const minYNeeded = s.phase === 3 ? 330 : 250;
          bossManeuverHint =
            this.kinematics.pos.y < minYNeeded && (waypointDistanceM ?? 999) > 180
              ? this.language === 'ru'
                ? `Взлетай через катапульты у ног Сета (${Math.round(Math.hypot(nearestPad.pos.x - this.kinematics.pos.x, nearestPad.pos.z - this.kinematics.pos.z))}м+) → ${bossTargetLabel ?? ''}`
                : `Ride the Foot Catapults near Set’s legs → ${bossTargetLabel ?? ''}`
              : this.language === 'ru'
                ? `Атакуй на скорости ≥${SET_MIN_ATTACK_SPEED}: ${bossTargetLabel ?? ''} (${waypointDistanceM ?? 0}м)`
                : `Strike at speed ≥${SET_MIN_ATTACK_SPEED}: ${bossTargetLabel ?? ''} (${waypointDistanceM ?? 0}m)`;
        } else {
          bossManeuverHint =
            this.language === 'ru'
              ? `Разбей ${bossTargetLabel ?? ''} на скорости ≥${SET_MIN_ATTACK_SPEED} (${waypointDistanceM ?? 0}м)`
              : `Pierce ${bossTargetLabel ?? ''} at ≥${SET_MIN_ATTACK_SPEED} (${waypointDistanceM ?? 0}m)`;
        }

        // Priority Telegraph Banner (pure imagery, zero QTE button prompts)
        const activeArm = s.activeArmSide === 'left' ? s.leftArm : s.rightArm;
        let hasActiveSpear = false;
        for (let i = 0; i < s.sandSpears.length; i++) {
          const sp = s.sandSpears[i];
          if (sp.stage === 'telegraph' || sp.stage === 'flying') {
            hasActiveSpear = true;
            break;
          }
        }
        if (activeArm.stage === 'telegraph' || activeArm.stage === 'sweep') {
          const isHigh = activeArm.altitudeBand === 'high';
          bossTelegraph = {
            active: true,
            progress: activeArm.stage === 'sweep' ? 1 : Math.min(1, activeArm.timer / Math.max(0.1, activeArm.duration)),
            direction: activeArm.side === 'left' ? 'arm_left' : 'arm_right',
            label:
              activeArm.side === 'left'
                ? this.language === 'ru'
                  ? isHigh
                    ? 'Лапа сметает сверху — нырни ниже'
                    : 'Лапа сметает слева — уйди вверх'
                  : isHigh
                    ? 'High claw sweeps — dive lower'
                    : 'Left claw sweeps — climb clear'
                : this.language === 'ru'
                  ? isHigh
                    ? 'Лапа сметает сверху — нырни ниже'
                    : 'Лапа сметает справа — уйди вверх'
                  : isHigh
                    ? 'High claw sweeps — dive lower'
                    : 'Right claw sweeps — climb clear',
          };
        } else if (hasActiveSpear) {
          bossTelegraph = {
            active: true,
            progress: 0.75,
            direction: 'spears',
            label:
              this.language === 'ru'
                ? 'Песчаные копья — уйди в сторону'
                : 'Sand spears — bank clear',
          };
        } else if (s.shockwaveStage === 'telegraph' || s.shockwaveStage === 'expanding') {
          bossTelegraph = {
            active: true,
            progress: s.shockwaveStage === 'expanding' ? 1 : Math.min(1, s.shockwaveTimer / 2.6),
            direction: 'radial_ring',
            label:
              this.language === 'ru'
                ? 'Волна от шага — за скалу, в штиль'
                : 'Shockwave — slip behind a mesa',
          };
        }
      } else {
        bossTargetOk = !s.steadinessWarning;
        bossManeuverHint = s.horusWingPromptReady
          ? undefined
          : this.language === 'ru'
            ? `Корона пала · ровные рули (±12°) ${SET_PHASE3_EARNED_CALM_SEC.toFixed(1)} сек`
            : `Crown shattered · steady controls (±12°) for ${SET_PHASE3_EARNED_CALM_SEC.toFixed(1)}s`;
      }
    }

    const rollDeg = Math.round((this.kinematics.roll * 180) / Math.PI);
    const pitchDeg = Math.round((this.kinematics.pitch * 180) / Math.PI);

    this.callbacks.onHudUpdate({
      sceneId: this.sceneId,
      altitude: Math.round(this.kinematics.pos.y),
      speed: Math.round(this.kinematics.speed),
      headingDeg: Math.round(headingDeg),
      windStrength: Math.round(Math.hypot(this.layout.windVec.x, this.layout.windVec.z)),
      rudderAngleDeg: Math.round((this.kinematics.rudderAngle * 180) / Math.PI),
      wingAngleDeg: Math.round((this.kinematics.wingAngle * 180) / Math.PI),
      checkpointIndex: Math.min(this.waypointIdx, this.layout.waypoints.length),
      totalCheckpoints: this.layout.waypoints.length,
      subMissionIndex: Math.min(Math.floor(this.waypointIdx / 2) + 1, 3),
      subMissionTotal: 3,
      taskLabel: activeWp
        ? this.language === 'ru'
          ? activeWp.labelRu
          : activeWp.labelEn
        : this.language === 'ru'
          ? 'Маршрут завершён'
          : 'Course complete',
      taskDetail: '',
      modelCardNote: this.modelCardNote,
      activeDialogue: this.activeDialogue,
      checkpointFlash: this.checkpointFlash,
      bossPhase: this.bossPhase,
      bossName: this.sceneId === '1_7' ? (this.language === 'ru' ? 'СЕТ' : 'SET') : null,
      bossSilenceWindow:
        this.sceneId === '1_7' && this.bossPhase === 3 && this.setBossState.crownBroken,
      inThermal: this.inThermal,
      nearAnomaly,
      nearPortal,
      offTrailWarning: this.sceneId === '1_5' && Math.abs(this.kinematics.pos.x) > 48,
      hostileAlert: this.sceneId === '1_6',
      canAdvanceScene: this.flightCompleted,
      flightRunId: this.flightRunId,
      cursorAimEnabled: this.cursorAimEnabled,
      waypointDistanceM,
      waypointBearingDeg,
      setStillnessWarning: this.setStillnessWarning,
      bossWaveIndex: this.sceneId === '1_7' ? this.setBossState.waveIndex : undefined,
      bossWaveTotal: this.sceneId === '1_7' ? this.setBossState.waveCount : undefined,
      bossPhaseRemainingSec,
      bossManeuverHint,
      bossTargetOk,
      bossBreathingText,
      bossActiveFace: this.sceneId === '1_7' && this.setBossState.phase === 1 ? this.setBossState.activeFace : null,
      bossWeakPointsRemaining,
      bossWeakPointsTotal,
      bossTargetLabel,
      bossNearMissFlash: this.sceneId === '1_7' ? this.setBossState.nearMissFlashTimer > 0 : false,
      bossAntiStallWarning: this.sceneId === '1_7' ? this.setBossState.antiStallWarning : false,
      bossCatapultReady: this.sceneId === '1_7' ? bossCatapultReady : false,
      bossCrownExposed:
        this.sceneId === '1_7' ? this.setBossState.phase === 3 && !this.setBossState.crownBroken : false,
      bossFaceStatus:
        this.sceneId === '1_7' && !this.part1Finale?.active
          ? {
              eyes: { hits: this.setBossState.faces.eyes.hits, extinguished: this.setBossState.faces.eyes.extinguished },
              nostrils: { hits: this.setBossState.faces.nostrils.hits, extinguished: this.setBossState.faces.nostrils.extinguished },
              mouth: { hits: this.setBossState.faces.mouth.hits, extinguished: this.setBossState.faces.mouth.extinguished },
            }
          : undefined,
      bossTelegraph,
      bossPillarActive: this.sceneId === '1_7' ? this.setBossState.pillarActive : false,
      bossSteadinessSec: this.sceneId === '1_7' ? this.setBossState.steadinessSec : undefined,
      bossSteadinessOk: this.sceneId === '1_7' ? !this.setBossState.steadinessWarning : undefined,
      bossRollDeg: rollDeg,
      bossPitchDeg: pitchDeg,
      bossHorusPromptReady: this.sceneId === '1_7' ? this.setBossState.horusWingPromptReady : false,
      bossSafeInNiche:
        this.sceneId === '1_7' &&
        !this.part1Finale?.active &&
        !this.setBossState.crownBroken &&
        isInsideMesaSkimZone(this.kinematics.pos, this.setBossState.ridges) &&
        this.kinematics.speed >= SET_MIN_ATTACK_SPEED,
      bossFailureReason: this.sceneId === '1_7' ? this.setFailureReason : null,
      finale: this.part1Finale?.active
        ? {
            active: true,
            shot: this.part1Finale.shot,
            subtitleText: this.finaleSubtitleText,
            memoryFlashStrength:
              this.part1Finale.memoryFlashTimer > 0
                ? Math.sin((this.part1Finale.memoryFlashTimer / 1.4) * Math.PI)
                : 0,
            canSkip: isFinaleShotSkippable(this.part1Finale),
            holdSkipProgress: this.part1Finale.holdSkipProgress,
            titleVisible: this.part1Finale.titleVisible,
            showAdvanceButton: this.part1Finale.canAdvanceVisible,
            clayInspected: this.part1Finale.inspectedClayImprint,
            starsInspected: this.part1Finale.inspectedStarryNile,
            inspectingTarget: this.part1Finale.inspectTargetInRange,
          }
        : null,
    });
  }

  private renderFrame(): void {
    const applyTransientShake =
      this.mode === 'flight' &&
      !this.part1Finale?.active &&
      this.shakeTrauma > 0.005 &&
      !(this.bossPhase === 3 && this.sceneId === '1_7' && this.setBossState.crownBroken);

    if (applyTransientShake) {
      _preShakePos.copy(this.camera.position);
      _preShakeQuat.copy(this.camera.quaternion);
      const t2 = this.shakeTrauma * this.shakeTrauma;
      const mag = t2 * (this.hitstopTimer > 0 ? 0.34 : 0.24);
      this.camera.position.x += Math.sin(this.elapsed * 47.0) * mag;
      this.camera.position.y = Math.max(
        2.2,
        this.camera.position.y + Math.cos(this.elapsed * 41.0) * mag * 0.8
      );
      this.camera.rotateZ(Math.sin(this.elapsed * 31.0) * t2 * 0.018);
    }

    const useComposer =
      this.composer &&
      !this.isSoftwareGl &&
      (this.quality === 'high' || this.quality === 'cinematic');

    if (useComposer && this.composer) {
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }

    if (applyTransientShake) {
      this.camera.position.copy(_preShakePos);
      this.camera.quaternion.copy(_preShakeQuat);
    }
  }

  public dispose(): void {
    this.disposed = true;
    if (this.isSoftwareGl) {
      clearTimeout(this.frameId);
    } else {
      cancelAnimationFrame(this.frameId);
    }
    cancelAnimationFrame(this.resizeRafId);
    this.resizeRafId = 0;

    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleBlur);
    this.renderer.domElement.removeEventListener('pointerdown', this.handlePointerDown);
    this.renderer.domElement.removeEventListener('pointermove', this.handlePointerMove);
    this.renderer.domElement.removeEventListener('pointerup', this.handlePointerUp);
    this.renderer.domElement.removeEventListener('contextmenu', this.handleContextMenu);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.handleContextLost);
    this.controls.removeEventListener('start', this.handleOrbitStart);
    this.controls.removeEventListener('end', this.handleOrbitEnd);
    this.controls.dispose();

    this.keysHeld.clear();
    this.mouseButtonsHeld.clear();
    this.glider.dispose();
    this.contactShadowGeo.dispose();
    this.contactShadowMat.dispose();
    this.contactShadowTex.dispose();
    this.nature.dispose();
    this.arch.dispose();
    this.entities.dispose();
    this.mats.dispose();
    this.scene.clear();
    this.scene.environment = null;
    this.envTarget.dispose();
    this.bloomPass?.dispose();
    this.vignettePass?.dispose();
    this.composer?.dispose();
    this.renderer.renderLists.dispose();
    this.renderer.dispose();
    disposeSharedKtx2Loader();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
