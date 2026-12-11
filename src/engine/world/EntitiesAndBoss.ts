import * as THREE from 'three';
import { ChapterMissionLayout, HazardEntity, Vec3 } from '../../game/flightPhysics';
import { Part1FinaleState } from '../../game/part1FinaleLogic';
import { SetBossState, SetPhase1Maneuver } from '../../game/setBossLogic';
import { DifficultyLevel, SceneId } from '../../types/game';
import { ProceduralMaterialSet } from './materials';
import { buildSetStormBoss, SetStormBossHandle } from './SetStormBoss';

export interface EntitiesAndBossHandle {
  root: THREE.Group;
  prewarmSetBoss: () => { root: THREE.Group; witnessGroup: THREE.Group } | null;
  configureForScene: (
    sceneId: SceneId,
    layout: ChapterMissionLayout,
    portalActive: boolean,
    difficulty: DifficultyLevel
  ) => void;
  triggerBossBurst: (x: number, y: number, z: number, count?: number, speedScale?: number) => void;
  update: (
    time: number,
    dt: number,
    sceneId: SceneId,
    activeWaypointIdx: number,
    bossPhase: 0 | 1 | 2 | 3,
    witnessVisible: boolean,
    gliderPos: Vec3,
    bossWaveIdx?: number,
    phase1Maneuver?: SetPhase1Maneuver,
    bossState?: SetBossState,
    finaleState?: Part1FinaleState | null
  ) => {
    hazards: HazardEntity[];
  };
  dispose: () => void;
}

const _dummy = new THREE.Object3D();

/**
 * Heat-Haze Mirage Shader (NEVER cylindrical solid walls!):
 * Soft vertical distortion bands rising upward with feathered edges so thermals are felt by
 * air shimmer + spiraling dust motes + circling birds.
 */
const HEAT_HAZE_VERTEX = /* glsl */ `
  uniform float uTime;
  varying vec2 vUv;
  varying vec3 vNormalWorld;
  varying vec3 vViewDir;
  void main() {
    vUv = uv;
    vec3 p = position;
    float ripple = sin(uv.y * 14.0 - uTime * 3.8 + uv.x * 6.28318) * 0.45;
    p.x += ripple * smoothstep(0.0, 0.25, uv.y);
    p.z += cos(uv.y * 10.0 - uTime * 3.1) * 0.35;
    vec4 wp = modelMatrix * vec4(p, 1.0);
    vNormalWorld = normalize(mat3(modelMatrix) * normal);
    vViewDir = normalize(cameraPosition - wp.xyz);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const HEAT_HAZE_FRAGMENT = /* glsl */ `
  uniform float uTime;
  uniform vec3 uColor;
  uniform float uOpacity;
  varying vec2 vUv;
  varying vec3 vNormalWorld;
  varying vec3 vViewDir;
  void main() {
    float edgeX = smoothstep(0.0, 0.32, vUv.x) * smoothstep(1.0, 0.68, vUv.x);
    float edgeY = smoothstep(0.0, 0.22, vUv.y) * smoothstep(1.0, 0.68, vUv.y);
    float wave1 = sin(vUv.y * 22.0 - uTime * 4.2 + vUv.x * 9.0) * 0.5 + 0.5;
    float wave2 = sin(vUv.y * 13.0 - uTime * 2.6 - vUv.x * 6.0) * 0.5 + 0.5;
    float mirage = pow(clamp(wave1 * 0.6 + wave2 * 0.4, 0.0, 1.0), 1.8);
    float facing = smoothstep(0.05, 0.65, abs(dot(normalize(vNormalWorld), normalize(vViewDir))));
    float alpha = edgeX * edgeY * mirage * facing * uOpacity;
    if (alpha < 0.008) discard;
    gl_FragColor = vec4(uColor, alpha);
  }
`;

/**
 * Chapter 3 S5 Vertical Shadow Anomaly Shader:
 * Standing tattered-edge dark shadow silhouette (no glow, no glass, no purple aura).
 */
const ANOMALY_SHADOW_VERTEX = /* glsl */ `
  uniform float uTime;
  varying vec2 vUv;
  void main() {
    vUv = uv;
    vec3 p = position;
    float sway = sin(uv.y * 5.0 - uTime * 1.7) * 0.22 * smoothstep(0.0, 0.5, uv.y);
    p.x += sway;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
  }
`;

const ANOMALY_SHADOW_FRAGMENT = /* glsl */ `
  uniform float uTime;
  varying vec2 vUv;

  float hash2(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
  }
  float noise2(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash2(i), hash2(i + vec2(1.0, 0.0)), f.x),
      mix(hash2(i + vec2(0.0, 1.0)), hash2(i + vec2(1.0, 1.0)), f.x),
      f.y
    );
  }
  float fbm(vec2 p) {
    float v = 0.0;
    float a = 0.5;
    for (int i = 0; i < 4; i++) {
      v += a * noise2(p);
      p = p * 2.1 + vec2(1.9, 3.7);
      a *= 0.5;
    }
    return v;
  }

  void main() {
    vec2 uv = vUv;
    float centerDist = abs(uv.x - 0.5) * 2.0;
    float n = fbm(vec2(uv.x * 6.5, uv.y * 10.5 - uTime * 0.55));
    // Slender hooded head/shoulder silhouette tapering to tattered hem wisps
    float widthProfile = mix(0.28, 0.72, smoothstep(0.10, 0.62, uv.y)) *
                         mix(1.0, 0.42, smoothstep(0.74, 0.96, uv.y));
    float shred = smoothstep(widthProfile, widthProfile * 0.34, centerDist + (n - 0.45) * 0.46);
    float verticalFade = smoothstep(0.02, 0.16, uv.y) * smoothstep(0.99, 0.88, uv.y);
    float alpha = shred * verticalFade * 0.95;
    if (alpha < 0.05) discard;
    vec3 voidBlack = mix(vec3(0.03, 0.025, 0.038), vec3(0.08, 0.075, 0.092), n * 0.3);
    gl_FragColor = vec4(voidBlack, alpha);
  }
`;

export function buildEntitiesAndBoss(mats: ProceduralMaterialSet): EntitiesAndBossHandle {
  const root = new THREE.Group();
  root.name = 'EntitiesAndBoss';

  const geometries: THREE.BufferGeometry[] = [];
  const localMaterials: THREE.Material[] = [];

  // Flat matte sighting markers (stepped collars, swallowtail pennants, solar crest)
  const sightingPostGeo = new THREE.CylinderGeometry(0.11, 0.16, 7.6, 8);
  const sightingCollarGeo = new THREE.CylinderGeometry(0.26, 0.38, 0.55, 8);
  const pennantShape = new THREE.Shape();
  pennantShape.moveTo(-1.6, 0.55);
  pennantShape.lineTo(1.6, 0.34);
  pennantShape.lineTo(1.05, 0);
  pennantShape.lineTo(1.6, -0.34);
  pennantShape.lineTo(-1.6, -0.55);
  pennantShape.closePath();
  const sightingBannerGeo = new THREE.ShapeGeometry(pennantShape, 4);
  const sightingArcGeo = new THREE.TorusGeometry(5.6, 0.14, 6, 28, Math.PI * 1.15);
  const sightingCrestGeo = new THREE.TorusGeometry(0.85, 0.11, 6, 16);
  const sightingBossGeo = new THREE.SphereGeometry(0.38, 8, 6);
  const hazePlaneGeo = new THREE.PlaneGeometry(14, 42, 6, 14);
  geometries.push(
    sightingPostGeo,
    sightingCollarGeo,
    sightingBannerGeo,
    sightingArcGeo,
    sightingCrestGeo,
    sightingBossGeo,
    hazePlaneGeo
  );

  const activeSightingMat = new THREE.MeshStandardMaterial({
    color: 0xd1b37c,
    roughness: 0.78,
    metalness: 0.12,
    side: THREE.DoubleSide,
  });
  const activePennantMat = new THREE.MeshStandardMaterial({
    color: 0xe3d6b8,
    roughness: 0.88,
    metalness: 0.0,
    side: THREE.DoubleSide,
  });
  const mutedSightingMat = new THREE.MeshStandardMaterial({
    color: 0x6b675c,
    roughness: 0.86,
    metalness: 0.06,
    transparent: true,
    opacity: 0.36,
    side: THREE.DoubleSide,
  });
  localMaterials.push(activeSightingMat, activePennantMat, mutedSightingMat);

  const thermalHazeUniforms = {
    uTime: { value: 0 },
    uColor: { value: new THREE.Color(0xd5b581) },
    uOpacity: { value: 0.14 },
  };
  const thermalHazeMat = new THREE.ShaderMaterial({
    uniforms: thermalHazeUniforms,
    vertexShader: HEAT_HAZE_VERTEX,
    fragmentShader: HEAT_HAZE_FRAGMENT,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const avoidHazeUniforms = {
    uTime: { value: 0 },
    uColor: { value: new THREE.Color(0xc47d4a) },
    uOpacity: { value: 0.19 },
  };
  const avoidHazeMat = new THREE.ShaderMaterial({
    uniforms: avoidHazeUniforms,
    vertexShader: HEAT_HAZE_VERTEX,
    fragmentShader: HEAT_HAZE_FRAGMENT,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  localMaterials.push(thermalHazeMat, avoidHazeMat);

  // 1. Dynamic waypoint & thermal containers
  const waypointsGroup = new THREE.Group();
  const thermalsGroup = new THREE.Group();
  root.add(waypointsGroup, thermalsGroup);

  let waypointGroups: {
    group: THREE.Group;
    meshes: THREE.Mesh[];
    pennants: THREE.Mesh[];
  }[] = [];

  interface ActiveThermalData {
    x: number;
    y: number;
    z: number;
    radius: number;
    height: number;
    avoid: boolean;
    group: THREE.Group;
  }
  let activeThermals: ActiveThermalData[] = [];

  // Spiraling thermal dust motes + circling thermal birds (InstancedMesh — zero GC)
  const spiralDustGeo = new THREE.OctahedronGeometry(0.2, 0);
  geometries.push(spiralDustGeo);
  const spiralDustMat = new THREE.MeshStandardMaterial({
    color: 0xcab087,
    roughness: 0.92,
    transparent: true,
    opacity: 0.56,
  });
  localMaterials.push(spiralDustMat);
  const MAX_THERMAL_DUST = 120;
  const thermalDustInst = new THREE.InstancedMesh(spiralDustGeo, spiralDustMat, MAX_THERMAL_DUST);
  thermalDustInst.frustumCulled = false;
  thermalDustInst.count = 0;
  root.add(thermalDustInst);

  // Sculpted 3D gull-camber soaring raptor silhouette (body keel + arched inner/outer wings + fanned tail)
  const thermalBirdGeo = new THREE.BufferGeometry();
  thermalBirdGeo.setAttribute(
    'position',
    new THREE.BufferAttribute(
      new Float32Array([
        // Keel spine + head beak (+Z forward, -Z tail)
        0, 0.04, 0.62,   // 0: beak tip
        -0.14, 0.05, 0.2, // 1: left shoulder
        0.14, 0.05, 0.2,  // 2: right shoulder
        0, -0.04, -0.18,  // 3: torso keel
        -0.38, 0.02, -0.68, // 4: left tail fan corner
        0.38, 0.02, -0.68,  // 5: right tail fan corner
        // Left & right cambered wing mid-joints and swept tips
        -0.82, 0.22, 0.08,  // 6: left elbow
        -1.75, 0.08, -0.26, // 7: left pinion tip
        -0.72, 0.15, -0.22, // 8: left trailing elbow
        0.82, 0.22, 0.08,   // 9: right elbow
        1.75, 0.08, -0.26,  // 10: right pinion tip
        0.72, 0.15, -0.22,  // 11: right trailing elbow
      ]),
      3
    )
  );
  thermalBirdGeo.setIndex([
    0, 1, 2,
    1, 3, 2,
    3, 4, 5,
    1, 6, 8,
    1, 8, 3,
    6, 7, 8,
    2, 11, 9,
    2, 3, 11,
    9, 10, 11,
  ]);
  thermalBirdGeo.computeVertexNormals();
  geometries.push(thermalBirdGeo);
  const thermalBirdMat = new THREE.MeshStandardMaterial({
    color: 0x3b2c20,
    roughness: 0.72,
    side: THREE.DoubleSide,
  });
  localMaterials.push(thermalBirdMat);
  const MAX_THERMAL_BIRDS = 12;
  const thermalBirdInst = new THREE.InstancedMesh(thermalBirdGeo, thermalBirdMat, MAX_THERMAL_BIRDS);
  thermalBirdInst.frustumCulled = false;
  thermalBirdInst.count = 0;
  root.add(thermalBirdInst);

  // 2. Vertical Tattered Shadow Anomaly (Chapter 1_3 S5: zero glow, zero glass, zero ground shadow)
  const anomalyGroup = new THREE.Group();
  const anomalyPlaneGeo = new THREE.PlaneGeometry(6.2, 34, 8, 22);
  const anomalyRingGeo = new THREE.TorusGeometry(4.2, 0.36, 6, 22);
  anomalyRingGeo.rotateX(Math.PI / 2);
  const anomalyShardGeo = new THREE.OctahedronGeometry(0.48, 0);
  anomalyShardGeo.scale(0.58, 1.95, 0.42);
  geometries.push(anomalyPlaneGeo, anomalyRingGeo, anomalyShardGeo);
  const anomalyUniforms = {
    uTime: { value: 0 },
  };
  const anomalyMat = new THREE.ShaderMaterial({
    uniforms: anomalyUniforms,
    vertexShader: ANOMALY_SHADOW_VERTEX,
    fragmentShader: ANOMALY_SHADOW_FRAGMENT,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const anomalyObsidianMat = new THREE.MeshStandardMaterial({
    color: 0x16141a,
    roughness: 0.94,
    metalness: 0.04,
  });
  localMaterials.push(anomalyMat, anomalyObsidianMat);

  const anomalyBlade1 = new THREE.Mesh(anomalyPlaneGeo, anomalyMat);
  const anomalyBlade2 = new THREE.Mesh(anomalyPlaneGeo, anomalyMat);
  anomalyBlade2.rotation.y = Math.PI / 2;
  const anomalyBlade3 = new THREE.Mesh(anomalyPlaneGeo, anomalyMat);
  anomalyBlade3.rotation.y = Math.PI / 4;
  anomalyBlade3.scale.set(0.84, 1.04, 1);

  const anomalyRing = new THREE.Mesh(anomalyRingGeo, anomalyObsidianMat);
  anomalyRing.position.y = -15.5;

  const anomalySplinters = new THREE.Group();
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const rad = 3.2 + (i % 2) * 1.15;
    const shard = new THREE.Mesh(anomalyShardGeo, anomalyObsidianMat);
    shard.position.set(Math.cos(a) * rad, -9 + i * 3.6, Math.sin(a) * rad);
    shard.rotation.set(i * 0.6, a, i * 0.4);
    anomalySplinters.add(shard);
  }

  anomalyGroup.add(anomalyBlade1, anomalyBlade2, anomalyBlade3, anomalyRing, anomalySplinters);
  anomalyGroup.visible = false;
  root.add(anomalyGroup);

  // 3. Nile Water-Glass Portal (Chapter 1_3 / 1_5 — carved stone bezel, winged-sun lintel & slate water film)
  const portalGroup = new THREE.Group();
  const portalFrameGeo = new THREE.TorusGeometry(10.5, 0.55, 12, 36);
  const portalOuterBezelGeo = new THREE.TorusGeometry(11.6, 0.42, 8, 36);
  const portalGlassGeo = new THREE.CircleGeometry(10.1, 36);
  const portalPilasterGeo = new THREE.BoxGeometry(2.1, 22.5, 2.2);
  const portalSillGeo = new THREE.BoxGeometry(26, 1.8, 3.4);
  const portalLintelGeo = new THREE.BoxGeometry(25.5, 2.2, 2.8);
  const portalSunWingShape = new THREE.Shape();
  portalSunWingShape.moveTo(0, 0);
  portalSunWingShape.quadraticCurveTo(4.2, 1.4, 9.6, 0.3);
  portalSunWingShape.lineTo(8.2, -1.0);
  portalSunWingShape.quadraticCurveTo(3.8, -0.4, 0, -0.8);
  portalSunWingShape.closePath();
  const portalSunWingGeo = new THREE.ExtrudeGeometry(portalSunWingShape, {
    depth: 0.45,
    bevelEnabled: true,
    bevelSize: 0.08,
    bevelThickness: 0.08,
    bevelSegments: 1,
  });
  portalSunWingGeo.translate(0, 0, -0.22);
  const portalSunBossGeo = new THREE.CylinderGeometry(1.15, 1.15, 0.65, 16);
  portalSunBossGeo.rotateX(Math.PI / 2);

  const portalGlassMat = new THREE.MeshStandardMaterial({
    color: 0x5c8999,
    roughness: 0.46,
    metalness: 0.1,
    transparent: true,
    opacity: 0.62,
    side: THREE.DoubleSide,
  });
  geometries.push(
    portalFrameGeo,
    portalOuterBezelGeo,
    portalGlassGeo,
    portalPilasterGeo,
    portalSillGeo,
    portalLintelGeo,
    portalSunWingGeo,
    portalSunBossGeo
  );
  localMaterials.push(portalGlassMat);

  const portalFrame = new THREE.Mesh(portalFrameGeo, mats.bronze);
  const portalOuterBezel = new THREE.Mesh(portalOuterBezelGeo, mats.limestone);
  const portalGlass = new THREE.Mesh(portalGlassGeo, portalGlassMat);
  const portalPilasterL = new THREE.Mesh(portalPilasterGeo, mats.limestoneDark);
  portalPilasterL.position.set(-11.4, -0.4, 0);
  const portalPilasterR = new THREE.Mesh(portalPilasterGeo, mats.limestoneDark);
  portalPilasterR.position.set(11.4, -0.4, 0);
  const portalSill = new THREE.Mesh(portalSillGeo, mats.limestoneDark);
  portalSill.position.set(0, -11.4, 0);
  const portalLintel = new THREE.Mesh(portalLintelGeo, mats.limestone);
  portalLintel.position.set(0, 11.4, 0);
  const portalWingL = new THREE.Mesh(portalSunWingGeo, mats.bronze);
  portalWingL.position.set(-1.1, 11.6, 1.45);
  portalWingL.scale.x = -1;
  const portalWingR = new THREE.Mesh(portalSunWingGeo, mats.bronze);
  portalWingR.position.set(1.1, 11.6, 1.45);
  const portalSunBoss = new THREE.Mesh(portalSunBossGeo, mats.bronze);
  portalSunBoss.position.set(0, 11.5, 1.5);

  portalGroup.add(
    portalFrame,
    portalOuterBezel,
    portalGlass,
    portalPilasterL,
    portalPilasterR,
    portalSill,
    portalLintel,
    portalWingL,
    portalWingR,
    portalSunBoss
  );
  portalGroup.visible = false;
  root.add(portalGroup);

  // 4. Book of the Dead Pseudo-Era Setpieces (Chapter 1_5)
  // Bloom Budget Slot #2: ONLY mats.starGold on trailTube is emissive!
  const duatGroup = new THREE.Group();
  duatGroup.visible = false;
  root.add(duatGroup);

  const barqueMat = new THREE.MeshStandardMaterial({
    color: 0xb08a4c,
    roughness: 0.56,
    metalness: 0.45,
  });
  localMaterials.push(barqueMat);

  const barque = new THREE.Group();
  barque.position.set(0, 48, -210);
  const barqueHullGeo = new THREE.TorusGeometry(18, 1.45, 10, 28, Math.PI);
  const barqueKeelGeo = new THREE.BoxGeometry(31, 1.3, 6.2);
  const barqueStemGeo = new THREE.CylinderGeometry(0.45, 1.15, 9.5, 8);
  const barqueLotusGeo = new THREE.ConeGeometry(1.85, 3.6, 8);
  const barqueCanopyPillarGeo = new THREE.CylinderGeometry(0.32, 0.42, 11.5, 8);
  const barqueCanopyRoofGeo = new THREE.BoxGeometry(11.5, 1.1, 7.6);
  const barqueSunGeo = new THREE.SphereGeometry(6.8, 22, 16);
  const barqueUraeusGeo = new THREE.ConeGeometry(0.95, 3.4, 6);
  const barqueOarShaftGeo = new THREE.CylinderGeometry(0.22, 0.25, 14, 6);
  const barqueOarBladeGeo = new THREE.BoxGeometry(1.4, 4.2, 0.25);
  geometries.push(
    barqueHullGeo,
    barqueKeelGeo,
    barqueStemGeo,
    barqueLotusGeo,
    barqueCanopyPillarGeo,
    barqueCanopyRoofGeo,
    barqueSunGeo,
    barqueUraeusGeo,
    barqueOarShaftGeo,
    barqueOarBladeGeo
  );

  const barqueHull = new THREE.Mesh(barqueHullGeo, barqueMat);
  barqueHull.rotation.z = Math.PI;
  const barqueDeck = new THREE.Mesh(barqueKeelGeo, mats.sycamoreDark);
  barqueDeck.position.y = -2.2;
  const prowStem = new THREE.Mesh(barqueStemGeo, barqueMat);
  prowStem.position.set(-19.5, 4.2, 0);
  prowStem.rotation.z = 0.22;
  const prowLotus = new THREE.Mesh(barqueLotusGeo, mats.bronze);
  prowLotus.position.set(-20.4, 9.2, 0);
  const sternStem = new THREE.Mesh(barqueStemGeo, barqueMat);
  sternStem.position.set(19.5, 4.2, 0);
  sternStem.rotation.z = -0.22;
  const sternLotus = new THREE.Mesh(barqueLotusGeo, mats.bronze);
  sternLotus.position.set(20.4, 9.2, 0);

  for (const px of [-4.8, 4.8]) {
    for (const pz of [-2.8, 2.8]) {
      const pillar = new THREE.Mesh(barqueCanopyPillarGeo, mats.bronze);
      pillar.position.set(px, 3.6, pz);
      barque.add(pillar);
    }
  }
  const canopyRoof = new THREE.Mesh(barqueCanopyRoofGeo, barqueMat);
  canopyRoof.position.set(0, 9.6, 0);
  const barqueSun = new THREE.Mesh(barqueSunGeo, barqueMat);
  barqueSun.position.set(0, 4.2, 0);
  const uraeus = new THREE.Mesh(barqueUraeusGeo, mats.bronze);
  uraeus.position.set(0, 4.8, 7.1);
  uraeus.rotation.x = 0.35;

  for (const side of [-1, 1]) {
    const oarPivot = new THREE.Group();
    oarPivot.position.set(14.5, -0.5, side * 3.4);
    oarPivot.rotation.set(side * 0.28, 0, -0.68);
    const oarShaft = new THREE.Mesh(barqueOarShaftGeo, mats.sycamore);
    oarShaft.position.y = -4.5;
    const oarBlade = new THREE.Mesh(barqueOarBladeGeo, barqueMat);
    oarBlade.position.y = -11.5;
    oarPivot.add(oarShaft, oarBlade);
    barque.add(oarPivot);
  }
  barque.add(barqueHull, barqueDeck, prowStem, prowLotus, sternStem, sternLotus, canopyRoof, barqueSun, uraeus);
  duatGroup.add(barque);

  const deityMat = new THREE.MeshStandardMaterial({
    color: 0x162447,
    roughness: 0.88,
    transparent: true,
    opacity: 0.86,
  });
  const deityEyeMat = new THREE.MeshStandardMaterial({
    color: 0xdcc488,
    roughness: 0.65,
    metalness: 0.25,
  });
  const deityTorsoGeo = new THREE.CylinderGeometry(4.2, 5.4, 44, 8);
  const deityShoulderGeo = new THREE.BoxGeometry(13.5, 4.6, 7.6);
  const deityCollarGeo = new THREE.CylinderGeometry(5.6, 6.2, 2.2, 10);
  const deityHeadGeo = new THREE.SphereGeometry(3.4, 10, 8);
  const deityCrownGeo = new THREE.ConeGeometry(3.2, 14, 6);
  const deityJackalEarGeo = new THREE.ConeGeometry(1.15, 7.5, 4);
  const deityForearmGeo = new THREE.CylinderGeometry(1.15, 1.35, 9.5, 6);
  const deityStaffGeo = new THREE.CylinderGeometry(0.42, 0.42, 46, 6);
  const deityAnkhRingGeo = new THREE.TorusGeometry(1.9, 0.42, 6, 14);
  const deityEyeGeo = new THREE.OctahedronGeometry(1.35, 0);
  geometries.push(
    deityTorsoGeo,
    deityShoulderGeo,
    deityCollarGeo,
    deityHeadGeo,
    deityCrownGeo,
    deityJackalEarGeo,
    deityForearmGeo,
    deityStaffGeo,
    deityAnkhRingGeo,
    deityEyeGeo
  );
  localMaterials.push(deityMat, deityEyeMat);

  const DEITY_COUNT = 6;
  const deityTorsoInst = new THREE.InstancedMesh(deityTorsoGeo, deityMat, DEITY_COUNT);
  const deityShoulderInst = new THREE.InstancedMesh(deityShoulderGeo, deityMat, DEITY_COUNT);
  const deityCollarInst = new THREE.InstancedMesh(deityCollarGeo, deityEyeMat, DEITY_COUNT);
  const deityHeadInst = new THREE.InstancedMesh(deityHeadGeo, deityMat, DEITY_COUNT);
  const deityStaffInst = new THREE.InstancedMesh(deityStaffGeo, deityEyeMat, DEITY_COUNT);
  const deityAnkhInst = new THREE.InstancedMesh(deityAnkhRingGeo, deityEyeMat, DEITY_COUNT);

  for (let i = 0; i < DEITY_COUNT; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    const isJackalGuard = i % 2 === 1;
    const dx = side * 68;
    const dy = 10;
    const dz = 60 - Math.floor(i / 2) * 85;

    _dummy.rotation.set(0, 0, 0);
    _dummy.scale.set(1, 1, 1);

    _dummy.position.set(dx, dy + 22, dz);
    _dummy.updateMatrix();
    deityTorsoInst.setMatrixAt(i, _dummy.matrix);

    _dummy.position.set(dx, dy + 41.5, dz);
    _dummy.updateMatrix();
    deityShoulderInst.setMatrixAt(i, _dummy.matrix);

    _dummy.position.set(dx, dy + 43.8, dz);
    _dummy.updateMatrix();
    deityCollarInst.setMatrixAt(i, _dummy.matrix);

    _dummy.position.set(dx, dy + 48, dz);
    _dummy.updateMatrix();
    deityHeadInst.setMatrixAt(i, _dummy.matrix);

    _dummy.position.set(dx - side * 7.2, dy + 24, dz + 3.6);
    _dummy.updateMatrix();
    deityStaffInst.setMatrixAt(i, _dummy.matrix);

    _dummy.position.set(dx - side * 7.2, dy + 48.2, dz + 3.6);
    _dummy.updateMatrix();
    deityAnkhInst.setMatrixAt(i, _dummy.matrix);

    const deityAccent = new THREE.Group();
    deityAccent.position.set(dx, dy, dz);
    if (isJackalGuard) {
      const earL = new THREE.Mesh(deityJackalEarGeo, deityMat);
      earL.position.set(-1.9, 54.5, 0);
      earL.rotation.z = 0.08;
      const earR = new THREE.Mesh(deityJackalEarGeo, deityMat);
      earR.position.set(1.9, 54.5, 0);
      earR.rotation.z = -0.08;
      deityAccent.add(earL, earR);
    } else {
      const crown = new THREE.Mesh(deityCrownGeo, deityMat);
      crown.position.y = 56.5;
      deityAccent.add(crown);
    }
    const forearmL = new THREE.Mesh(deityForearmGeo, deityMat);
    forearmL.position.set(-2.5, 36.5, 4.2);
    forearmL.rotation.z = -0.95;
    const forearmR = new THREE.Mesh(deityForearmGeo, deityMat);
    forearmR.position.set(2.5, 36.5, 4.2);
    forearmR.rotation.z = 0.95;
    const eyeL = new THREE.Mesh(deityEyeGeo, deityEyeMat);
    eyeL.position.set(-side * 1.4, 48.3, 3.2);
    const eyeR = new THREE.Mesh(deityEyeGeo, deityEyeMat);
    eyeR.position.set(-side * 3.1, 48.3, 2.2);

    deityAccent.add(forearmL, forearmR, eyeL, eyeR);
    duatGroup.add(deityAccent);
  }
  [
    deityTorsoInst,
    deityShoulderInst,
    deityCollarInst,
    deityHeadInst,
    deityStaffInst,
    deityAnkhInst,
  ].forEach((inst) => {
    inst.instanceMatrix.needsUpdate = true;
    inst.computeBoundingSphere();
    duatGroup.add(inst);
  });

  // Starry Trail curve connecting waypoints in 1_5 (Canon Bloom Slot #2)
  const trailPoints = [
    new THREE.Vector3(0, 28, 105),
    new THREE.Vector3(18, 32, 45),
    new THREE.Vector3(-16, 36, -15),
    new THREE.Vector3(8, 34, -80),
    new THREE.Vector3(0, 30, -145),
  ];
  const trailCurve = new THREE.CatmullRomCurve3(trailPoints);
  const trailTubeGeo = new THREE.TubeGeometry(trailCurve, 64, 0.55, 8, false);
  geometries.push(trailTubeGeo);
  const trailTube = new THREE.Mesh(trailTubeGeo, mats.starGold);
  duatGroup.add(trailTube);

  // 5. Memphis Air Factions (Chapter 1_6)
  const memphisFactionsGroup = new THREE.Group();
  memphisFactionsGroup.visible = false;
  root.add(memphisFactionsGroup);

  const ibisMat = new THREE.MeshStandardMaterial({ color: 0xebe3d3, roughness: 0.72 });
  const ibisDarkMat = new THREE.MeshStandardMaterial({ color: 0x1e1d22, roughness: 0.74 });
  const ibisBodyGeo = new THREE.SphereGeometry(0.32, 10, 8);
  ibisBodyGeo.scale(0.85, 0.72, 1.9);
  const ibisNeckCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.08, -0.52),
    new THREE.Vector3(0, 0.24, -0.82),
    new THREE.Vector3(0, 0.34, -1.06),
  ]);
  const ibisNeckGeo = new THREE.TubeGeometry(ibisNeckCurve, 8, 0.08, 6, false);
  const ibisHeadGeo = new THREE.SphereGeometry(0.14, 8, 6);
  const ibisBeakCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.34, -1.14),
    new THREE.Vector3(0, 0.26, -1.48),
    new THREE.Vector3(0, 0.06, -1.72),
  ]);
  const ibisBeakGeo = new THREE.TubeGeometry(ibisBeakCurve, 8, 0.032, 5, false);
  const ibisTailGeo = new THREE.ConeGeometry(0.24, 0.65, 5);
  ibisTailGeo.rotateX(Math.PI / 2);

  const ibisWingShape = new THREE.Shape();
  ibisWingShape.moveTo(0, 0.24);
  ibisWingShape.quadraticCurveTo(0.85, 0.38, 1.78, 0.04);
  ibisWingShape.lineTo(1.62, -0.26);
  ibisWingShape.quadraticCurveTo(0.72, -0.22, 0, -0.24);
  ibisWingShape.closePath();
  const ibisWingGeo = new THREE.ShapeGeometry(ibisWingShape, 8);
  ibisWingGeo.rotateX(-Math.PI / 2);

  geometries.push(ibisBodyGeo, ibisNeckGeo, ibisHeadGeo, ibisBeakGeo, ibisTailGeo, ibisWingGeo);
  localMaterials.push(ibisMat, ibisDarkMat);

  const ibisGroup = new THREE.Group();
  const ibises: { root: THREE.Group; lWing: THREE.Mesh; rWing: THREE.Mesh; offset: Vec3 }[] = [];
  for (let i = 0; i < 5; i++) {
    const bird = new THREE.Group();
    const body = new THREE.Mesh(ibisBodyGeo, ibisMat);
    const neck = new THREE.Mesh(ibisNeckGeo, ibisDarkMat);
    const head = new THREE.Mesh(ibisHeadGeo, ibisDarkMat);
    head.position.set(0, 0.34, -1.08);
    const beak = new THREE.Mesh(ibisBeakGeo, ibisDarkMat);
    const tail = new THREE.Mesh(ibisTailGeo, ibisDarkMat);
    tail.position.set(0, 0.02, 0.72);
    const lw = new THREE.Mesh(ibisWingGeo, ibisMat);
    lw.scale.x = -1;
    const rw = new THREE.Mesh(ibisWingGeo, ibisMat);
    bird.add(body, neck, head, beak, tail, lw, rw);
    ibisGroup.add(bird);
    ibises.push({
      root: bird,
      lWing: lw,
      rWing: rw,
      offset: { x: (i - 2) * 3.2, y: Math.abs(i - 2) * 1.1, z: -Math.abs(i - 2) * 2.5 },
    });
  }
  memphisFactionsGroup.add(ibisGroup);

  const neutralWatcherPositions: Vec3[] = [
    { x: -24, y: 6, z: 45 },
    { x: 24, y: 6, z: -15 },
    { x: -24, y: 6, z: -75 },
  ];
  const watcherMat = new THREE.MeshStandardMaterial({ color: 0xe6decb, roughness: 0.78 });
  const priestPlinthGeo = new THREE.BoxGeometry(1.75, 0.45, 1.75);
  const priestRobeGeo = new THREE.CylinderGeometry(0.42, 0.78, 2.7, 10);
  const priestShawlGeo = new THREE.CylinderGeometry(0.54, 0.62, 0.95, 10);
  const priestHeadGeo = new THREE.SphereGeometry(0.36, 10, 8);
  const priestNemesGeo = new THREE.ConeGeometry(0.52, 0.85, 6);
  const priestStaffGeo = new THREE.CylinderGeometry(0.045, 0.055, 3.6, 6);
  geometries.push(
    priestPlinthGeo,
    priestRobeGeo,
    priestShawlGeo,
    priestHeadGeo,
    priestNemesGeo,
    priestStaffGeo
  );
  localMaterials.push(watcherMat);

  for (let pi = 0; pi < neutralWatcherPositions.length; pi++) {
    const p = neutralWatcherPositions[pi];
    const priest = new THREE.Group();
    priest.position.set(p.x, 2.5, p.z);
    priest.rotation.y = p.x < 0 ? 0.55 : -0.55;
    const plinth = new THREE.Mesh(priestPlinthGeo, mats.limestoneDark);
    plinth.position.y = 0.22;
    const robe = new THREE.Mesh(priestRobeGeo, watcherMat);
    robe.position.y = 1.65;
    const shawl = new THREE.Mesh(priestShawlGeo, mats.linenSail);
    shawl.position.set(0.06, 2.55, 0);
    shawl.rotation.z = -0.18;
    const head = new THREE.Mesh(priestHeadGeo, mats.sycamore);
    head.position.y = 3.35;
    const nemes = new THREE.Mesh(priestNemesGeo, watcherMat);
    nemes.position.set(0, 3.35, -0.06);
    const staff = new THREE.Mesh(priestStaffGeo, mats.sycamoreDark);
    staff.position.set(0.72, 1.9, 0.2);
    priest.add(plinth, robe, shawl, head, nemes, staff);
    memphisFactionsGroup.add(priest);
  }

  // Hostile Spear-Arrows (fluted bronze broadhead, coiled rope wraps, fletching & grapple barb)
  const arrowMat = new THREE.MeshStandardMaterial({
    color: 0x8f3924,
    roughness: 0.7,
    metalness: 0.35,
  });
  const ropeMat = new THREE.MeshStandardMaterial({
    color: 0x9c7b4d,
    roughness: 0.9,
    transparent: true,
    opacity: 0.65,
  });
  const shaftGeo = new THREE.CylinderGeometry(0.13, 0.14, 4.6, 6);
  const arrowheadGeo = new THREE.ConeGeometry(0.42, 1.15, 4);
  const ferruleGeo = new THREE.CylinderGeometry(0.2, 0.16, 0.45, 8);
  const fletchGeo = new THREE.PlaneGeometry(0.72, 1.15);
  const ropeCoilGeo = new THREE.TorusGeometry(0.22, 0.05, 5, 10);
  ropeCoilGeo.rotateX(Math.PI / 2);
  const ropeGeo = new THREE.CylinderGeometry(0.055, 0.055, 18, 5);
  const grappleGeo = new THREE.OctahedronGeometry(0.32, 0);
  geometries.push(
    shaftGeo,
    arrowheadGeo,
    ferruleGeo,
    fletchGeo,
    ropeCoilGeo,
    ropeGeo,
    grappleGeo
  );
  localMaterials.push(arrowMat, ropeMat);

  const arrowArcMat = new THREE.MeshBasicMaterial({
    color: 0xd9a86c,
    transparent: true,
    opacity: 0.34,
    depthWrite: false,
  });
  localMaterials.push(arrowArcMat);

  const hostileArrows: { mesh: THREE.Group; base: Vec3; speed: number; phase: number }[] = [];
  for (let i = 0; i < 6; i++) {
    const base = {
      x: (i % 2 === 0 ? -18 : 18) + (i - 2.5) * 3,
      y: 8,
      z: 55 - i * 32,
    };
    const arrow = new THREE.Group();
    const shaft = new THREE.Mesh(shaftGeo, arrowMat);
    const head = new THREE.Mesh(arrowheadGeo, mats.bronze);
    head.position.y = 2.75;
    const ferrule = new THREE.Mesh(ferruleGeo, mats.bronze);
    ferrule.position.y = 2.1;
    const fletchA = new THREE.Mesh(fletchGeo, mats.linenSail);
    fletchA.position.y = -1.55;
    const fletchB = new THREE.Mesh(fletchGeo, mats.linenSail);
    fletchB.position.y = -1.55;
    fletchB.rotation.y = Math.PI / 2;
    const coil1 = new THREE.Mesh(ropeCoilGeo, ropeMat);
    coil1.position.y = -2.0;
    const coil2 = new THREE.Mesh(ropeCoilGeo, ropeMat);
    coil2.position.y = -2.18;
    const rope = new THREE.Mesh(ropeGeo, ropeMat);
    rope.position.y = -11.2;
    const grapple = new THREE.Mesh(grappleGeo, mats.bronze);
    grapple.position.y = -20.2;
    arrow.add(shaft, head, ferrule, fletchA, fletchB, coil1, coil2, rope, grapple);
    memphisFactionsGroup.add(arrow);

    // Pre-drawn trajectory arc so rope-arrow flight paths are readable in advance across the noon sky
    const arcCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(base.x - 2.4, 2, base.z),
      new THREE.Vector3(base.x, 38, base.z),
      new THREE.Vector3(base.x + 2.4, 2, base.z),
    ]);
    const arcGeo = new THREE.TubeGeometry(arcCurve, 20, 0.14, 5, false);
    geometries.push(arcGeo);
    const arcMesh = new THREE.Mesh(arcGeo, arrowArcMat);
    memphisFactionsGroup.add(arcMesh);

    hostileArrows.push({
      mesh: arrow,
      base,
      speed: 22 + (i % 3) * 5,
      phase: i * 1.1,
    });
  }

  // Pre-allocated reusable hazard descriptors for Chapter 1_6 (zero per-frame GC allocation)
  const neutralWatcherHazards: HazardEntity[] = neutralWatcherPositions.map((p, idx) => ({
    id: `neutral_${idx}`,
    pos: p,
    vel: { x: 0, y: 0, z: 0 },
    radius: 10,
    kind: 'neutral_watcher',
  }));
  const hostileArrowHazards: HazardEntity[] = hostileArrows.map((a, idx) => ({
    id: `spear_${idx}`,
    pos: { x: a.base.x, y: a.base.y, z: a.base.z },
    vel: { x: 0, y: 0, z: 0 },
    radius: 6.5,
    kind: 'hostile_spear',
  }));

  // 6. Boss SET Volumetric Sandstorm Colossus + Horus Wing-Sign + Falcon Witness (lazily built on first 1_7 entry)
  let setBoss: SetStormBossHandle | null = null;
  const ensureSetBoss = (): SetStormBossHandle => {
    if (!setBoss) {
      setBoss = buildSetStormBoss();
      setBoss.root.visible = false;
      setBoss.witnessGroup.visible = false;
      root.add(setBoss.root, setBoss.witnessGroup);
    }
    return setBoss;
  };

  let currentDiff: DifficultyLevel = 'adept';
  let activeLiftThermals: typeof activeThermals = [];
  let lastAppliedWaypointIdx = -2;
  const reusableHazards: HazardEntity[] = [];

  return {
    root,
    prewarmSetBoss: () => {
      const boss = ensureSetBoss();
      return { root: boss.root, witnessGroup: boss.witnessGroup };
    },
    configureForScene: (sceneId, layout, portalActive, difficulty) => {
      currentDiff = difficulty;

      while (waypointsGroup.children.length > 0) {
        waypointsGroup.remove(waypointsGroup.children[0]);
      }
      while (thermalsGroup.children.length > 0) {
        thermalsGroup.remove(thermalsGroup.children[0]);
      }
      waypointGroups = [];
      activeThermals = [];
      lastAppliedWaypointIdx = -2;

      // Thermals via heat-haze distortion ribbons + spiral dust motes + circling birds (ZERO cylinder walls)
      if (sceneId !== '1_7') {
        for (const t of layout.thermals) {
          const tg = new THREE.Group();
          tg.position.set(t.pos.x, t.pos.y + t.height * 0.42, t.pos.z);
          const hazeMat = t.avoid ? avoidHazeMat : thermalHazeMat;
          for (let p = 0; p < 3; p++) {
            const ribbon = new THREE.Mesh(hazePlaneGeo, hazeMat);
            ribbon.rotation.y = (p * Math.PI) / 3;
            ribbon.scale.set(t.radius / 7.5, t.height / 42, 1);
            tg.add(ribbon);
          }
          // In Chapter 1_4 (living delta), lift thermals are visibly signed by taller warm brazier smoke plumes
          if (sceneId === '1_4' && !t.avoid) {
            const smokePlume = new THREE.Mesh(hazePlaneGeo, thermalHazeMat);
            smokePlume.scale.set(t.radius / 11, (t.height * 1.4) / 42, 1);
            smokePlume.position.y = t.height * 0.16;
            tg.add(smokePlume);
          }
          thermalsGroup.add(tg);
          activeThermals.push({
            x: t.pos.x,
            y: t.pos.y,
            z: t.pos.z,
            radius: t.radius,
            height: t.height,
            avoid: Boolean(t.avoid),
            group: tg,
          });
        }
      }

      thermalDustInst.count = activeThermals.length > 0 ? Math.min(MAX_THERMAL_DUST, activeThermals.length * 28) : 0;
      activeLiftThermals = activeThermals.filter((t) => !t.avoid);
      thermalBirdInst.count =
        sceneId !== '1_5' && activeLiftThermals.length > 0
          ? Math.min(MAX_THERMAL_BIRDS, activeLiftThermals.length * 3)
          : 0;
      if (activeThermals.length > 0) {
        for (let i = 0; i < thermalDustInst.count; i++) {
          const t = activeThermals[i % activeThermals.length];
          _dummy.position.set(t.x, t.y + t.height * 0.5, t.z);
          _dummy.rotation.set(0, 0, 0);
          _dummy.scale.setScalar(1);
          _dummy.updateMatrix();
          thermalDustInst.setMatrixAt(i, _dummy.matrix);
        }
        thermalDustInst.instanceMatrix.needsUpdate = true;
        thermalDustInst.computeBoundingSphere();
        if (thermalDustInst.boundingSphere) {
          thermalDustInst.boundingSphere.radius += 36;
        }
        thermalDustInst.frustumCulled = true;

        if (thermalBirdInst.count > 0 && activeLiftThermals.length > 0) {
          for (let i = 0; i < thermalBirdInst.count; i++) {
            const t = activeLiftThermals[i % activeLiftThermals.length];
            _dummy.position.set(t.x, t.y + t.height * 0.65, t.z);
            _dummy.rotation.set(0, 0, 0);
            _dummy.scale.setScalar(1);
            _dummy.updateMatrix();
            thermalBirdInst.setMatrixAt(i, _dummy.matrix);
          }
          thermalBirdInst.instanceMatrix.needsUpdate = true;
          thermalBirdInst.computeBoundingSphere();
          if (thermalBirdInst.boundingSphere) {
            thermalBirdInst.boundingSphere.radius += 28;
          }
          thermalBirdInst.frustumCulled = true;
        }
      }

      // Flat Matte Horizon Sighting Markers (stepped collars, swallowtail pennants & solar crest)
      for (const wp of layout.waypoints) {
        const wg = new THREE.Group();
        wg.position.set(wp.pos.x, wp.pos.y, wp.pos.z);

        const postL = new THREE.Mesh(sightingPostGeo, activeSightingMat);
        postL.position.set(-5.6, -2.5, 0);
        const postR = new THREE.Mesh(sightingPostGeo, activeSightingMat);
        postR.position.set(5.6, -2.5, 0);

        const collarL = new THREE.Mesh(sightingCollarGeo, activeSightingMat);
        collarL.position.set(-5.6, -6.1, 0);
        const collarR = new THREE.Mesh(sightingCollarGeo, activeSightingMat);
        collarR.position.set(5.6, -6.1, 0);

        const pennantL = new THREE.Mesh(sightingBannerGeo, activePennantMat);
        pennantL.position.set(-4.0, 0.8, 0);
        const pennantR = new THREE.Mesh(sightingBannerGeo, activePennantMat);
        pennantR.position.set(4.0, 0.8, 0);
        pennantR.scale.x = -1;

        const arch = new THREE.Mesh(sightingArcGeo, activeSightingMat);
        arch.rotation.z = -Math.PI * 0.075;

        const crest = new THREE.Mesh(sightingCrestGeo, activeSightingMat);
        crest.position.set(0, 6.45, 0);
        const boss = new THREE.Mesh(sightingBossGeo, activeSightingMat);
        boss.position.set(0, 6.45, 0);

        wg.add(postL, postR, collarL, collarR, pennantL, pennantR, arch, crest, boss);

        if (wp.kind === 'anomaly' || wp.kind === 'portal') {
          wg.visible = false;
        }
        waypointsGroup.add(wg);
        waypointGroups.push({
          group: wg,
          meshes: [postL, postR, collarL, collarR, arch, crest, boss],
          pennants: [pennantL, pennantR],
        });
      }

      // Anomaly in 1_3
      const anomalyWp = layout.waypoints.find((w) => w.kind === 'anomaly');
      anomalyGroup.visible = sceneId === '1_3' && Boolean(anomalyWp);
      if (anomalyWp) {
        anomalyGroup.position.set(anomalyWp.pos.x, anomalyWp.pos.y, anomalyWp.pos.z);
      }

      // Nile Portal
      portalGroup.visible = (sceneId === '1_3' && portalActive) || sceneId === '1_5';
      portalGroup.position.set(0, 28, sceneId === '1_3' ? 20 : 105);

      duatGroup.visible = sceneId === '1_5';
      memphisFactionsGroup.visible = sceneId === '1_6';
      waypointsGroup.visible = sceneId !== '1_7';
      if (sceneId === '1_7') {
        const boss = ensureSetBoss();
        boss.root.visible = true;
        boss.witnessGroup.visible = false;
      } else if (setBoss) {
        setBoss.root.visible = false;
        setBoss.witnessGroup.visible = false;
      }
    },

    update: (
      time,
      dt,
      sceneId,
      activeWaypointIdx,
      bossPhase,
      witnessVisible,
      gliderPos,
      _bossWaveIdx = 1,
      _phase1Maneuver = 'hug_low',
      bossState,
      finaleState
    ) => {
      reusableHazards.length = 0;
      const diffScale = currentDiff === 'pilgrim' ? 0.75 : currentDiff === 'master' ? 1.3 : 1.0;

      // Animate heat-haze ribbons & spiraling thermal dust/birds
      thermalHazeUniforms.uTime.value = time;
      avoidHazeUniforms.uTime.value = time;
      if (activeThermals.length > 0) {
        for (let i = 0; i < activeThermals.length; i++) {
          activeThermals[i].group.rotation.y = time * 0.25 + i;
        }
        for (let i = 0; i < thermalDustInst.count; i++) {
          const t = activeThermals[i % activeThermals.length];
          const phase = ((time * 0.36 + i * 0.137) % 1.0);
          const ang = time * 1.45 + i * 1.9 + phase * 6.28;
          const r = t.radius * (t.avoid ? 0.85 : 0.35 + phase * 0.55);
          _dummy.position.set(
            t.x + Math.cos(ang) * r,
            t.y + phase * t.height,
            t.z + Math.sin(ang) * r
          );
          _dummy.rotation.set(time + i, ang, 0);
          _dummy.scale.setScalar(0.65 + Math.sin(phase * Math.PI) * 0.75);
          _dummy.updateMatrix();
          thermalDustInst.setMatrixAt(i, _dummy.matrix);
        }
        thermalDustInst.instanceMatrix.needsUpdate = true;

        if (thermalBirdInst.count > 0 && activeLiftThermals.length > 0) {
          for (let i = 0; i < thermalBirdInst.count; i++) {
            const t = activeLiftThermals[i % activeLiftThermals.length];
            const ang = time * 0.55 + i * 2.1;
            const r = t.radius * 0.72;
            _dummy.position.set(
              t.x + Math.cos(ang) * r,
              t.y + t.height * 0.65 + Math.sin(time * 1.3 + i) * 3.0,
              t.z + Math.sin(ang) * r
            );
            _dummy.rotation.set(0, -ang, 0.25);
            _dummy.scale.setScalar(0.95);
            _dummy.updateMatrix();
            thermalBirdInst.setMatrixAt(i, _dummy.matrix);
          }
          thermalBirdInst.instanceMatrix.needsUpdate = true;
        }
      }

      // Sighting marker state & gentle wind flutter on pennants (skip when hidden, e.g. 1_7)
      if (waypointsGroup.visible) {
        const waypointChanged = activeWaypointIdx !== lastAppliedWaypointIdx;
        if (waypointChanged) {
          lastAppliedWaypointIdx = activeWaypointIdx;
        }
        for (let i = 0; i < waypointGroups.length; i++) {
          const wg = waypointGroups[i];
          if (waypointChanged) {
            const isActive = i === activeWaypointIdx;
            const mat = isActive ? activeSightingMat : mutedSightingMat;
            const pMat = isActive ? activePennantMat : mutedSightingMat;
            wg.group.scale.setScalar(isActive ? 1.0 : i < activeWaypointIdx ? 0.75 : 0.88);
            for (let m = 0; m < wg.meshes.length; m++) wg.meshes[m].material = mat;
            for (let p = 0; p < wg.pennants.length; p++) wg.pennants[p].material = pMat;
          }
          for (let p = 0; p < wg.pennants.length; p++) {
            wg.pennants[p].rotation.y = Math.sin(time * 4.5 + i + p) * 0.22;
          }
        }
      }

      // Tattered shadow anomaly gentle hover + orbiting obsidian splinters
      if (anomalyGroup.visible) {
        anomalyUniforms.uTime.value = time;
        anomalyGroup.rotation.y = Math.sin(time * 0.55) * 0.18;
        anomalySplinters.rotation.y = time * 0.42;
      }

      // Portal subtle frame turn
      if (portalGroup.visible) {
        portalFrame.rotation.z = time * 0.35;
      }

      // Chapter 1_5 Star Trail pulses to steady musical rhythm (~112 BPM); stutters off-beat when off course
      if (sceneId === '1_5') {
        const offCourse = Math.abs(gliderPos.x) > 48;
        const beat = offCourse
          ? 0.3 + 0.55 * Math.abs(Math.sin(time * 13.7) * Math.cos(time * 7.1))
          : 0.55 + 0.45 * Math.pow(0.5 + 0.5 * Math.sin(time * (112 / 60) * Math.PI * 2), 2.2);
        mats.starGold.emissiveIntensity = 0.65 + beat * 0.95;
        barque.position.y = 48 + Math.sin(time * 0.8) * 1.1;
        barque.rotation.z = Math.sin(time * 0.55) * 0.032;
      }

      // Chapter 1_6 Memphis factions (zero per-frame hazard allocation)
      if (sceneId === '1_6') {
        const leadZ = Math.max(-135, gliderPos.z - 22);
        const leadX = Math.sin(leadZ * 0.03) * 18;
        ibisGroup.position.set(leadX, Math.max(26, gliderPos.y + 2), leadZ);
        for (let idx = 0; idx < ibises.length; idx++) {
          const b = ibises[idx];
          b.root.position.set(
            b.offset.x,
            b.offset.y + Math.sin(time * 4.2 + idx) * 0.35,
            b.offset.z
          );
          b.root.rotation.z = Math.sin(time * 1.9 + idx) * 0.14;
          b.lWing.rotation.z = Math.sin(time * 9 + idx) * 0.45;
          b.rWing.rotation.z = -Math.sin(time * 9 + idx - 0.25) * 0.45;
        }

        for (let idx = 0; idx < neutralWatcherHazards.length; idx++) {
          reusableHazards.push(neutralWatcherHazards[idx]);
        }

        for (let idx = 0; idx < hostileArrows.length; idx++) {
          const a = hostileArrows[idx];
          const cycle = (time * a.speed * diffScale * 0.05 + a.phase) % 1;
          const y = 3 + Math.sin(cycle * Math.PI) * 34;
          const ax = a.base.x + Math.sin(time + idx) * 2.5;
          a.mesh.position.set(ax, y, a.base.z);
          const hz = hostileArrowHazards[idx];
          hz.pos.x = ax;
          hz.pos.y = y;
          hz.pos.z = a.base.z;
          reusableHazards.push(hz);
        }
      }

      // Chapter 1_7 Volumetric Set Sandstorm Boss & Part 1 Finale
      if (sceneId === '1_7') {
        const boss = ensureSetBoss();
        const isReturnFlight = Boolean(finaleState?.active && finaleState.shot === 'return_shelf');
        boss.root.visible = !isReturnFlight;
        portalGroup.visible = isReturnFlight;
        if (isReturnFlight) {
          portalGroup.position.set(0, 28, 20);
          boss.witnessGroup.visible = false;
        } else {
          const setHazards = boss.update(
            time,
            dt,
            bossPhase,
            witnessVisible,
            gliderPos,
            currentDiff,
            bossState,
            finaleState
          );
          for (let i = 0; i < setHazards.length; i++) {
            reusableHazards.push(setHazards[i]);
          }
        }
      } else if (setBoss) {
        setBoss.witnessGroup.visible = false;
      }

      return { hazards: reusableHazards };
    },

    triggerBossBurst: (x, y, z, count, speedScale) => {
      setBoss?.triggerBurst(x, y, z, count, speedScale);
    },

    dispose: () => {
      thermalDustInst.dispose();
      thermalBirdInst.dispose();
      deityTorsoInst.dispose();
      deityShoulderInst.dispose();
      deityCollarInst.dispose();
      deityHeadInst.dispose();
      deityStaffInst.dispose();
      deityAnkhInst.dispose();
      geometries.forEach((g) => g.dispose());
      localMaterials.forEach((m) => m.dispose());
      geometries.length = 0;
      localMaterials.length = 0;
      waypointGroups.length = 0;
      activeThermals.length = 0;
      activeLiftThermals.length = 0;
      reusableHazards.length = 0;
      neutralWatcherHazards.length = 0;
      hostileArrowHazards.length = 0;
      hostileArrows.length = 0;
      ibises.length = 0;
      setBoss?.dispose();
    },
  };
}
