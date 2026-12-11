import * as THREE from 'three';
import { HazardEntity, Vec3 } from '../../game/flightPhysics';
import {
  getRidgeLeewardFrame,
  SET_ARENA_CENTER,
  SET_ARENA_RADIUS,
  SET_CATAPULT_PADS,
  SET_COLOSSUS_POS,
  SET_MOUTH_ORIGIN,
  SET_PHASE2_PILLAR_POS,
  SET_ROCK_RIDGES,
  SET_SLIT_ANTI_BUG_MARGIN,
  SetBossState,
} from '../../game/setBossLogic';
import {
  FINALE_CLAY_INSPECT_POS,
  FINALE_STAR_INSPECT_POS,
  Part1FinaleState,
} from '../../game/part1FinaleLogic';
import { DifficultyLevel } from '../../types/game';
import {
  buildSetColossusSculpture,
  buildStormVortexAtmosphere,
  createSetBossMaterials,
  createSetPbrTexturePack,
} from './setColossusVisuals';

export interface SetStormBossHandle {
  root: THREE.Group;
  witnessGroup: THREE.Group;
  triggerBurst: (x: number, y: number, z: number, count?: number, speedScale?: number) => void;
  update: (
    time: number,
    dt: number,
    bossPhase: 0 | 1 | 2 | 3,
    witnessVisible: boolean,
    gliderPos: Vec3,
    difficulty: DifficultyLevel,
    bossState?: SetBossState,
    finaleState?: Part1FinaleState | null
  ) => HazardEntity[];
  dispose: () => void;
}

// Updraft & Mirage Shaders (Colossus PBR/Rim/Plasma shaders live in ./setColossusVisuals)

const UPDRAFT_VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vNormalWorld;
  varying vec3 vViewDir;
  void main() {
    vUv = uv;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vNormalWorld = normalize(mat3(modelMatrix) * normal);
    vViewDir = normalize(cameraPosition - wp.xyz);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const UPDRAFT_FRAGMENT_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uFreeze;
  uniform float uOpacity;
  uniform vec3 uColorA;
  uniform vec3 uColorB;
  varying vec2 vUv;
  varying vec3 vNormalWorld;
  varying vec3 vViewDir;

  void main() {
    float t = uTime * (1.0 - uFreeze);
    float theta = vUv.x * 6.2831853;
    float spiral1 = sin(theta * 4.0 - vUv.y * 22.0 + t * 4.0) * 0.5 + 0.5;
    float spiral2 = sin(theta * 3.0 + vUv.y * 14.0 - t * 2.6) * 0.5 + 0.5;
    float ribbons = pow(clamp(spiral1 * 0.65 + spiral2 * 0.45, 0.0, 1.0), 1.9);

    float ndotv = abs(dot(normalize(vNormalWorld), normalize(vViewDir)));
    float softWall = smoothstep(0.06, 0.68, ndotv);
    float yFade = smoothstep(0.02, 0.14, vUv.y) * smoothstep(0.99, 0.72, vUv.y);

    vec3 col = mix(uColorA, uColorB, ribbons);
    float alpha = clamp((0.10 + ribbons * 0.36) * softWall * yFade * uOpacity, 0.0, 0.55);
    if (alpha < 0.01) discard;
    gl_FragColor = vec4(col, alpha);
  }
`;

const STORM_WALL_FRAGMENT_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uFreeze;
  varying vec2 vUv;
  void main() {
    float t = uTime * (1.0 - uFreeze);
    float theta = vUv.x * 24.0;
    float band1 = sin(theta + vUv.y * 16.0 - t * 1.4) * 0.5 + 0.5;
    float band2 = cos(theta * 1.7 - vUv.y * 11.0 + t * 0.9) * 0.5 + 0.5;
    float wisp = band1 * 0.6 + band2 * 0.4;
    float yFade = smoothstep(0.0, 0.14, vUv.y) * smoothstep(1.0, 0.58, vUv.y);
    vec3 col = mix(vec3(0.46, 0.21, 0.08), vec3(0.84, 0.47, 0.18), wisp);
    float alpha = clamp((0.16 + wisp * 0.24) * yFade, 0.0, 0.44);
    if (alpha < 0.02) discard;
    gl_FragColor = vec4(col, alpha);
  }
`;

const MIRAGE_HAZE_FRAGMENT_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uOpacity;
  varying vec2 vUv;
  varying vec3 vNormalWorld;
  varying vec3 vViewDir;

  void main() {
    float ripple = sin(vUv.x * 26.0 + uTime * 7.5 + sin(vUv.y * 14.0 - uTime * 4.2)) * 0.5 + 0.5;
    float edgeFadeX = smoothstep(0.0, 0.16, vUv.x) * smoothstep(1.0, 0.84, vUv.x);
    float edgeFadeY = smoothstep(0.0, 0.22, vUv.y) * smoothstep(1.0, 0.78, vUv.y);
    float fresnel = 1.0 - abs(dot(normalize(vNormalWorld), normalize(vViewDir)));
    float shimmer = pow(ripple, 2.2) * (0.35 + fresnel * 0.65);
    float alpha = clamp(shimmer * edgeFadeX * edgeFadeY * uOpacity, 0.0, 0.22);
    if (alpha < 0.012) discard;
    vec3 col = mix(vec3(0.86, 0.63, 0.36), vec3(0.98, 0.85, 0.64), ripple);
    gl_FragColor = vec4(col, alpha);
  }
`;

function createRockMesaGeometry(length: number, height: number, thickness: number): THREE.BufferGeometry {
  const geo = new THREE.BoxGeometry(length, height, thickness, 18, 10, 4);
  geo.translate(0, height * 0.5 - 2, 0);
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const cDeep = new THREE.Color(0x43190b);
  const cMid = new THREE.Color(0x883c1c);
  const cCrest = new THREE.Color(0xb86232);
  const tmp = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);

    const nx = x / Math.max(1, length * 0.5); // -1..1 along length
    const ny = Math.max(0, Math.min(1, (y + 2) / height)); // 0..1 base to crest
    const nz = z / Math.max(1, thickness * 0.5); // -1..1 windward/leeward

    // Flared talus scree apron at foot, undercut wind flutes mid-wall, tabular cap rim at crest
    const talusFlare = ny < 0.28 ? (1 - ny / 0.28) * 0.34 : 0;
    const capRim = ny > 0.88 ? 0.08 : 0;
    const undercut = ny > 0.32 && ny < 0.86 ? -Math.sin(((ny - 0.32) / 0.54) * Math.PI) * 0.14 : 0;
    const endTaper = 1.0 - Math.pow(Math.abs(nx), 2.1) * (0.28 + ny * 0.38) + talusFlare * 0.4;
    const strataStep = 0.86 + 0.14 * Math.sin(ny * 26.0 + nx * 3.5);
    const fissure = Math.sin(nx * 19.0 + ny * 7.0) * 0.16 + Math.cos(nx * 31.0 - ny * 11.0) * 0.09;
    const crestUndulation = 1.0 - Math.pow(Math.abs(nx), 2.8) * 0.14 + Math.sin(nx * 11.0) * 0.05;

    x *= endTaper;
    z *= (1.16 - ny * 0.4 + talusFlare + undercut + capRim + fissure * Math.abs(nz)) * strataStep;
    if (ny > 0.12) {
      y = -2 + height * ny * crestUndulation;
    }

    pos.setXYZ(i, x, y, z);

    const strataDark = 0.5 + 0.5 * Math.sin(ny * 28.0 + nx * 2.0);
    const crackMask = Math.max(0, Math.min(1, 0.5 + fissure * 2.2));
    tmp
      .copy(cDeep)
      .lerp(cMid, ny * 0.65 + crackMask * 0.2 + strataDark * 0.14)
      .lerp(cCrest, Math.pow(ny, 1.7) * 0.58);
    colors[i * 3 + 0] = tmp.r;
    colors[i * 3 + 1] = tmp.g;
    colors[i * 3 + 2] = tmp.b;
  }

  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  return geo;
}

const SKY_DOME_VERTEX = /* glsl */ `
  varying vec3 vWorldPos;
  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = position;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const SKY_DOME_FRAGMENT = /* glsl */ `
  uniform float uTime;
  uniform float uPhase;
  uniform float uFreeze;
  uniform float uEyeDarken;
  varying vec3 vWorldPos;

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

  void main() {
    vec3 dir = normalize(vWorldPos);
    float y = dir.y;

    vec3 stormFloor = vec3(0.42, 0.20, 0.07);
    vec3 stormBelt = vec3(0.80, 0.43, 0.15);
    vec3 shearHorizon = vec3(0.60, 0.34, 0.17);
    vec3 silenceLower = vec3(0.14, 0.20, 0.34);
    vec3 silenceZenith = vec3(0.04, 0.07, 0.15);

    float t = uTime * (1.0 - uFreeze);
    float dustStreak =
      noise2(vec2(dir.x * 4.5 + t * 0.18, y * 14.0)) * 0.6 +
      noise2(vec2(dir.z * 4.5 - t * 0.12, y * 14.0)) * 0.4;

    vec3 col = mix(stormFloor, stormBelt, smoothstep(-0.08, 0.06, y));
    col = mix(col, shearHorizon, smoothstep(0.06, 0.16, y));
    col = mix(col, silenceLower, smoothstep(0.15, 0.28, y));
    col = mix(col, silenceZenith, smoothstep(0.28, 0.65, y));

    float beltMask = smoothstep(-0.04, 0.05, y) * (1.0 - smoothstep(0.12, 0.24, y));
    float phaseBoost = uPhase > 1.5 && uPhase < 2.5 ? 1.35 : 0.95;
    col += vec3(0.14, 0.07, 0.02) * (dustStreak - 0.5) * beltMask * phaseBoost;

    // Sky directly above Set (northern horizon, dir.z < 0) is permanently darker — he owns the horizon
    float setCanopy = smoothstep(0.12, -0.78, dir.z) * smoothstep(-0.02, 0.42, y);
    col = mix(col, col * vec3(0.58, 0.50, 0.48), setCanopy * 0.72);

    float overheadDark = smoothstep(0.15, 0.65, y) * uEyeDarken;
    col = mix(col, vec3(0.06, 0.03, 0.02), overheadDark * 0.72);

    gl_FragColor = vec4(col, 1.0);
  }
`;

// Sharp fractured basalt & iron-sand monolith chunk geometry for Set's gravity field
function createSheddingRockGeometry(): THREE.BufferGeometry {
  const geo = new THREE.DodecahedronGeometry(1.0, 0);
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const n = 0.72 + 0.48 * Math.abs(Math.sin(x * 3.7 + y * 2.1 + z * 4.3));
    pos.setXYZ(i, x * n * 1.32, y * n * 0.68, z * n * 1.05);
    const edgeGlow = Math.max(0, Math.min(1, y * 0.5 + 0.5));
    // Dark fractured basalt with warm sunset rim edge
    colors[i * 3 + 0] = 0.14 + edgeGlow * 0.38;
    colors[i * 3 + 1] = 0.10 + edgeGlow * 0.22;
    colors[i * 3 + 2] = 0.12 + edgeGlow * 0.10;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  return geo;
}

function createLayeredHorusWings(horusMat: THREE.Material): THREE.Group {
  const group = new THREE.Group();
  const wingL = new THREE.Group();
  const wingR = new THREE.Group();

  const featherGeos: THREE.BufferGeometry[] = [];
  // Primary outer falcon pinions (6 stepped feathers per wing)
  for (let i = 0; i < 6; i++) {
    const len = 28 - i * 2.9;
    const width = 3.2 - i * 0.25;
    const shape = new THREE.Shape();
    shape.moveTo(0, -width * 0.45);
    shape.quadraticCurveTo(len * 0.55, -width * 0.6, len, -width * 0.1);
    shape.lineTo(len * 0.94, width * 0.35);
    shape.quadraticCurveTo(len * 0.45, width * 0.5, 0, width * 0.38);
    shape.closePath();

    const featherGeo = new THREE.ExtrudeGeometry(shape, {
      depth: 0.32,
      bevelEnabled: true,
      bevelSize: 0.1,
      bevelThickness: 0.1,
      bevelSegments: 2,
    });
    featherGeos.push(featherGeo);

    const fR = new THREE.Mesh(featherGeo, horusMat);
    fR.position.set(2.2, -i * 0.85, -i * 0.35);
    fR.rotation.z = -0.08 - i * 0.082;
    fR.rotation.x = 0.18;
    wingR.add(fR);

    const fL = new THREE.Mesh(featherGeo, horusMat);
    fL.scale.x = -1;
    fL.position.set(-2.2, -i * 0.85, -i * 0.35);
    fL.rotation.z = 0.08 + i * 0.082;
    fL.rotation.x = 0.18;
    wingL.add(fL);
  }

  const solarRimMat = new THREE.MeshBasicMaterial({
    color: 0xffd778,
    transparent: true,
    opacity: 0.92,
    side: THREE.DoubleSide,
    fog: false,
  });
  const shockRingMat = new THREE.MeshBasicMaterial({
    color: 0xffe4a0,
    transparent: true,
    opacity: 0.0,
    fog: false,
    depthWrite: false,
  });

  // Secondary overlapping golden covert feathers along leading shoulder of each wing
  for (let c = 0; c < 4; c++) {
    const covLen = 15 - c * 1.9;
    const covW = 2.4 - c * 0.22;
    const cShape = new THREE.Shape();
    cShape.moveTo(0, -covW * 0.4);
    cShape.quadraticCurveTo(covLen * 0.5, -covW * 0.55, covLen, 0);
    cShape.quadraticCurveTo(covLen * 0.45, covW * 0.48, 0, covW * 0.36);
    cShape.closePath();
    const covGeo = new THREE.ExtrudeGeometry(cShape, {
      depth: 0.38,
      bevelEnabled: true,
      bevelSize: 0.08,
      bevelThickness: 0.08,
      bevelSegments: 1,
    });
    featherGeos.push(covGeo);

    const cR = new THREE.Mesh(covGeo, solarRimMat);
    cR.position.set(2.4, 0.8 - c * 0.55, 0.45 - c * 0.16);
    cR.rotation.z = -0.04 - c * 0.07;
    cR.rotation.x = 0.22;
    wingR.add(cR);

    const cL = new THREE.Mesh(covGeo, solarRimMat);
    cL.scale.x = -1;
    cL.position.set(-2.4, 0.8 - c * 0.55, 0.45 - c * 0.16);
    cL.rotation.z = 0.04 + c * 0.07;
    cL.rotation.x = 0.22;
    wingL.add(cL);
  }

  const solarCoreGeo = new THREE.SphereGeometry(4.4, 20, 14);
  const haloRingGeo = new THREE.TorusGeometry(6.8, 0.42, 10, 32);
  const outerHaloGeo = new THREE.RingGeometry(7.6, 18.5, 32);
  // Canonical Horus silhouette: falcon head with downward hooked beak + tall Pschent double crown
  const headShape = new THREE.Shape();
  headShape.moveTo(-2.6, 4.0);
  headShape.lineTo(2.4, 4.0);
  headShape.quadraticCurveTo(4.0, 6.2, 3.6, 8.8);
  // Hooked falcon beak curving down in profile
  headShape.lineTo(6.4, 7.8);
  headShape.quadraticCurveTo(5.6, 5.8, 3.4, 6.2);
  headShape.lineTo(2.6, 10.6);
  // Tall Pschent double crown (Red + White Crown of Upper & Lower Egypt)
  headShape.lineTo(1.8, 12.2);
  headShape.lineTo(1.5, 19.8);
  headShape.quadraticCurveTo(0.0, 21.8, -1.5, 19.6);
  headShape.lineTo(-1.8, 13.8);
  headShape.lineTo(-3.6, 14.8);
  headShape.lineTo(-3.4, 10.6);
  headShape.quadraticCurveTo(-3.8, 7.0, -2.6, 4.0);
  headShape.closePath();
  const falconCrownGeo = new THREE.ExtrudeGeometry(headShape, {
    depth: 1.6,
    bevelEnabled: true,
    bevelSize: 0.25,
    bevelThickness: 0.25,
    bevelSegments: 1,
  });
  falconCrownGeo.translate(0, -1.0, -0.8);

  // Sculpted Falcon Eye Orbital Ring + Solar-Disc Uraeus Collar
  const horusEyeGeo = new THREE.TorusGeometry(0.68, 0.16, 6, 14);
  const solarRimGeo = new THREE.RingGeometry(4.3, 5.4, 32);
  const shockRingGeo = new THREE.TorusGeometry(9.0, 0.35, 8, 48);
  featherGeos.push(
    solarCoreGeo,
    haloRingGeo,
    outerHaloGeo,
    falconCrownGeo,
    horusEyeGeo,
    solarRimGeo,
    shockRingGeo
  );

  const solarCore = new THREE.Mesh(solarCoreGeo, horusMat);
  const solarRim = new THREE.Mesh(solarRimGeo, solarRimMat);
  solarRim.position.z = 0.6;
  const haloRing = new THREE.Mesh(haloRingGeo, solarRimMat);
  haloRing.position.z = -0.5;
  const outerHalo = new THREE.Mesh(outerHaloGeo, horusMat);
  outerHalo.position.z = -0.9;
  const falconCrown = new THREE.Mesh(falconCrownGeo, horusMat);
  falconCrown.position.set(0, 1.5, 0.2);
  const horusEye = new THREE.Mesh(horusEyeGeo, solarRimMat);
  horusEye.position.set(1.3, 7.6, 1.2);
  const shockRing = new THREE.Mesh(shockRingGeo, shockRingMat);
  shockRing.position.z = 1.0;

  group.add(
    wingL,
    wingR,
    solarCore,
    solarRim,
    haloRing,
    outerHalo,
    falconCrown,
    horusEye,
    shockRing
  );
  group.userData.wingL = wingL;
  group.userData.wingR = wingR;
  group.userData.outerHalo = outerHalo;
  group.userData.solarRim = solarRim;
  group.userData.solarRimMat = solarRimMat;
  group.userData.shockRing = shockRing;
  group.userData.shockRingMat = shockRingMat;
  group.userData.disposables = featherGeos;
  group.userData.disposableMats = [solarRimMat, shockRingMat];
  return group;
}

function createOrganicUpperArmGeo(): THREE.BufferGeometry {
  const geo = new THREE.CylinderGeometry(1, 1, 1.08, 16, 12);
  geo.rotateX(Math.PI / 2); // length spans z in [-0.54, +0.54]
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const t = THREE.MathUtils.clamp((z + 0.54) / 1.08, 0, 1);
    const radial = Math.hypot(x, y);
    if (radial < 1e-4) continue;
    const theta = Math.atan2(y, x);
    // Muscular biceps belly around t=0.40 tapering cleanly into elbow at t=0.95
    const belly = Math.sin(t * Math.PI * 0.88);
    const rx = 21.5 + belly * 8.2 + (1 - t) * 3.5;
    const ry = 22.0 + belly * 10.2 + (1 - t) * 4.0;
    const bicepPeak = Math.max(0, Math.sin(theta)) * Math.sin(t * Math.PI) * 5.2;
    const tricepPeak = Math.max(0, -Math.sin(theta)) * Math.sin(t * Math.PI * 0.8) * 3.5;
    pos.setXYZ(
      i,
      Math.cos(theta) * rx * radial,
      (Math.sin(theta) * ry + bicepPeak - tricepPeak) * radial,
      z
    );
  }
  geo.computeVertexNormals();
  return geo;
}

function createOrganicForearmGeo(): THREE.BufferGeometry {
  const geo = new THREE.CylinderGeometry(1, 1, 1.08, 16, 12);
  geo.rotateX(Math.PI / 2); // length spans z in [-0.54, +0.54]
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const t = THREE.MathUtils.clamp((z + 0.54) / 1.08, 0, 1);
    const radial = Math.hypot(x, y);
    if (radial < 1e-4) continue;
    const theta = Math.atan2(y, x);
    // Strong proximal flexor/brachioradialis swell (t=0.24) tapering smoothly down to lean wrist (t=0.96)
    const flexorSwell = Math.sin(Math.pow(t, 0.72) * Math.PI) * 8.5;
    const baseR = 19.5 - t * 6.5 + flexorSwell;
    const dorsalCrest = Math.max(0, Math.sin(theta)) * (1 - t * 0.55) * 4.2;
    pos.setXYZ(
      i,
      Math.cos(theta) * baseR * radial,
      (Math.sin(theta) * (baseR * 1.06) + dorsalCrest) * radial,
      z
    );
  }
  geo.computeVertexNormals();
  return geo;
}

function createArmTendonSplineGeo(
  yStart: number,
  yPeak: number,
  yEnd: number,
  radius: number
): THREE.BufferGeometry {
  const geo = new THREE.CylinderGeometry(radius * 0.82, radius * 0.92, 0.84, 10, 12);
  geo.rotateX(Math.PI / 2); // length runs strictly along Z in [-0.42, +0.42]; circular cross-section stays in XY!
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const z = pos.getZ(i);
    const t = THREE.MathUtils.clamp((z + 0.42) / 0.84, 0, 1);
    const archY =
      (1 - t) * (1 - t) * yStart +
      2 * (1 - t) * t * yPeak +
      t * t * yEnd;
    pos.setXYZ(i, pos.getX(i), pos.getY(i) * 0.65 + archY, z);
  }
  geo.computeVertexNormals();
  return geo;
}

function createOrganicPalmGeo(): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(1, 16, 12);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const ux = pos.getX(i);
    const uy = pos.getY(i);
    const uz = pos.getZ(i);
    // Elongated arched metacarpal palm widening toward knuckles (+Z)
    const knuckleFlare = 0.78 + (uz * 0.5 + 0.5) * 0.34;
    const x = ux * 18.5 * knuckleFlare;
    const arch = (1 - ux * ux) * 3.5;
    const y = uy * 8.2 + (uy > 0 ? arch : arch * 0.35);
    const z = uz * 16.5;
    pos.setXYZ(i, x, y, z);
  }
  geo.computeVertexNormals();
  return geo;
}

function createCurvedClawGeo(baseR: number, length: number, archDrop: number): THREE.BufferGeometry {
  const geo = new THREE.ConeGeometry(baseR, length, 10, 8);
  geo.rotateX(Math.PI / 2);
  geo.translate(0, 0, length * 0.5);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const z = pos.getZ(i);
    const t = THREE.MathUtils.clamp(z / length, 0, 1);
    pos.setY(i, pos.getY(i) - Math.pow(t, 1.65) * archDrop);
  }
  geo.computeVertexNormals();
  return geo;
}

const _debrisDummy = new THREE.Object3D();
const _armSh = new THREE.Vector3();
const _armEl = new THREE.Vector3();
const _armHa = new THREE.Vector3();
const _armLook = new THREE.Vector3();
const _armBisector = new THREE.Vector3();
const _armDirIn = new THREE.Vector3();
const _armDirOut = new THREE.Vector3();
const _armUpHint = new THREE.Vector3();
const _shAnchorWorld = new THREE.Vector3();
const _staffBase = new THREE.Vector3();
const _staffGripLocal = new THREE.Vector3();
const _staffDir = new THREE.Vector3();
const _staffSweepDir = new THREE.Vector3();
const _staffQuat = new THREE.Quaternion();
const _staffYawQuat = new THREE.Quaternion();
const _worldUp = new THREE.Vector3(0, 1, 0);
const _emptyHazards: HazardEntity[] = [];

export function buildSetStormBoss(): SetStormBossHandle {
  const root = new THREE.Group();
  root.name = 'SetStormBoss';
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const textures: THREE.Texture[] = [];

  // 1. Wide 3-Layer Vertical Sky Dome centered on expanded R=2800m arena (well within camera.far=7600)
  const skyGeo = new THREE.SphereGeometry(4600, 28, 18);
  geometries.push(skyGeo);
  const skyUniforms = {
    uTime: { value: 0 },
    uPhase: { value: 1 },
    uFreeze: { value: 0 },
    uEyeDarken: { value: 0 },
  };
  const skyMat = new THREE.ShaderMaterial({
    uniforms: skyUniforms,
    vertexShader: SKY_DOME_VERTEX,
    fragmentShader: SKY_DOME_FRAGMENT,
    side: THREE.BackSide,
    depthWrite: false,
  });
  materials.push(skyMat);
  const skyDomeMesh = new THREE.Mesh(skyGeo, skyMat);
  skyDomeMesh.position.set(SET_ARENA_CENTER.x, 0, SET_ARENA_CENTER.z);
  root.add(skyDomeMesh);

  // 1b. Extended Red-Land Desert Floor & Scattered Faceted Sandstone Crags across R=2800m arena
  const desertFloorGeo = new THREE.PlaneGeometry(7400, 7400, 72, 72);
  desertFloorGeo.rotateX(-Math.PI / 2);
  const dfPos = desertFloorGeo.attributes.position;
  const dfColors = new Float32Array(dfPos.count * 3);
  for (let i = 0; i < dfPos.count; i++) {
    const lx = dfPos.getX(i);
    const lz = dfPos.getZ(i);
    const dune =
      Math.sin(lx * 0.0065) * Math.cos(lz * 0.0055) * 3.8 +
      Math.sin((lx + lz) * 0.014) * 1.1;
    dfPos.setY(i, Math.min(4.2, dune));
    const shade = 0.88 + 0.12 * Math.sin(lx * 0.011 + lz * 0.009);
    dfColors[i * 3 + 0] = shade;
    dfColors[i * 3 + 1] = shade * 0.94;
    dfColors[i * 3 + 2] = shade * 0.88;
  }
  desertFloorGeo.setAttribute('color', new THREE.BufferAttribute(dfColors, 3));
  desertFloorGeo.computeVertexNormals();
  geometries.push(desertFloorGeo);
  const desertFloorMat = new THREE.MeshStandardMaterial({
    color: 0xc27038,
    vertexColors: true,
    roughness: 0.98,
    metalness: 0.0,
    envMapIntensity: 0.12,
  });
  materials.push(desertFloorMat);
  const desertFloorMesh = new THREE.Mesh(desertFloorGeo, desertFloorMat);
  desertFloorMesh.position.set(SET_ARENA_CENTER.x, -0.5, SET_ARENA_CENTER.z);
  desertFloorMesh.receiveShadow = true;
  root.add(desertFloorMesh);

  const desertRockGeo = new THREE.IcosahedronGeometry(4.4, 1);
  const drPos = desertRockGeo.attributes.position;
  const drColors = new Float32Array(drPos.count * 3);
  for (let i = 0; i < drPos.count; i++) {
    const vx = drPos.getX(i);
    const vy = drPos.getY(i);
    const vz = drPos.getZ(i);
    const strata = 0.86 + 0.18 * Math.sin(vy * 3.4 + vx * 0.8);
    const crag = (0.72 + 0.45 * Math.abs(Math.sin(vx * 2.1 + vy * 1.7 + vz * 2.9))) * strata;
    drPos.setXYZ(i, vx * crag * 1.38, vy * crag * 0.54, vz * crag * 1.15);
    const varnish = Math.max(0, Math.min(1, (vy + 3.2) / 6.4));
    drColors[i * 3 + 0] = 0.58 + varnish * 0.42;
    drColors[i * 3 + 1] = 0.34 + varnish * 0.34;
    drColors[i * 3 + 2] = 0.20 + varnish * 0.18;
  }
  desertRockGeo.setAttribute('color', new THREE.BufferAttribute(drColors, 3));
  desertRockGeo.computeVertexNormals();
  geometries.push(desertRockGeo);
  const desertRockMat = new THREE.MeshStandardMaterial({
    color: 0xb05c2c,
    vertexColors: true,
    roughness: 0.94,
    metalness: 0.02,
    flatShading: true,
    envMapIntensity: 0.15,
  });
  materials.push(desertRockMat);
  const DESERT_ROCK_COUNT = 260;
  const desertRockInst = new THREE.InstancedMesh(desertRockGeo, desertRockMat, DESERT_ROCK_COUNT);
  const hash01 = (seed: number) => {
    const s = Math.sin(seed * 127.1 + 311.7) * 43758.5453123;
    return s - Math.floor(s);
  };
  for (let i = 0; i < DESERT_ROCK_COUNT; i++) {
    const a = hash01(i * 3 + 1) * Math.PI * 2;
    const isFootRubble = i < 58;
    const rx = isFootRubble
      ? SET_COLOSSUS_POS.x + Math.cos(a) * (165 + hash01(i * 3 + 2) * 310)
      : SET_ARENA_CENTER.x + Math.cos(a) * (240 + Math.sqrt(hash01(i * 3 + 2)) * (SET_ARENA_RADIUS - 340));
    const rz = isFootRubble
      ? SET_COLOSSUS_POS.z + Math.sin(a) * (145 + hash01(i * 3 + 2) * 280)
      : SET_ARENA_CENTER.z + Math.sin(a) * (240 + Math.sqrt(hash01(i * 3 + 2)) * (SET_ARENA_RADIUS - 340));
    // Leave open canyon pass-through directly between Set's legs
    if (isFootRubble && Math.abs(rx) < 92 && rz > SET_COLOSSUS_POS.z - 120 && rz < SET_COLOSSUS_POS.z + 180) {
      _debrisDummy.position.set(rx + (rx >= 0 ? 115 : -115), -0.5, rz);
    } else {
      _debrisDummy.position.set(rx, -0.5, rz);
    }
    _debrisDummy.rotation.set(
      (hash01(i * 5 + 3) - 0.5) * 0.35,
      hash01(i * 5 + 4) * Math.PI * 2,
      (hash01(i * 5 + 5) - 0.5) * 0.3
    );
    const sc = isFootRubble ? 2.4 + hash01(i * 7 + 6) * 4.2 : 1.3 + hash01(i * 7 + 6) * 3.4;
    _debrisDummy.scale.set(
      sc * (1.1 + hash01(i * 9) * 0.7),
      sc * (isFootRubble ? 0.95 + hash01(i * 11) * 0.85 : 0.48 + hash01(i * 11) * 0.45),
      sc
    );
    _debrisDummy.updateMatrix();
    desertRockInst.setMatrixAt(i, _debrisDummy.matrix);
  }
  desertRockInst.instanceMatrix.needsUpdate = true;
  desertRockInst.computeBoundingSphere();
  root.add(desertRockInst);

  // 2. Arena Landmarks: Outer Tapered Obelisk-Crowned Boundary Stelae + Visible Cylindrical Storm Wall at R=1560m
  const steleGeo = new THREE.CylinderGeometry(11.5, 16.5, 188, 4, 8);
  steleGeo.rotateY(Math.PI / 4);
  steleGeo.translate(0, 94, 0);
  {
    const stPos = steleGeo.attributes.position;
    for (let i = 0; i < stPos.count; i++) {
      const sx = stPos.getX(i);
      const sy = stPos.getY(i);
      const sz = stPos.getZ(i);
      const ny = sy / 188;
      // Stepped base plinth + sharp pyramidion crown above ny > 0.84 + carved collar ring
      const plinthBoost = ny < 0.08 ? 1.24 : 1.0;
      const crownPinch = ny > 0.84 ? Math.max(0.06, 1 - (ny - 0.84) / 0.16) : 1.0;
      const collarBand = Math.abs(ny - 0.83) < 0.035 ? 1.1 : 1.0;
      stPos.setXYZ(i, sx * plinthBoost * crownPinch * collarBand, sy, sz * 0.68 * plinthBoost * crownPinch * collarBand);
    }
    steleGeo.computeVertexNormals();
  }
  geometries.push(steleGeo);
  const steleMat = new THREE.MeshStandardMaterial({
    color: 0xa66a3c,
    roughness: 0.86,
    metalness: 0.05,
    flatShading: true,
  });
  materials.push(steleMat);
  const STELE_COUNT = 24;
  const steleInst = new THREE.InstancedMesh(steleGeo, steleMat, STELE_COUNT);
  for (let i = 0; i < STELE_COUNT; i++) {
    const a = ((i + 0.5) / STELE_COUNT) * Math.PI * 2;
    const rx = SET_ARENA_CENTER.x + Math.cos(a) * (SET_ARENA_RADIUS - 70);
    const rz = SET_ARENA_CENTER.z + Math.sin(a) * (SET_ARENA_RADIUS - 70);
    _debrisDummy.position.set(rx, -2, rz);
    _debrisDummy.rotation.set(0, -a + Math.PI / 2, 0);
    _debrisDummy.scale.setScalar(0.9 + (i % 3) * 0.16);
    _debrisDummy.updateMatrix();
    steleInst.setMatrixAt(i, _debrisDummy.matrix);
  }
  steleInst.instanceMatrix.needsUpdate = true;
  steleInst.computeBoundingSphere();
  root.add(steleInst);

  // Swirling Sandstorm Cylinder Wall marking the 1560m arena boundary
  const wallGeo = new THREE.CylinderGeometry(SET_ARENA_RADIUS, SET_ARENA_RADIUS, 960, 56, 8, true);
  wallGeo.translate(0, 480, 0);
  geometries.push(wallGeo);
  const wallUniforms = { uTime: { value: 0 }, uFreeze: { value: 0 } };
  const wallMat = new THREE.ShaderMaterial({
    uniforms: wallUniforms,
    vertexShader: UPDRAFT_VERTEX_SHADER,
    fragmentShader: STORM_WALL_FRAGMENT_SHADER,
    transparent: true,
    depthWrite: false,
    side: THREE.BackSide,
  });
  materials.push(wallMat);
  const stormWallMesh = new THREE.Mesh(wallGeo, wallMat);
  stormWallMesh.position.set(SET_ARENA_CENTER.x, 0, SET_ARENA_CENTER.z);
  root.add(stormWallMesh);

  // 3. Four Natural Radial Sandstone Ridges / Mesas (100-150m tall, 300-400m long)
  // Dark reddish cracked desert rock matching obelisks & boulders — zero yellow frames or UI outlines!
  const ridgeRockMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.94,
    metalness: 0.02,
    flatShading: true,
    envMapIntensity: 0.14,
  });
  const mirageUniforms = {
    uTime: { value: 0 },
    uOpacity: { value: 0 },
  };
  const mirageHazeMat = new THREE.ShaderMaterial({
    uniforms: mirageUniforms,
    vertexShader: UPDRAFT_VERTEX_SHADER,
    fragmentShader: MIRAGE_HAZE_FRAGMENT_SHADER,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  materials.push(ridgeRockMat, mirageHazeMat);

  interface RockRidgeVisual {
    id: string;
    group: THREE.Group;
    mesaMesh: THREE.Mesh;
    hazeVeil: THREE.Mesh;
    targetPos: THREE.Vector3;
    visualRiseOffset: number;
  }
  const rockRidgeVisuals: RockRidgeVisual[] = [];

  for (const ridge of SET_ROCK_RIDGES) {
    const rGroup = new THREE.Group();
    const frame = getRidgeLeewardFrame(ridge);
    rGroup.position.set(ridge.pos.x, 0, ridge.pos.z);
    rGroup.lookAt(ridge.pos.x + frame.leewardX * 100, 0, ridge.pos.z + frame.leewardZ * 100);

    const mesaGeo = createRockMesaGeometry(ridge.ridgeLength, ridge.ridgeHeight, ridge.ridgeThickness);
    geometries.push(mesaGeo);
    const mesaMesh = new THREE.Mesh(mesaGeo, ridgeRockMat);
    mesaMesh.castShadow = true;
    mesaMesh.receiveShadow = true;

    // Subtle mirage boundary shimmer on leeward edge (visible only during active Mouth telegraph/sweep)
    const hazeGeo = new THREE.BoxGeometry(ridge.pocketLength, ridge.pocketHeight, 1.5, 10, 4, 1);
    geometries.push(hazeGeo);
    const hazeVeil = new THREE.Mesh(hazeGeo, mirageHazeMat);
    hazeVeil.position.set(0, ridge.pos.y, ridge.ridgeThickness * 0.5 + ridge.pocketDepth);
    hazeVeil.visible = false;

    rGroup.add(mesaMesh, hazeVeil);
    root.add(rGroup);
    rockRidgeVisuals.push({
      id: ridge.id,
      group: rGroup,
      mesaMesh,
      hazeVeil,
      targetPos: new THREE.Vector3(ridge.pos.x, 0, ridge.pos.z),
      visualRiseOffset: 0,
    });
  }

  // 4. AAA Sculpted Monument of SET (~480m tall at SET_COLOSSUS_POS = (0, 0, -760))
  const texPack = createSetPbrTexturePack();
  textures.push(...texPack.all);
  const bossMats = createSetBossMaterials(texPack);
  materials.push(...bossMats.all);

  const colossusGroup = new THREE.Group();
  colossusGroup.position.set(SET_COLOSSUS_POS.x, 0, SET_COLOSSUS_POS.z);
  root.add(colossusGroup);

  const sculpture = buildSetColossusSculpture(colossusGroup, bossMats, geometries, materials);

  // Shoulder anchors attached directly to upperBodyGroup so predatory lean & spine twist never detach arms
  const shoulderAnchorL = new THREE.Object3D();
  shoulderAnchorL.position.set(-158, 318 - 206, 6);
  const shoulderAnchorR = new THREE.Object3D();
  shoulderAnchorR.position.set(158, 318 - 206, 6);
  sculpture.upperBodyGroup.add(shoulderAnchorL, shoulderAnchorR);

  // 4b. Organic Muscular Sculpted Arms (Deltoid Bridge -> Sculpted Bicep -> Smooth Elbow -> Tapered Forearm -> Anatomical Paw + Claws)
  const shoulderCapGeo = new THREE.SphereGeometry(28, 14, 12);
  {
    const sp = shoulderCapGeo.attributes.position;
    for (let i = 0; i < sp.count; i++) {
      const y = sp.getY(i);
      const taper = y < 0 ? 1 + y / 75 : 1 - y / 110;
      sp.setXYZ(i, sp.getX(i) * 1.18 * taper, y * 1.05, sp.getZ(i) * 1.12 * taper);
    }
    shoulderCapGeo.computeVertexNormals();
  }
  const shoulderTendonArcGeo = new THREE.TorusGeometry(27, 3.0, 8, 18, Math.PI * 0.78);
  const upperArmCoreGeo = createOrganicUpperArmGeo();
  const upperTendonGeo = createArmTendonSplineGeo(24, 30, 19, 4.4);
  const upperPlasmaVeinGeo = createArmTendonSplineGeo(12, 16, 10, 3.2);

  const elbowCoreGeo = new THREE.SphereGeometry(21, 14, 10);
  const elbowCowlGeo = new THREE.SphereGeometry(24, 14, 12);
  {
    const ep = elbowCowlGeo.attributes.position;
    for (let i = 0; i < ep.count; i++) {
      ep.setXYZ(i, ep.getX(i) * 0.96, ep.getY(i) * 0.92, ep.getZ(i) * 1.12);
    }
    elbowCowlGeo.computeVertexNormals();
  }
  const elbowTendonCuffGeo = new THREE.TorusGeometry(22.5, 3.0, 8, 20, Math.PI * 0.92);

  const forearmCoreGeo = createOrganicForearmGeo();
  const forearmTendonGeo = createArmTendonSplineGeo(20, 24, 13, 3.6);
  const wristBallGeo = new THREE.SphereGeometry(14.5, 12, 10);
  const wristCuffGeo = new THREE.TorusGeometry(16.5, 2.8, 8, 18);
  const palmGeo = createOrganicPalmGeo();
  const palmKnuckleArcGeo = new THREE.TorusGeometry(15.5, 2.4, 8, 16, Math.PI * 0.86);

  const knuckleJointGeo = new THREE.SphereGeometry(5.2, 10, 8);
  const proximalFingerGeo = new THREE.CylinderGeometry(4.2, 3.2, 16.5, 10);
  proximalFingerGeo.rotateX(Math.PI / 2);
  proximalFingerGeo.translate(0, 0, 8.25);
  const midJointGeo = new THREE.SphereGeometry(4.0, 8, 6);
  const distalClawGeo = createCurvedClawGeo(3.8, 21, 4.8);
  const thumbProxGeo = new THREE.CylinderGeometry(5.0, 3.8, 14.5, 10);
  thumbProxGeo.rotateX(Math.PI / 2);
  thumbProxGeo.translate(0, 0, 7.25);
  const thumbClawGeo = createCurvedClawGeo(4.4, 17, 4.0);

  geometries.push(
    shoulderCapGeo,
    shoulderTendonArcGeo,
    upperArmCoreGeo,
    upperTendonGeo,
    upperPlasmaVeinGeo,
    elbowCoreGeo,
    elbowCowlGeo,
    elbowTendonCuffGeo,
    forearmCoreGeo,
    forearmTendonGeo,
    wristBallGeo,
    wristCuffGeo,
    palmGeo,
    palmKnuckleArcGeo,
    knuckleJointGeo,
    proximalFingerGeo,
    midJointGeo,
    distalClawGeo,
    thumbProxGeo,
    thumbClawGeo
  );

  const armVeinMatL = new THREE.MeshStandardMaterial({
    color: 0xd99b3c,
    emissive: new THREE.Color(0x6e2706),
    emissiveIntensity: 0.25,
    roughness: 0.36,
    metalness: 0.85,
  });
  const armVeinMatR = armVeinMatL.clone();
  materials.push(armVeinMatL, armVeinMatR);

  interface FingerRig {
    knucklePivot: THREE.Group;
    midPivot: THREE.Group;
  }

  const buildArmRig = (veinMat: THREE.MeshStandardMaterial, isStaffSide: boolean) => {
    const armGroup = new THREE.Group();
    const s = isStaffSide ? 1 : -1;

    // 1. Smooth Rounded Shoulder Muscle & Bronze Tendon Seam
    const shoulderJoint = new THREE.Group();
    const shoulderCore = new THREE.Mesh(elbowCoreGeo, bossMats.plasmaMat);
    shoulderCore.scale.setScalar(0.86);
    const shoulderCap = new THREE.Mesh(shoulderCapGeo, bossMats.obsidianMat);
    const shoulderArc = new THREE.Mesh(shoulderTendonArcGeo, veinMat);
    shoulderArc.rotation.set(0.25, s * 0.4, -Math.PI * 0.12);
    shoulderJoint.add(shoulderCore, shoulderCap, shoulderArc);

    // 2. Sculpted Muscular Upper Arm (bicep curve + curved bronze tendon crest + organic plasma seam)
    const upperGroup = new THREE.Group();
    const upperCore = new THREE.Mesh(upperArmCoreGeo, bossMats.basaltMat);
    const upperTendon = new THREE.Mesh(upperTendonGeo, veinMat);
    const upperVein = new THREE.Mesh(upperPlasmaVeinGeo, bossMats.plasmaMat);
    upperVein.position.set(s * -14, -4, 0);
    upperGroup.add(upperCore, upperTendon, upperVein);

    // 3. Smooth Anatomical Elbow Joint (rounded olecranon muscle + curved tendon cuff, zero mechanical spike/box!)
    const elbowGroup = new THREE.Group();
    const elbowCore = new THREE.Mesh(elbowCoreGeo, bossMats.plasmaMat);
    const elbowMuscle = new THREE.Mesh(elbowCowlGeo, bossMats.obsidianMat);
    elbowMuscle.position.set(0, 2, -3);
    const elbowCuff = new THREE.Mesh(elbowTendonCuffGeo, veinMat);
    elbowCuff.position.set(0, 3, -1);
    elbowCuff.rotation.set(Math.PI * 0.45, 0, Math.PI * 0.04);
    elbowGroup.add(elbowCore, elbowMuscle, elbowCuff);

    // 4. Tapered Muscular Forearm + Curved Dorsal Tendon Ridge
    const forearmGroup = new THREE.Group();
    const foreCore = new THREE.Mesh(forearmCoreGeo, bossMats.obsidianMat);
    const foreTendon = new THREE.Mesh(forearmTendonGeo, veinMat);
    forearmGroup.add(foreCore, foreTendon);

    // 5. Rounded Wrist + Arched Anatomical Metacarpal Paw + Opposable Thumb + 4 Curved Clawed Fingers
    const handGroup = new THREE.Group();
    const wristBall = new THREE.Mesh(wristBallGeo, bossMats.plasmaMat);
    wristBall.position.set(0, 0, -4);
    const wristCuff = new THREE.Mesh(wristCuffGeo, veinMat);
    wristCuff.position.set(0, 0, -7);

    const palmMesh = new THREE.Mesh(palmGeo, bossMats.basaltMat);
    palmMesh.position.set(0, 0, 12);
    const palmArch = new THREE.Mesh(palmKnuckleArcGeo, veinMat);
    palmArch.position.set(0, 5.5, 22);
    palmArch.rotation.set(0.32, 0, Math.PI * 0.07);
    handGroup.add(wristBall, wristCuff, palmMesh, palmArch);

    // Opposable Thumb on medial side
    const thumbPivot = new THREE.Group();
    thumbPivot.position.set(-s * 16.5, -2.5, 6);
    thumbPivot.rotation.set(0.25, -s * 0.45, -s * 0.35);
    const thumbKnuckle = new THREE.Mesh(knuckleJointGeo, veinMat);
    const thumbProx = new THREE.Mesh(thumbProxGeo, bossMats.obsidianMat);
    const thumbMidPivot = new THREE.Group();
    thumbMidPivot.position.set(0, 0, 14);
    const thumbMidSphere = new THREE.Mesh(midJointGeo, veinMat);
    const thumbClaw = new THREE.Mesh(thumbClawGeo, veinMat);
    thumbMidPivot.add(thumbMidSphere, thumbClaw);
    thumbPivot.add(thumbKnuckle, thumbProx, thumbMidPivot);
    handGroup.add(thumbPivot);

    // 4 Articulated 2-Phalanx Curved-Claw Fingers
    const fingers: FingerRig[] = [];
    for (let f = 0; f < 4; f++) {
      const fx = (f - 1.5) * 8.8;
      const fScale = f === 1 || f === 2 ? 1.06 : f === 0 ? 0.96 : 0.86;
      const knucklePivot = new THREE.Group();
      knucklePivot.position.set(fx, 2.2, 24.5);
      knucklePivot.scale.setScalar(fScale);
      knucklePivot.rotation.y = (1.5 - f) * 0.06;

      const kJoint = new THREE.Mesh(knuckleJointGeo, veinMat);
      const prox = new THREE.Mesh(proximalFingerGeo, bossMats.basaltMat);
      const midPivot = new THREE.Group();
      midPivot.position.set(0, 0, 16);
      const mJoint = new THREE.Mesh(midJointGeo, veinMat);
      const claw = new THREE.Mesh(distalClawGeo, f === 1 || f === 2 ? veinMat : bossMats.obsidianMat);
      midPivot.add(mJoint, claw);
      knucklePivot.add(kJoint, prox, midPivot);
      handGroup.add(knucklePivot);
      fingers.push({ knucklePivot, midPivot });
    }

    armGroup.add(shoulderJoint, upperGroup, elbowGroup, forearmGroup, handGroup);
    root.add(armGroup);
    return {
      armGroup,
      shoulderJoint,
      upperGroup,
      elbowGroup,
      forearmGroup,
      handGroup,
      thumbPivot,
      thumbMidPivot,
      fingers,
      veinMat,
      // Damped visual lag state (colossus muscle inertia)
      lagSh: new THREE.Vector3(s * 158, 318, -754),
      lagEl: new THREE.Vector3(s * 240, 220, -730),
      lagHa: new THREE.Vector3(s * 255, 260, -685),
      lagCurl: isStaffSide ? 1.05 : 0.45,
      lagStaffLift: 0,
    };
  };

  const leftArmRig = buildArmRig(armVeinMatL, false);
  const rightArmRig = buildArmRig(armVeinMatR, true);

  // 4c. 7 Anatomical Weak-Point Fissure Beacons (lotus-claw solar seal: crystal + rune ring + 4 counter-orbiting claws)
  const wpCrystalGeo = new THREE.OctahedronGeometry(16, 0);
  const wpRingGeo = new THREE.TorusGeometry(31, 2.6, 6, 24);
  const wpClawGeo = new THREE.ConeGeometry(4.5, 16, 4);
  const wpBeaconMat = new THREE.MeshBasicMaterial({ color: 0xffc154 });
  const wpRingMat = new THREE.MeshBasicMaterial({
    color: 0xffe5a8,
    transparent: true,
    opacity: 0.84,
  });
  geometries.push(wpCrystalGeo, wpRingGeo, wpClawGeo);
  materials.push(wpBeaconMat, wpRingMat);

  const weakPointBeacons: Array<{
    group: THREE.Group;
    crystal: THREE.Mesh;
    ring: THREE.Mesh;
    cage: THREE.Group;
  }> = [];
  for (let i = 0; i < 7; i++) {
    const g = new THREE.Group();
    const crystal = new THREE.Mesh(wpCrystalGeo, wpBeaconMat);
    const ring = new THREE.Mesh(wpRingGeo, wpRingMat);
    const cage = new THREE.Group();
    for (let c = 0; c < 4; c++) {
      const a = (c / 4) * Math.PI * 2;
      const claw = new THREE.Mesh(wpClawGeo, c % 2 === 0 ? bossMats.bronzeMat : wpBeaconMat);
      claw.position.set(Math.cos(a) * 24, Math.sin(a) * 24, 0);
      claw.rotation.z = a + Math.PI / 2;
      cage.add(claw);
    }
    g.add(crystal, ring, cage);
    g.visible = false;
    root.add(g);
    weakPointBeacons.push({ group: g, crystal, ring, cage });
  }

  // 4d. 3 Forged Desert Sand Spear Javelins (fluted spearhead + basalt shaft + bronze collars + 4 tail fins)
  const sandSpearHeadGeo = new THREE.ConeGeometry(8.5, 34, 4);
  sandSpearHeadGeo.rotateX(Math.PI / 2);
  sandSpearHeadGeo.translate(0, 0, 22);
  const sandSpearShaftGeo = new THREE.CylinderGeometry(4.6, 2.2, 46, 6);
  sandSpearShaftGeo.rotateX(Math.PI / 2);
  sandSpearShaftGeo.translate(0, 0, -12);
  const sandSpearFinGeo = new THREE.BoxGeometry(17, 1.8, 14);
  const sandSpearRingGeo = new THREE.TorusGeometry(15, 1.8, 6, 16);
  const sandSpearMat = new THREE.MeshBasicMaterial({ color: 0xff6b2b });
  geometries.push(sandSpearHeadGeo, sandSpearShaftGeo, sandSpearFinGeo, sandSpearRingGeo);
  materials.push(sandSpearMat);

  const sandSpearMeshes: THREE.Group[] = [];
  for (let i = 0; i < 3; i++) {
    const spG = new THREE.Group();
    const head = new THREE.Mesh(sandSpearHeadGeo, sandSpearMat);
    const shaft = new THREE.Mesh(sandSpearShaftGeo, bossMats.obsidianMat);
    const collarF = new THREE.Mesh(sandSpearRingGeo, bossMats.bronzeMat);
    collarF.scale.setScalar(0.38);
    collarF.position.z = 7;
    const finH = new THREE.Mesh(sandSpearFinGeo, sandSpearMat);
    finH.position.z = -27;
    const finV = new THREE.Mesh(sandSpearFinGeo, sandSpearMat);
    finV.position.z = -27;
    finV.rotation.z = Math.PI / 2;
    const halo = new THREE.Mesh(sandSpearRingGeo, wpRingMat);
    spG.add(head, shaft, collarF, finH, finV, halo);
    spG.visible = false;
    root.add(spG);
    sandSpearMeshes.push(spG);
  }

  // 5. Phase 1 Telegraph & Attack Visualizers (4x world scale)
  const telegraphTopCloudGeo = new THREE.CylinderGeometry(240, 75, 420, 24, 1, true);
  const telegraphTopMat = new THREE.MeshStandardMaterial({
    color: 0x3b1808,
    roughness: 0.9,
    transparent: true,
    opacity: 0.36,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const ventBeaconGeo = new THREE.CylinderGeometry(95, 130, 220, 20, 1, true);
  ventBeaconGeo.translate(0, 110, 0);
  const ventMat = new THREE.MeshStandardMaterial({
    color: 0xf4983a,
    roughness: 0.72,
    transparent: true,
    opacity: 0.42,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const mouthRingGeo = new THREE.CylinderGeometry(1, 1.04, 280, 56, 1, true);
  mouthRingGeo.translate(0, 140, 0);
  const mouthRingMat = new THREE.MeshStandardMaterial({
    color: 0xf08f3c,
    roughness: 0.76,
    transparent: true,
    opacity: 0.54,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  geometries.push(telegraphTopCloudGeo, ventBeaconGeo, mouthRingGeo);
  materials.push(telegraphTopMat, ventMat, mouthRingMat);

  const topDownColumn = new THREE.Mesh(telegraphTopCloudGeo, telegraphTopMat);
  topDownColumn.visible = false;
  const ventL = new THREE.Mesh(ventBeaconGeo, ventMat);
  ventL.position.set(-440, 0, -80);
  ventL.visible = false;
  const ventR = new THREE.Mesh(ventBeaconGeo, ventMat);
  ventR.position.set(440, 0, -80);
  ventR.visible = false;
  const mouthRingWave = new THREE.Mesh(mouthRingGeo, mouthRingMat);
  mouthRingWave.position.set(SET_MOUTH_ORIGIN.x, 0, SET_MOUTH_ORIGIN.z);
  mouthRingWave.visible = false;

  root.add(topDownColumn, ventL, ventR, mouthRingWave);

  // 6. Phase 2 Glowing Central Ascending Pillar (0..420m) + Corridor Sand Blast Wall
  const pillarGeo = new THREE.CylinderGeometry(140, 200, 420, 28, 12, true);
  pillarGeo.translate(0, 210, 0);
  geometries.push(pillarGeo);
  const pillarUniforms = {
    uTime: { value: 0 },
    uFreeze: { value: 0 },
    uOpacity: { value: 1.0 },
    uColorA: { value: new THREE.Color(0xf2c97d) },
    uColorB: { value: new THREE.Color(0xfff1c9) },
  };
  const pillarMat = new THREE.ShaderMaterial({
    uniforms: pillarUniforms,
    vertexShader: UPDRAFT_VERTEX_SHADER,
    fragmentShader: UPDRAFT_FRAGMENT_SHADER,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  materials.push(pillarMat);
  const centralPillar = new THREE.Mesh(pillarGeo, pillarMat);
  centralPillar.position.set(SET_PHASE2_PILLAR_POS.x, 0, SET_PHASE2_PILLAR_POS.z);
  centralPillar.visible = false;
  root.add(centralPillar);

  // Ambient & Catapult Updraft Columns near Set's planted feet (SET_CATAPULT_PADS)
  const sideUpdraftGeo = new THREE.CylinderGeometry(86, 128, 385, 20, 8, true);
  sideUpdraftGeo.translate(0, 192.5, 0);
  geometries.push(sideUpdraftGeo);
  const sideUpdraftUniforms = {
    uTime: { value: 0 },
    uFreeze: { value: 0 },
    uOpacity: { value: 0.65 },
    uColorA: { value: new THREE.Color(0xe69f45) },
    uColorB: { value: new THREE.Color(0xfff0b8) },
  };
  const sideUpdraftMat = new THREE.ShaderMaterial({
    uniforms: sideUpdraftUniforms,
    vertexShader: UPDRAFT_VERTEX_SHADER,
    fragmentShader: UPDRAFT_FRAGMENT_SHADER,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  materials.push(sideUpdraftMat);
  const updraftW = new THREE.Mesh(sideUpdraftGeo, sideUpdraftMat);
  updraftW.position.set(SET_CATAPULT_PADS[0].pos.x, 0, SET_CATAPULT_PADS[0].pos.z);
  const updraftE = new THREE.Mesh(sideUpdraftGeo, sideUpdraftMat);
  updraftE.position.set(SET_CATAPULT_PADS[1].pos.x, 0, SET_CATAPULT_PADS[1].pos.z);
  root.add(updraftW, updraftE);

  // Sweeping Phase 2 Corridor Blast Wall (occupies y = 60..215m beneath 250m Upper Silence!)
  const blastWallGeo = new THREE.BoxGeometry(2600, 150, 110);
  geometries.push(blastWallGeo);
  const blastWallMat = new THREE.MeshStandardMaterial({
    color: 0xc26528,
    roughness: 0.85,
    transparent: true,
    opacity: 0.54,
    depthWrite: false,
  });
  materials.push(blastWallMat);
  const phase2BlastWall = new THREE.Mesh(blastWallGeo, blastWallMat);
  phase2BlastWall.position.set(0, 130, -960);
  phase2BlastWall.visible = false;
  root.add(phase2BlastWall);

  // 7. Levitating Monolith Boulders + Tornado Vortexes + 1,800 GPU Shards + Sharp Lightning + Spark Pool
  const MAX_DEBRIS = 120;
  const debrisGeo = createSheddingRockGeometry();
  const debrisMat = new THREE.MeshStandardMaterial({
    color: 0xa65a38,
    vertexColors: true,
    roughness: 0.94,
    metalness: 0.02,
    flatShading: true,
    envMapIntensity: 0.16,
  });
  geometries.push(debrisGeo);
  materials.push(debrisMat);
  const debrisInst = new THREE.InstancedMesh(debrisGeo, debrisMat, MAX_DEBRIS);
  const debrisSeeds = new Float32Array(MAX_DEBRIS * 4);
  for (let i = 0; i < MAX_DEBRIS; i++) {
    debrisSeeds[i * 4 + 0] = Math.random() * Math.PI * 2;
    debrisSeeds[i * 4 + 1] = 0.45 + Math.random() * 0.85;
    debrisSeeds[i * 4 + 2] = 3.2 + Math.random() * 4.4;
    debrisSeeds[i * 4 + 3] = 240 + Math.random() * 380;
  }
  debrisInst.boundingSphere = new THREE.Sphere(
    new THREE.Vector3(SET_COLOSSUS_POS.x, 220, SET_COLOSSUS_POS.z),
    760
  );
  debrisInst.frustumCulled = true;
  root.add(debrisInst);

  const vortexAtmos = buildStormVortexAtmosphere(root, bossMats, geometries);

  // Pooled impact/evade sharp diamond spark burst ring-buffer (zero per-frame GC, single draw call)
  const MAX_BURST = 96;
  const burstPositions = new Float32Array(MAX_BURST * 3);
  const burstVelocities = new Float32Array(MAX_BURST * 3);
  const burstLives = new Float32Array(MAX_BURST);
  const burstMaxLives = new Float32Array(MAX_BURST);
  for (let i = 0; i < MAX_BURST; i++) {
    burstPositions[i * 3 + 1] = -9999;
  }
  const burstGeo = new THREE.BufferGeometry();
  const burstPosAttr = new THREE.BufferAttribute(burstPositions, 3);
  burstGeo.setAttribute('position', burstPosAttr);
  geometries.push(burstGeo);
  const burstMat = new THREE.PointsMaterial({
    map: texPack.sparkSprite,
    color: 0xffdc88,
    size: 22,
    transparent: true,
    opacity: 0.95,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  materials.push(burstMat);
  const burstPoints = new THREE.Points(burstGeo, burstMat);
  burstPoints.frustumCulled = false;
  burstPoints.visible = false;
  root.add(burstPoints);
  let burstCursor = 0;
  let burstActiveCount = 0;

  // 8. Horus Winged Silhouette in Upper Silence
  const horusMat = new THREE.MeshStandardMaterial({
    color: 0xebe0c6,
    roughness: 0.65,
    metalness: 0.18,
    transparent: true,
    opacity: 0.94,
  });
  materials.push(horusMat);
  const horusGroup = createLayeredHorusWings(horusMat);
  horusGroup.position.set(0, 268, -1120);
  horusGroup.visible = true;
  root.add(horusGroup);
  const horusDisposables = horusGroup.userData.disposables as THREE.BufferGeometry[] | undefined;
  if (horusDisposables) geometries.push(...horusDisposables);
  const horusDisposableMats = horusGroup.userData.disposableMats as THREE.Material[] | undefined;
  if (horusDisposableMats) materials.push(...horusDisposableMats);

  // 9. Witness Falcon Companion beside glider wing (sculpted 3D extruded wings, covert tier, chest & golden eye rings)
  const witnessGroup = new THREE.Group();
  const witnessMat = new THREE.MeshStandardMaterial({
    color: 0x1d1612,
    emissive: new THREE.Color(0x5a3b1d),
    emissiveIntensity: 0.25,
    transparent: true,
    opacity: 0.94,
    roughness: 0.82,
    side: THREE.DoubleSide,
  });
  const witnessRimMat = new THREE.MeshBasicMaterial({
    color: 0xffd788,
    transparent: true,
    opacity: 0.88,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  materials.push(witnessMat, witnessRimMat);

  const witnessBodyGeo = new THREE.CylinderGeometry(0.14, 0.30, 1.95, 10, 4);
  witnessBodyGeo.rotateX(Math.PI / 2);
  {
    const bp = witnessBodyGeo.attributes.position;
    for (let i = 0; i < bp.count; i++) {
      const z = bp.getZ(i);
      const t = (z + 0.975) / 1.95; // 0 tail .. 1 chest/neck
      const profile = Math.sin(t * Math.PI * 0.85) * 0.92 + 0.22;
      bp.setXYZ(i, bp.getX(i) * profile, bp.getY(i) * (profile * 1.1), z);
    }
    witnessBodyGeo.computeVertexNormals();
  }
  const witnessHeadGeo = new THREE.SphereGeometry(0.24, 12, 10);
  const witnessBeakGeo = new THREE.ConeGeometry(0.085, 0.32, 6);
  witnessBeakGeo.rotateX(Math.PI * 0.65);
  const witnessEyeRingGeo = new THREE.TorusGeometry(0.055, 0.015, 6, 12);

  const wWingShape = new THREE.Shape();
  wWingShape.moveTo(0, 0.36);
  wWingShape.quadraticCurveTo(1.18, 0.58, 2.82, 0.08);
  wWingShape.lineTo(2.94, -0.02);
  wWingShape.lineTo(2.42, -0.25);
  wWingShape.quadraticCurveTo(1.25, -0.44, 0.0, -0.35);
  wWingShape.closePath();
  const witnessWingGeo = new THREE.ExtrudeGeometry(wWingShape, {
    depth: 0.045,
    bevelEnabled: true,
    bevelSize: 0.014,
    bevelThickness: 0.014,
    bevelSegments: 2,
    curveSegments: 10,
  });
  witnessWingGeo.rotateX(-Math.PI / 2);

  const wCovertShape = new THREE.Shape();
  wCovertShape.moveTo(0, 0.34);
  wCovertShape.quadraticCurveTo(0.85, 0.44, 1.55, 0.14);
  wCovertShape.quadraticCurveTo(0.75, -0.14, 0, -0.16);
  wCovertShape.closePath();
  const witnessCovertGeo = new THREE.ExtrudeGeometry(wCovertShape, {
    depth: 0.055,
    bevelEnabled: true,
    bevelSize: 0.012,
    bevelThickness: 0.012,
    bevelSegments: 1,
  });
  witnessCovertGeo.rotateX(-Math.PI / 2);

  const wEdgeShape = new THREE.Shape();
  wEdgeShape.moveTo(0, 0.39);
  wEdgeShape.quadraticCurveTo(1.18, 0.62, 2.9, 0.08);
  wEdgeShape.lineTo(2.74, -0.03);
  wEdgeShape.quadraticCurveTo(1.12, 0.48, 0, 0.27);
  wEdgeShape.closePath();
  const witnessRimGeo = new THREE.ShapeGeometry(wEdgeShape, 8);
  witnessRimGeo.rotateX(-Math.PI / 2);

  const wTailShape = new THREE.Shape();
  wTailShape.moveTo(-0.16, 0);
  wTailShape.lineTo(-0.66, -0.98);
  wTailShape.lineTo(-0.24, -0.84);
  wTailShape.lineTo(0, -1.04);
  wTailShape.lineTo(0.24, -0.84);
  wTailShape.lineTo(0.66, -0.98);
  wTailShape.lineTo(0.16, 0);
  wTailShape.closePath();
  const witnessTailGeo = new THREE.ExtrudeGeometry(wTailShape, {
    depth: 0.035,
    bevelEnabled: true,
    bevelSize: 0.01,
    bevelThickness: 0.01,
    bevelSegments: 1,
  });
  witnessTailGeo.rotateX(-Math.PI / 2);

  geometries.push(
    witnessBodyGeo,
    witnessHeadGeo,
    witnessBeakGeo,
    witnessEyeRingGeo,
    witnessWingGeo,
    witnessCovertGeo,
    witnessRimGeo,
    witnessTailGeo
  );

  const witnessBody = new THREE.Mesh(witnessBodyGeo, witnessMat);
  const witnessHeadGroup = new THREE.Group();
  witnessHeadGroup.position.set(0, 0.1, 0.94);
  const witnessHead = new THREE.Mesh(witnessHeadGeo, witnessMat);
  const witnessBeak = new THREE.Mesh(witnessBeakGeo, witnessRimMat);
  witnessBeak.position.set(0, -0.05, 0.26);
  const wEyeL = new THREE.Mesh(witnessEyeRingGeo, witnessRimMat);
  wEyeL.position.set(-0.19, 0.05, 0.08);
  wEyeL.rotation.y = Math.PI / 2;
  const wEyeR = new THREE.Mesh(witnessEyeRingGeo, witnessRimMat);
  wEyeR.position.set(0.19, 0.05, 0.08);
  wEyeR.rotation.y = Math.PI / 2;
  witnessHeadGroup.add(witnessHead, witnessBeak, wEyeL, wEyeR);

  const witnessTail = new THREE.Mesh(witnessTailGeo, witnessMat);
  witnessTail.position.set(0, 0.02, -0.86);

  const witnessWingL = new THREE.Group();
  const wlCore = new THREE.Mesh(witnessWingGeo, witnessMat);
  const wlCovert = new THREE.Mesh(witnessCovertGeo, witnessMat);
  wlCovert.position.y = 0.028;
  const wlRim = new THREE.Mesh(witnessRimGeo, witnessRimMat);
  wlRim.position.y = 0.052;
  witnessWingL.add(wlCore, wlCovert, wlRim);
  witnessWingL.scale.x = -1;

  const witnessWingR = new THREE.Group();
  const wrCore = new THREE.Mesh(witnessWingGeo, witnessMat);
  const wrCovert = new THREE.Mesh(witnessCovertGeo, witnessMat);
  wrCovert.position.y = 0.028;
  const wrRim = new THREE.Mesh(witnessRimGeo, witnessRimMat);
  wrRim.position.y = 0.052;
  witnessWingR.add(wrCore, wrCovert, wrRim);

  witnessGroup.add(witnessBody, witnessHeadGroup, witnessTail, witnessWingL, witnessWingR);
  witnessGroup.visible = false;

  // 10. Part 1 Finale Setpieces (Sunset Backlight Disc, Moving Wing Shadow, Clay Wing-Imprint Fragment, Starry Nile Trace)
  const sunsetCoronaGeo = new THREE.CircleGeometry(700, 48);
  const sunsetDiscGeo = new THREE.CircleGeometry(520, 44);
  const sunsetCoreGeo = new THREE.CircleGeometry(310, 36);
  const sunsetCoronaMat = new THREE.MeshBasicMaterial({
    color: 0xc24818,
    transparent: true,
    opacity: 0.36,
    fog: false,
    depthWrite: false,
  });
  const sunsetDiscMat = new THREE.MeshBasicMaterial({
    color: 0xe4621e,
    fog: false,
  });
  const sunsetCoreMat = new THREE.MeshBasicMaterial({
    color: 0xffc35e,
    fog: false,
  });
  geometries.push(sunsetCoronaGeo, sunsetDiscGeo, sunsetCoreGeo);
  materials.push(sunsetCoronaMat, sunsetDiscMat, sunsetCoreMat);
  const sunsetDiscMesh = new THREE.Group();
  const sunsetCorona = new THREE.Mesh(sunsetCoronaGeo, sunsetCoronaMat);
  sunsetCorona.position.z = -8;
  const sunsetOuter = new THREE.Mesh(sunsetDiscGeo, sunsetDiscMat);
  const sunsetCore = new THREE.Mesh(sunsetCoreGeo, sunsetCoreMat);
  sunsetCore.position.z = 8;
  sunsetDiscMesh.add(sunsetCorona, sunsetOuter, sunsetCore);
  sunsetDiscMesh.position.set(0, 380, -1680);
  sunsetDiscMesh.visible = false;
  root.add(sunsetDiscMesh);

  const horusWingShadowGroup = new THREE.Group();
  const shadowWingGeo = new THREE.PlaneGeometry(520, 175);
  shadowWingGeo.rotateX(-Math.PI / 2);
  const shadowWingMat = new THREE.MeshBasicMaterial({
    color: 0x180903,
    transparent: true,
    opacity: 0.46,
    depthWrite: false,
  });
  geometries.push(shadowWingGeo);
  materials.push(shadowWingMat);
  const shadowWingL = new THREE.Mesh(shadowWingGeo, shadowWingMat);
  shadowWingL.position.set(-230, 0, 0);
  shadowWingL.rotation.y = 0.24;
  const shadowWingR = new THREE.Mesh(shadowWingGeo, shadowWingMat);
  shadowWingR.position.set(230, 0, 0);
  shadowWingR.rotation.y = -0.24;
  horusWingShadowGroup.add(shadowWingL, shadowWingR);
  horusWingShadowGroup.position.set(0, 3.2, -920);
  horusWingShadowGroup.visible = false;
  root.add(horusWingShadowGroup);

  // Clay Fragment with Incised Wing Imprint (Shot 4 interactive point 1 at foot of Set's mound)
  const clayTestimonyGroup = new THREE.Group();
  clayTestimonyGroup.position.set(
    FINALE_CLAY_INSPECT_POS.x,
    FINALE_CLAY_INSPECT_POS.y,
    FINALE_CLAY_INSPECT_POS.z
  );
  const clayMoundGeo = new THREE.CylinderGeometry(11, 22, 14, 12);
  const clayShardShape = new THREE.Shape();
  clayShardShape.moveTo(-6.2, -3.4);
  clayShardShape.lineTo(-4.8, 3.8);
  clayShardShape.lineTo(1.2, 4.9);
  clayShardShape.lineTo(6.4, 2.2);
  clayShardShape.lineTo(5.2, -4.1);
  clayShardShape.lineTo(-1.4, -4.8);
  clayShardShape.closePath();
  const clayShardGeo = new THREE.ExtrudeGeometry(clayShardShape, {
    depth: 1.5,
    bevelEnabled: true,
    bevelSize: 0.45,
    bevelThickness: 0.35,
    bevelSegments: 2,
  });
  clayShardGeo.rotateX(-Math.PI / 2);
  clayShardGeo.translate(0, -0.75, 0);

  const clayImprintShape = new THREE.Shape();
  clayImprintShape.moveTo(-3.8, -0.4);
  clayImprintShape.quadraticCurveTo(0.2, 1.8, 4.2, -0.2);
  clayImprintShape.quadraticCurveTo(0.4, 0.4, -3.8, -1.2);
  clayImprintShape.closePath();
  const clayImprintGeo = new THREE.ExtrudeGeometry(clayImprintShape, {
    depth: 0.42,
    bevelEnabled: true,
    bevelSize: 0.08,
    bevelThickness: 0.08,
    bevelSegments: 1,
  });
  clayImprintGeo.rotateX(-Math.PI / 2);

  const clayFeatherRibGeo = new THREE.BoxGeometry(1.85, 0.25, 0.28);
  const clayBeaconGeo = new THREE.CylinderGeometry(8.5, 12.5, 42, 18, 4, true);
  geometries.push(clayMoundGeo, clayShardGeo, clayImprintGeo, clayFeatherRibGeo, clayBeaconGeo);

  const clayMoundMat = new THREE.MeshStandardMaterial({ color: 0xa65c2e, roughness: 0.95 });
  const clayShardMat = new THREE.MeshStandardMaterial({ color: 0xc97b49, roughness: 0.86 });
  const clayImprintMat = new THREE.MeshStandardMaterial({ color: 0x3b1e0c, roughness: 0.9 });
  const clayMirageUniforms = {
    uTime: { value: 0 },
    uOpacity: { value: 0.85 },
  };
  const clayMirageMat = new THREE.ShaderMaterial({
    uniforms: clayMirageUniforms,
    vertexShader: UPDRAFT_VERTEX_SHADER,
    fragmentShader: MIRAGE_HAZE_FRAGMENT_SHADER,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  materials.push(clayMoundMat, clayShardMat, clayImprintMat, clayMirageMat);

  const clayMound = new THREE.Mesh(clayMoundGeo, clayMoundMat);
  clayMound.position.y = -8;
  const clayShard = new THREE.Mesh(clayShardGeo, clayShardMat);
  clayShard.position.y = -0.2;
  clayShard.rotation.set(0.24, 0.35, -0.08);
  const clayImprint = new THREE.Mesh(clayImprintGeo, clayImprintMat);
  clayImprint.position.set(0, 0.68, 0.15);
  clayShard.add(clayImprint);
  for (let r = 0; r < 4; r++) {
    const rib = new THREE.Mesh(clayFeatherRibGeo, clayImprintMat);
    rib.position.set(-2.1 + r * 1.45, 0.72, 0.35 + (r % 2) * 0.25);
    rib.rotation.y = 0.42 - r * 0.16;
    clayShard.add(rib);
  }
  const clayBeacon = new THREE.Mesh(clayBeaconGeo, clayMirageMat);
  clayBeacon.position.y = 14;
  clayTestimonyGroup.add(clayMound, clayShard, clayBeacon);
  clayTestimonyGroup.visible = false;
  root.add(clayTestimonyGroup);

  // Starry Nile Trace (Shot 4 interactive point 2 above northern horizon)
  const starryNileHintGroup = new THREE.Group();
  starryNileHintGroup.position.set(
    FINALE_STAR_INSPECT_POS.x,
    FINALE_STAR_INSPECT_POS.y,
    FINALE_STAR_INSPECT_POS.z
  );
  const starArcCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-42, -8, 12),
    new THREE.Vector3(-18, 6, 4),
    new THREE.Vector3(0, 12, 0),
    new THREE.Vector3(20, 5, -4),
    new THREE.Vector3(44, -9, -12),
  ]);
  const starArcGeo = new THREE.TubeGeometry(starArcCurve, 40, 0.85, 8, false);
  const starNodeGeo = new THREE.OctahedronGeometry(3.2, 0);
  const starHaloRingGeo = new THREE.TorusGeometry(5.2, 0.35, 6, 20);
  const starArcMat = new THREE.MeshStandardMaterial({
    color: 0xffdfa0,
    emissive: new THREE.Color(0xf2b857),
    emissiveIntensity: 0.72,
    roughness: 0.4,
    transparent: true,
    opacity: 0.86,
  });
  geometries.push(starArcGeo, starNodeGeo, starHaloRingGeo);
  materials.push(starArcMat);

  const starArcMesh = new THREE.Mesh(starArcGeo, starArcMat);
  starryNileHintGroup.add(starArcMesh);
  const starNodePoints = starArcCurve.getPoints(6);
  for (let i = 0; i < starNodePoints.length; i++) {
    const pt = starNodePoints[i];
    const starMesh = new THREE.Mesh(starNodeGeo, starArcMat);
    starMesh.position.copy(pt);
    const haloRing = new THREE.Mesh(starHaloRingGeo, starArcMat);
    haloRing.position.copy(pt);
    haloRing.rotation.set(i * 0.45, i * 0.65, 0);
    starryNileHintGroup.add(starMesh, haloRing);
  }
  starryNileHintGroup.visible = false;
  root.add(starryNileHintGroup);

  let frozenPhaseTime = 0;
  let lastCrownLit: boolean | null = null;
  let lastDebrisTime = -1;
  let lastDebrisSettling = false;
  let lastDebrisSettleFrac = -1;
  let prevGliderX: number | null = null;
  let smoothGliderVelX = 0;

  return {
    root,
    witnessGroup,
    update: (
      time,
      dt,
      bossPhase,
      witnessVisible,
      gliderPos,
      _difficulty,
      bossState,
      finaleState
    ) => {
      const inFinale = Boolean(finaleState?.active);
      // Frozen stillness ONLY happens during Phase 3B (after Crown Breach) when not in Finale
      const isFrozen = bossPhase === 3 && Boolean(bossState?.crownBroken) && !inFinale;
      const freezeScalar = isFrozen ? 1.0 : 0.0;
      if (!isFrozen) {
        frozenPhaseTime += dt;
      }

      const tele = bossState?.telegraphProgress ?? 0;
      const shockTeleActive =
        !inFinale && bossPhase < 3 && bossState?.shockwaveStage === 'telegraph';
      const shockWaveActive =
        !inFinale && bossPhase < 3 && bossState?.shockwaveStage === 'expanding';
      const leftArmStage = bossState?.leftArm.stage;
      const rightArmStage = bossState?.rightArm.stage;
      const armCharge = Math.max(
        leftArmStage === 'sweep' ? 1.0 : leftArmStage === 'telegraph' ? 0.72 : 0,
        rightArmStage === 'sweep' ? 1.0 : rightArmStage === 'telegraph' ? 0.72 : 0
      );
      const bossCharge =
        inFinale || isFrozen
          ? 0.0
          : Math.min(1.0, Math.max(tele, shockWaveActive ? 1.0 : shockTeleActive ? 0.85 : 0, armCharge));

      skyUniforms.uTime.value = frozenPhaseTime;
      skyUniforms.uPhase.value = inFinale ? 3 : bossPhase;
      skyUniforms.uFreeze.value = freezeScalar;
      skyUniforms.uEyeDarken.value = inFinale
        ? finaleState?.shot === 'horus_rise'
          ? 0.52
          : finaleState?.shot === 'settle'
            ? finaleState.setSettleFraction * 0.25
            : 0.36
        : Math.max(tele * 0.6, bossPhase === 3 && !bossState?.crownBroken ? 0.35 : 0);

      wallUniforms.uTime.value = frozenPhaseTime;
      wallUniforms.uFreeze.value = freezeScalar;
      bossMats.uniforms.uBossTime.value = frozenPhaseTime;
      bossMats.uniforms.uBossFreeze.value = freezeScalar;
      bossMats.uniforms.uBossCharge.value = bossCharge;
      bossMats.uniforms.uBossRimStrength.value = inFinale ? 0.52 : 0.82;

      bossMats.eyeUniforms.uTime.value = frozenPhaseTime;
      bossMats.eyeUniforms.uFreeze.value = freezeScalar;
      bossMats.eyeUniforms.uExtinguished.value = inFinale
        ? finaleState?.shot === 'settle'
          ? 0.35 + finaleState.setSettleFraction * 0.6
          : 0.95
        : bossState?.crownBroken
          ? 1.0
          : 0.0;
      bossMats.eyeUniforms.uAlert.value = !inFinale && (bossPhase === 3 || bossCharge > 0.2) ? Math.max(0.5, bossCharge) : 0.22;

      // Forehead Crown / Third-Eye glow during Phase 3A before shattering
      const crownLit = !inFinale && bossPhase === 3 && !bossState?.crownBroken;
      if (crownLit !== lastCrownLit) {
        lastCrownLit = crownLit;
        bossMats.foreheadSlitMat.color.setHex(crownLit ? 0xffd066 : 0x070201);
      }

      // Spin Was-staff vortex crystal & counter-rotating solar astrolabe rings
      if (!isFrozen) {
        sculpture.wasCrystal.rotation.y = frozenPhaseTime * (1.8 + bossCharge * 2.2);
        sculpture.wasCrystal.rotation.x = Math.sin(frozenPhaseTime * 1.4) * 0.18;
        sculpture.wasAstrolabeOuter.rotation.y = frozenPhaseTime * 1.1;
        sculpture.wasAstrolabeOuter.rotation.x = Math.PI * 0.3 + Math.sin(frozenPhaseTime * 0.8) * 0.35;
        sculpture.wasAstrolabeInner.rotation.y = -frozenPhaseTime * 1.85;
        sculpture.wasAstrolabeInner.rotation.z = frozenPhaseTime * 1.25;
      }

      pillarUniforms.uTime.value = frozenPhaseTime;
      pillarUniforms.uFreeze.value = freezeScalar;
      sideUpdraftUniforms.uTime.value = frozenPhaseTime;
      sideUpdraftUniforms.uFreeze.value = freezeScalar;

      sculpture.nostrilJetL.visible = !inFinale && bossPhase >= 2 && !bossState?.crownBroken;
      sculpture.nostrilJetR.visible = !inFinale && bossPhase >= 2 && !bossState?.crownBroken;
      if (sculpture.nostrilJetL.visible) {
        const flare = 0.8 + Math.sin(frozenPhaseTime * 5) * 0.2;
        sculpture.nostrilJetL.scale.setScalar(flare);
        sculpture.nostrilJetR.scale.setScalar(flare);
      }

      // Colossal Full-Body Set sinks by -348m during Shot 1 'settle' so upper face & brow rest on desert floor!
      const targetColossusY = inFinale
        ? finaleState?.shot === 'settle'
          ? -348 * finaleState.setSettleFraction
          : -348
        : 0;
      if (inFinale && finaleState?.shot !== 'settle' && finaleState && finaleState.shotElapsedSec < 0.25) {
        colossusGroup.position.y = targetColossusY;
      } else {
        colossusGroup.position.y = THREE.MathUtils.lerp(
          colossusGroup.position.y,
          targetColossusY,
          1 - Math.exp(-(inFinale ? 2.6 : 3.2) * dt)
        );
      }
      // Living Predator Spine Posture: Forward Hunch, Pelvis-Shoulders Counter-Twist, Spring Bob, Predictive Head Look & Nemes Wind
      colossusGroup.rotation.y = 0;
      const breathWave = Math.sin(frozenPhaseTime * 0.78) * 0.5 + 0.5;
      const breathSmooth = breathWave * breathWave * (3 - 2 * breathWave);
      const breathLift = isFrozen || inFinale ? 0 : breathSmooth * 4.5;
      const springBob =
        isFrozen || inFinale ? 0 : Math.sin(frozenPhaseTime * 1.56) * 3.0 + breathLift * 0.72;

      const safeDt = Math.max(1e-4, dt);
      const rawVelX = prevGliderX !== null ? (gliderPos.x - prevGliderX) / safeDt : 0;
      prevGliderX = gliderPos.x;
      if (!isFrozen && !inFinale) {
        smoothGliderVelX = THREE.MathUtils.damp(
          smoothGliderVelX,
          THREE.MathUtils.clamp(rawVelX, -280, 280),
          6.5,
          dt
        );
      } else {
        smoothGliderVelX = THREE.MathUtils.damp(smoothGliderVelX, 0, 5.0, dt);
      }

      const gliderBearing = THREE.MathUtils.clamp(
        Math.atan2(gliderPos.x - SET_COLOSSUS_POS.x, Math.max(95, gliderPos.z - SET_COLOSSUS_POS.z)),
        -0.44,
        0.44
      );
      const lookLead = (smoothGliderVelX / 280) * 0.14;

      // Predatory forward hunch in combat (relaxes cleanly to 0 during finale 'settle')
      const basePredatorPitch = inFinale ? 0 : 0.135;
      let attackYaw = 0;
      let attackPitch = 0;
      let pelvisRollTarget = 0;
      let pelvisYawTarget = 0;
      let headYawTarget = 0;
      let headPitchTarget = 0;

      if (!inFinale && !isFrozen && bossState) {
        if (leftArmStage === 'telegraph') {
          attackYaw = -0.11 * (bossState.leftArm.timer / Math.max(0.1, bossState.leftArm.duration));
          attackPitch = -0.055;
        } else if (leftArmStage === 'sweep') {
          attackYaw = 0.14;
          attackPitch = 0.085;
        } else if (rightArmStage === 'telegraph') {
          attackYaw = 0.105 * (bossState.rightArm.timer / Math.max(0.1, bossState.rightArm.duration));
          attackPitch = -0.05;
        } else if (rightArmStage === 'sweep') {
          attackYaw = -0.13;
          attackPitch = 0.08;
        } else {
          attackYaw = Math.sin(frozenPhaseTime * 0.44) * 0.036;
          attackPitch = breathSmooth * 0.024;
        }

        // Spinal counter-twist: hips coil slightly counter to torso & tracking direction
        pelvisYawTarget = THREE.MathUtils.clamp(gliderBearing * 0.16 - attackYaw * 0.42, -0.18, 0.18);
        pelvisRollTarget = Math.sin(frozenPhaseTime * 0.78) * 0.022 - attackYaw * 0.12;
        const targetTorsoYaw = THREE.MathUtils.clamp(gliderBearing * 0.36 + attackYaw, -0.34, 0.34);

        headYawTarget = THREE.MathUtils.clamp(gliderBearing * 0.56 + lookLead - targetTorsoYaw * 0.55, -0.40, 0.40);
        const relGliderY = gliderPos.y - 365;
        headPitchTarget = THREE.MathUtils.clamp(-relGliderY / 950 + 0.04, -0.12, 0.14);

        const spineLambda = 3.8;
        sculpture.pelvisGroup.position.y = THREE.MathUtils.damp(
          sculpture.pelvisGroup.position.y,
          184 + springBob,
          6.0,
          dt
        );
        sculpture.pelvisGroup.rotation.y = THREE.MathUtils.damp(
          sculpture.pelvisGroup.rotation.y,
          pelvisYawTarget,
          spineLambda,
          dt
        );
        sculpture.pelvisGroup.rotation.z = THREE.MathUtils.damp(
          sculpture.pelvisGroup.rotation.z,
          pelvisRollTarget,
          spineLambda,
          dt
        );

        sculpture.upperBodyGroup.position.y = 206 - 184 + breathLift * 0.42;
        sculpture.upperBodyGroup.rotation.y = THREE.MathUtils.damp(
          sculpture.upperBodyGroup.rotation.y,
          targetTorsoYaw - pelvisYawTarget,
          spineLambda,
          dt
        );
        sculpture.upperBodyGroup.rotation.x = THREE.MathUtils.damp(
          sculpture.upperBodyGroup.rotation.x,
          basePredatorPitch + attackPitch,
          spineLambda,
          dt
        );

        sculpture.faceBossGroup.rotation.y = THREE.MathUtils.damp(
          sculpture.faceBossGroup.rotation.y,
          headYawTarget,
          5.6,
          dt
        );
        sculpture.faceBossGroup.rotation.x = THREE.MathUtils.damp(
          sculpture.faceBossGroup.rotation.x,
          headPitchTarget,
          4.8,
          dt
        );
      } else if (inFinale) {
        const finaleLambda = 3.5;
        sculpture.pelvisGroup.position.y = THREE.MathUtils.damp(sculpture.pelvisGroup.position.y, 184, finaleLambda, dt);
        sculpture.pelvisGroup.rotation.y = THREE.MathUtils.damp(sculpture.pelvisGroup.rotation.y, 0, finaleLambda, dt);
        sculpture.pelvisGroup.rotation.z = THREE.MathUtils.damp(sculpture.pelvisGroup.rotation.z, 0, finaleLambda, dt);
        sculpture.upperBodyGroup.position.y = 206 - 184;
        sculpture.upperBodyGroup.rotation.y = THREE.MathUtils.damp(sculpture.upperBodyGroup.rotation.y, 0, finaleLambda, dt);
        sculpture.upperBodyGroup.rotation.x = THREE.MathUtils.damp(sculpture.upperBodyGroup.rotation.x, 0, finaleLambda, dt);
        sculpture.faceBossGroup.rotation.y = THREE.MathUtils.damp(sculpture.faceBossGroup.rotation.y, 0, finaleLambda, dt);
        sculpture.faceBossGroup.rotation.x = THREE.MathUtils.damp(sculpture.faceBossGroup.rotation.x, 0, finaleLambda, dt);
      }

      // Desert storm wind ripple on Set's Nemes headdress lappets
      if (!isFrozen) {
        const windAmp = inFinale ? 0.014 : 0.052 + bossCharge * 0.045;
        const windFreq = inFinale ? 1.15 : 2.35 + bossCharge * 1.2;
        sculpture.nemesLGroup.rotation.z = Math.sin(frozenPhaseTime * windFreq) * windAmp;
        sculpture.nemesLGroup.rotation.x = Math.cos(frozenPhaseTime * windFreq * 0.78) * windAmp * 0.6;
        sculpture.nemesRGroup.rotation.z = -Math.sin(frozenPhaseTime * windFreq + 1.1) * windAmp;
        sculpture.nemesRGroup.rotation.x = Math.cos(frozenPhaseTime * windFreq * 0.78 + 1.4) * windAmp * 0.6;
      }

      const leftArmLift = bossState ? Math.max(-18, Math.min(28, (bossState.leftArm.shoulderPos.y - 318) * 0.45)) : 0;
      const rightArmLift = bossState ? Math.max(-18, Math.min(28, (bossState.rightArm.shoulderPos.y - 318) * 0.45)) : 0;
      sculpture.pauldronL.position.y = 326 - 206 + breathLift * 0.45 + leftArmLift * 0.35;
      sculpture.pauldronL.rotation.z = -leftArmLift * 0.008;
      sculpture.pauldronR.position.y = 326 - 206 + breathLift * 0.45 + rightArmLift * 0.35;
      sculpture.pauldronR.rotation.z = rightArmLift * 0.008;

      // Update world matrices once so shoulderAnchorL/R provide exact deltoid-locked socket coords
      colossusGroup.updateMatrixWorld(true);

      const mouthOpenY = inFinale
        ? 0.14
        : shockTeleActive || shockWaveActive
          ? 0.95 + Math.sin(frozenPhaseTime * 6.0) * 0.2
          : 0.24;
      sculpture.mouthChasm.scale.y = THREE.MathUtils.lerp(
        sculpture.mouthChasm.scale.y,
        mouthOpenY,
        1 - Math.exp(-6 * dt)
      );
      sculpture.mouthInnerGlow.visible = !inFinale && !bossState?.crownBroken && (bossPhase >= 2 || shockTeleActive);
      sculpture.mouthInnerGlow.scale.y = sculpture.mouthChasm.scale.y * 0.65;

      // Sync Left & Right Sculpted Arms with Damped Colossus Follow-Through + Phasic Claw Finger Wave
      const syncArmRig = (
        rig: typeof leftArmRig,
        kin: SetBossState['leftArm'] | undefined,
        anchorObj: THREE.Object3D,
        isStaffSide: boolean
      ) => {
        if (inFinale || !kin) {
          rig.armGroup.visible = false;
          return;
        }
        rig.armGroup.visible = true;

        const s = isStaffSide ? 1 : -1;
        anchorObj.getWorldPosition(_shAnchorWorld);
        const shTargetX = _shAnchorWorld.x + (kin.shoulderPos.x - s * 158);
        const shTargetY = _shAnchorWorld.y + (kin.shoulderPos.y - 318);
        const shTargetZ = _shAnchorWorld.z + (kin.shoulderPos.z + 754);

        const isSweeping = kin.stage === 'sweep';
        const isTele = kin.stage === 'telegraph';
        const shLambda = isSweeping ? 22 : 11.5;
        const elLambda = isSweeping ? 22 : 10.5;
        const haLambda = isSweeping ? 28 : 13.5;

        if (!isFrozen) {
          rig.lagSh.x = THREE.MathUtils.damp(rig.lagSh.x, shTargetX, shLambda, dt);
          rig.lagSh.y = THREE.MathUtils.damp(rig.lagSh.y, shTargetY, shLambda, dt);
          rig.lagSh.z = THREE.MathUtils.damp(rig.lagSh.z, shTargetZ, shLambda, dt);

          rig.lagEl.x = THREE.MathUtils.damp(rig.lagEl.x, kin.elbowPos.x, elLambda, dt);
          rig.lagEl.y = THREE.MathUtils.damp(rig.lagEl.y, kin.elbowPos.y, elLambda, dt);
          rig.lagEl.z = THREE.MathUtils.damp(rig.lagEl.z, kin.elbowPos.z, elLambda, dt);

          rig.lagHa.x = THREE.MathUtils.damp(rig.lagHa.x, kin.handPos.x, haLambda, dt);
          rig.lagHa.y = THREE.MathUtils.damp(rig.lagHa.y, kin.handPos.y, haLambda, dt);
          rig.lagHa.z = THREE.MathUtils.damp(rig.lagHa.z, kin.handPos.z, haLambda, dt);
        }

        _armSh.copy(rig.lagSh);
        _armEl.copy(rig.lagEl);
        _armHa.copy(rig.lagHa);

        rig.shoulderJoint.position.copy(_armSh);
        rig.shoulderJoint.lookAt(_armEl);

        const upperLen = Math.max(1, _armSh.distanceTo(_armEl));
        rig.upperGroup.position.copy(_armSh).add(_armEl).multiplyScalar(0.5);
        rig.upperGroup.scale.set(1, 1, upperLen);
        rig.upperGroup.lookAt(_armEl);

        // Orient smooth elbow along bend bisector
        _armDirIn.subVectors(_armEl, _armSh).normalize();
        _armDirOut.subVectors(_armHa, _armEl).normalize();
        _armBisector.subVectors(_armDirIn, _armDirOut);
        if (_armBisector.lengthSq() < 1e-4) {
          _armBisector.set(s * 0.5, -0.7, -0.4);
        }
        _armBisector.normalize();
        rig.elbowGroup.position.copy(_armEl);
        _armLook.copy(_armEl).add(_armDirOut);
        rig.elbowGroup.up.copy(_armBisector);
        rig.elbowGroup.lookAt(_armLook);

        const foreLen = Math.max(1, _armEl.distanceTo(_armHa));
        rig.forearmGroup.position.copy(_armEl).add(_armHa).multiplyScalar(0.5);
        rig.forearmGroup.scale.set(1, 1, foreLen);
        rig.forearmGroup.up.copy(_armBisector);
        rig.forearmGroup.lookAt(_armHa);

        // Wrist & Paw Orientation + Articulated Living Phasic Finger/Thumb Curl
        rig.handGroup.position.copy(_armHa);
        if (isStaffSide) {
          _armUpHint.set(-0.55, 0.35, 0.75).normalize();
        } else {
          _armUpHint.set(0.32, 0.86, 0.39).normalize();
        }
        rig.handGroup.up.copy(_armUpHint);
        _armLook.copy(_armHa).add(_armDirOut);
        rig.handGroup.lookAt(_armLook);

        let targetCurl = 0.45;
        if (isStaffSide) {
          targetCurl = isTele ? 1.15 : isSweeping ? 1.24 : 1.08;
        } else if (shockTeleActive || shockWaveActive) {
          targetCurl = shockTeleActive ? 0.14 : 1.15;
        } else if (isTele) {
          const p = Math.min(1, kin.timer / Math.max(0.1, kin.duration));
          targetCurl = p < 0.55 ? 0.16 : THREE.MathUtils.lerp(0.16, 1.05, (p - 0.55) / 0.45);
        } else if (isSweeping) {
          targetCurl = 1.24;
        } else {
          targetCurl = 0.44 + breathSmooth * 0.18;
        }

        if (!isFrozen) {
          rig.lagCurl = THREE.MathUtils.damp(rig.lagCurl, targetCurl, 9.0, dt);
        }
        const thumbWave = isStaffSide ? 0 : Math.sin(frozenPhaseTime * 2.1 + 0.6) * 0.08;
        rig.thumbPivot.rotation.x = (rig.lagCurl + thumbWave) * 0.72;
        rig.thumbMidPivot.rotation.x = (rig.lagCurl + thumbWave * 1.15) * 0.68;

        const openFactor = Math.max(0, 1 - Math.min(1, rig.lagCurl / 1.05));
        for (let f = 0; f < rig.fingers.length; f++) {
          // Living phasic finger wave sweeping across digits during idle/telegraph
          const phasicWave = isStaffSide
            ? Math.sin(frozenPhaseTime * 1.6 - f * 0.7) * 0.035
            : Math.sin(frozenPhaseTime * 2.5 - f * 0.85) * (0.14 + openFactor * 0.06);
          const c = Math.max(0.08, rig.lagCurl + phasicWave);
          rig.fingers[f].knucklePivot.rotation.x = c * 1.12;
          rig.fingers[f].knucklePivot.rotation.z = (f - 1.5) * (0.03 + openFactor * 0.085);
          rig.fingers[f].midPivot.rotation.x = Math.max(0.08, c + phasicWave * 0.35) * 0.94;
        }

        // Synchronize Was-staff position & tilt directly with the anatomical left (+X) hand!
        if (isStaffSide) {
          const liftTarget = isTele || isSweeping ? 1.0 : 0.0;
          if (!isFrozen) {
            rig.lagStaffLift = THREE.MathUtils.damp(rig.lagStaffLift, liftTarget, 8.5, dt);
          }
          _staffGripLocal.set(
            _armHa.x - SET_COLOSSUS_POS.x,
            _armHa.y - colossusGroup.position.y,
            _armHa.z - SET_COLOSSUS_POS.z
          );
          // Grounded fork anchor vs swung swept shaft direction
          _staffBase.set(262, 0, 52);
          _staffDir.subVectors(_staffGripLocal, _staffBase).normalize();
          _staffSweepDir.set(
            isTele ? 0.28 : -0.45,
            0.82,
            isTele ? -0.48 : 0.35
          ).normalize();
          _staffDir.lerp(_staffSweepDir, rig.lagStaffLift).normalize();

          // Shaft passes right through palm center at height 288 along local +Y!
          _staffBase.copy(_staffGripLocal).addScaledVector(_staffDir, -288);
          if (rig.lagStaffLift < 0.08) {
            _staffBase.y = 0;
          }
          sculpture.wasStaffGroup.position.copy(_staffBase);
          _staffQuat.setFromUnitVectors(_worldUp, _staffDir);
          _staffYawQuat.setFromAxisAngle(_worldUp, -0.18);
          sculpture.wasStaffGroup.quaternion.copy(_staffQuat).multiply(_staffYawQuat);
        }

        if (kin.stage === 'sweep') {
          rig.veinMat.color.setHex(0xff5e24);
          rig.veinMat.emissive.setHex(0xff3b0a);
          rig.veinMat.emissiveIntensity = 0.72;
        } else if (kin.stage === 'telegraph') {
          rig.veinMat.color.setHex(0xf29f38);
          rig.veinMat.emissive.setHex(0xd96b14);
          rig.veinMat.emissiveIntensity = 0.45;
        } else {
          rig.veinMat.color.setHex(0x8f4318);
          rig.veinMat.emissive.setHex(0x521d04);
          rig.veinMat.emissiveIntensity = 0.14;
        }
      };

      syncArmRig(leftArmRig, bossState?.leftArm, shoulderAnchorL, false);
      syncArmRig(rightArmRig, bossState?.rightArm, shoulderAnchorR, true);

      // Sync 7 Weak-Point Fissure Beacons with proximity anticipation pulse & orbiting lotus cage
      const wps = bossState?.weakPoints ?? [];
      for (let i = 0; i < weakPointBeacons.length; i++) {
        const b = weakPointBeacons[i];
        const wp = wps[i];
        if (!inFinale && wp && wp.phase === bossPhase && !wp.broken) {
          b.group.visible = true;
          b.group.position.set(wp.pos.x, wp.pos.y, wp.pos.z);
          const distToGlider = Math.hypot(
            wp.pos.x - gliderPos.x,
            wp.pos.y - gliderPos.y,
            wp.pos.z - gliderPos.z
          );
          const prox = THREE.MathUtils.clamp(1 - distToGlider / 260, 0, 1);
          const pulse = 1.0 + prox * 0.16 + Math.sin(frozenPhaseTime * (4.5 + prox * 3.0) + i) * (0.14 + prox * 0.09);
          b.crystal.scale.setScalar(pulse);
          b.crystal.rotation.y = frozenPhaseTime * (1.8 + prox * 2.2) + i;
          b.ring.rotation.x = Math.sin(frozenPhaseTime * 1.4 + i) * 0.35;
          b.ring.rotation.y = frozenPhaseTime * (1.2 + prox * 1.4) + i;
          b.ring.scale.setScalar((wp.phase === 3 ? 1.25 : 1.0) * (1.0 + prox * 0.12));
          b.cage.rotation.z = -frozenPhaseTime * (2.1 + prox * 2.5) + i * 0.7;
          b.cage.scale.setScalar(1.0 + prox * 0.24);
        } else {
          b.group.visible = false;
        }
      }

      // Sync 3 Forged Sand Spears with high-speed barrel roll
      const activeSpears = bossState?.sandSpears ?? [];
      for (let i = 0; i < sandSpearMeshes.length; i++) {
        const mesh = sandSpearMeshes[i];
        const sp = activeSpears[i];
        if (!inFinale && sp) {
          mesh.visible = true;
          mesh.position.set(sp.pos.x, sp.pos.y, sp.pos.z);
          mesh.lookAt(sp.pos.x + sp.vel.x, sp.pos.y + sp.vel.y, sp.pos.z + sp.vel.z);
          mesh.rotateZ(time * 6.5 + i);
          const scalePulse = sp.stage === 'telegraph' ? 0.8 + Math.sin(time * 16) * 0.25 : 1.15;
          mesh.scale.setScalar(scalePulse);
        } else {
          mesh.visible = false;
        }
      }

      // Unused legacy Phase 1 beams stay hidden cleanly
      topDownColumn.visible = false;
      ventL.visible = false;
      ventR.visible = false;
      phase2BlastWall.visible = false;

      // 4 Sandstone Mesas (high-speed skim ramps to nullify stride sand shockwave)
      const activeRidges = bossState?.ridges ?? SET_ROCK_RIDGES;
      const shockCueActive = shockTeleActive || shockWaveActive;

      mirageUniforms.uTime.value = frozenPhaseTime;
      mirageUniforms.uOpacity.value = shockCueActive ? 0.65 : 0.0;

      for (let i = 0; i < rockRidgeVisuals.length; i++) {
        const rv = rockRidgeVisuals[i];
        const ridge = activeRidges[i];
        if (!ridge) continue;
        if (rv.targetPos.x !== ridge.pos.x || rv.targetPos.z !== ridge.pos.z) {
          const frame = getRidgeLeewardFrame(ridge);
          rv.targetPos.set(ridge.pos.x, 0, ridge.pos.z);
          rv.group.position.set(ridge.pos.x, 0, ridge.pos.z);
          rv.group.lookAt(ridge.pos.x + frame.leewardX * 100, 0, ridge.pos.z + frame.leewardZ * 100);
        }
        rv.hazeVeil.visible = shockCueActive;
      }

      // Expanding Radial Stride Sand Shockwave from Set's feet
      mouthRingWave.visible = shockWaveActive || shockTeleActive;
      if (shockWaveActive) {
        const waveR = Math.max(150, bossState?.mouthWaveRadius ?? 175);
        mouthRingWave.position.set(SET_MOUTH_ORIGIN.x, 0, SET_MOUTH_ORIGIN.z);
        mouthRingWave.scale.set(waveR, 0.72, waveR);
        mouthRingMat.opacity = 0.56;
      } else if (shockTeleActive) {
        const prepR = 130 + Math.sin(frozenPhaseTime * 5) * 20;
        mouthRingWave.position.set(SET_MOUTH_ORIGIN.x, 0, SET_MOUTH_ORIGIN.z);
        mouthRingWave.scale.set(prepR, 0.35, prepR);
        mouthRingMat.opacity = 0.28;
      }

      // Foot Catapult Plumes (active all through active Hit-and-Run phases) + Central Catapult
      const catapultsVisible = !inFinale && !isFrozen && Boolean(bossState?.pillarActive);
      centralPillar.visible = catapultsVisible && bossPhase >= 2;
      updraftW.visible = !inFinale && !isFrozen;
      updraftE.visible = !inFinale && !isFrozen;

      // Storm wall fades out gently in Shot 1 as sand curtains settle
      stormWallMesh.visible = !inFinale || finaleState?.shot === 'settle';

      // Levitating fractured monolith boulders orbiting inside Set's gravitational storm field
      const settlingFinale = inFinale && finaleState?.shot === 'settle';
      const settleFallFrac = finaleState?.setSettleFraction ?? 0;
      debrisInst.visible = !inFinale || settlingFinale;
      if (
        debrisInst.visible &&
        (frozenPhaseTime !== lastDebrisTime ||
          settlingFinale !== lastDebrisSettling ||
          (settlingFinale && settleFallFrac !== lastDebrisSettleFrac))
      ) {
        lastDebrisTime = frozenPhaseTime;
        lastDebrisSettling = settlingFinale;
        lastDebrisSettleFrac = settleFallFrac;
        for (let i = 0; i < MAX_DEBRIS; i++) {
          const a0 = debrisSeeds[i * 4 + 0];
          const spd = debrisSeeds[i * 4 + 1];
          const sc = debrisSeeds[i * 4 + 2] * (settlingFinale ? Math.max(0.05, 1 - settleFallFrac) : 1);
          const rad = debrisSeeds[i * 4 + 3];
          const phase = (frozenPhaseTime * 0.26 * spd + a0) % 1.0;

          const ang = a0 + (settlingFinale ? frozenPhaseTime * spd * 0.08 : frozenPhaseTime * spd * 0.52);
          const fallY = settlingFinale
            ? Math.max(-20, 420 * (1 - ((settleFallFrac * 1.15 + i * 0.03) % 1.0)))
            : 28 + ((i * 23 + frozenPhaseTime * 18 * spd) % 415);
          _debrisDummy.position.set(
            Math.cos(ang) * (rad + phase * 110),
            fallY,
            SET_COLOSSUS_POS.z + Math.sin(ang) * (rad * 0.72)
          );
          _debrisDummy.rotation.set(
            frozenPhaseTime * spd * 1.4 + i,
            frozenPhaseTime * spd * 1.1,
            i * 0.7
          );
          _debrisDummy.scale.setScalar(Math.max(0.25, sc * Math.sin(phase * Math.PI)));
          _debrisDummy.updateMatrix();
          debrisInst.setMatrixAt(i, _debrisDummy.matrix);
        }
        debrisInst.instanceMatrix.needsUpdate = true;
      }

      // Multi-layered Tornado Funnel Shaders, 1,800 GPU Sand/Obsidian Shards & Storm Lightning
      vortexAtmos.funnelGroup.position.y = colossusGroup.position.y;
      vortexAtmos.lightningGroup.position.y = colossusGroup.position.y;
      vortexAtmos.updateAtmosphere(
        frozenPhaseTime,
        isFrozen,
        inFinale,
        settleFallFrac,
        bossCharge
      );

      if (burstActiveCount > 0) {
        let stillAlive = 0;
        let maxFrac = 0;
        const drag = Math.exp(-2.2 * dt);
        for (let i = 0; i < MAX_BURST; i++) {
          const rem = burstLives[i];
          if (rem <= 0) continue;
          const nextLife = rem - dt;
          if (nextLife <= 0) {
            burstLives[i] = 0;
            burstPositions[i * 3 + 1] = -9999;
            continue;
          }
          burstLives[i] = nextLife;
          const i3 = i * 3;
          burstVelocities[i3 + 0] *= drag;
          burstVelocities[i3 + 1] = burstVelocities[i3 + 1] * drag - 26 * dt;
          burstVelocities[i3 + 2] *= drag;
          burstPositions[i3 + 0] += burstVelocities[i3 + 0] * dt;
          burstPositions[i3 + 1] += burstVelocities[i3 + 1] * dt;
          burstPositions[i3 + 2] += burstVelocities[i3 + 2] * dt;
          const frac = nextLife / Math.max(0.1, burstMaxLives[i]);
          if (frac > maxFrac) maxFrac = frac;
          stillAlive++;
        }
        burstActiveCount = stillAlive;
        burstPoints.visible = stillAlive > 0;
        burstMat.opacity = Math.max(0.08, maxFrac * 0.92);
        burstPosAttr.needsUpdate = true;
      }

      // Horus Winged Silhouette & Backlit Finale Framing
      const wL = horusGroup.userData.wingL as THREE.Group;
      const wR = horusGroup.userData.wingR as THREE.Group;
      const outerHalo = horusGroup.userData.outerHalo as THREE.Mesh | undefined;
      const solarRimMatRef = horusGroup.userData.solarRimMat as THREE.MeshBasicMaterial | undefined;
      const shockRingRef = horusGroup.userData.shockRing as THREE.Mesh | undefined;
      const shockRingMatRef = horusGroup.userData.shockRingMat as THREE.MeshBasicMaterial | undefined;
      if (shockRingMatRef) shockRingMatRef.opacity = 0;

      if (inFinale && finaleState) {
        if (finaleState.shot === 'settle') {
          horusGroup.visible = true;
          horusGroup.position.set(0, 280, -1460);
          horusGroup.scale.setScalar(5.8);
          horusMat.color.setHex(0x2a1c14);
          horusMat.opacity = 0.22;
          horusMat.fog = true;
          horusMat.envMapIntensity = 0.6;
          if (outerHalo) outerHalo.visible = true;
          if (solarRimMatRef) solarRimMatRef.opacity = 0.25;
          wL.rotation.z = -0.05;
          wR.rotation.z = 0.05;
          sunsetDiscMesh.visible = false;
          horusWingShadowGroup.visible = false;
        } else if (finaleState.shot === 'horus_rise') {
          const riseEase = 1 - Math.pow(1 - finaleState.horusRiseFraction, 2);
          const shotT = finaleState.shotElapsedSec;
          horusGroup.visible = true;
          horusGroup.position.set(0, 425 + riseEase * 95, -1460);
          horusGroup.scale.setScalar(9.8 + riseEase * 2.6);
          // Deep matte obsidian silhouette with crisp golden solar rim against amber sunset contrajour
          horusMat.color.setHex(0x090403);
          horusMat.opacity = 1.0;
          horusMat.fog = false;
          horusMat.envMapIntensity = 0.0;
          horusMat.roughness = 1.0;
          horusMat.metalness = 0.0;
          if (outerHalo) outerHalo.visible = false;
          if (solarRimMatRef) {
            // Flare solar disc on Horus's spoken line ("Иди туда, откуда пришёл")
            const flare = shotT > 7.2 ? Math.min(1, (shotT - 7.2) / 1.8) : 0.65;
            solarRimMatRef.opacity = 0.72 + flare * 0.28;
          }
          if (shockRingRef && shockRingMatRef && shotT >= 3.0 && shotT <= 9.2) {
            const st = (shotT - 3.0) / 6.2;
            shockRingRef.scale.setScalar(1.0 + st * 9.5);
            shockRingMatRef.opacity = Math.sin(st * Math.PI) * 0.72;
          }

          let wingLift = -0.06;
          if (shotT < 3.2) {
            wingLift = THREE.MathUtils.lerp(-0.06, 0.44, shotT / 3.2);
          } else if (shotT < 11.2) {
            wingLift = 0.42 + Math.sin(shotT * 0.8) * 0.06;
          } else {
            wingLift = THREE.MathUtils.lerp(0.42, -0.36, Math.min(1, (shotT - 11.2) / 3.5));
          }
          wL.rotation.z = -wingLift;
          wR.rotation.z = wingLift;

          // Lowering amber sunset disc behind Horus + giant sweeping wing shadows across dunes
          sunsetDiscMesh.visible = true;
          sunsetDiscMesh.position.set(0, THREE.MathUtils.lerp(460, 360, Math.min(1, shotT / 15)), -1680);
          horusWingShadowGroup.visible = true;
          horusWingShadowGroup.position.set(
            THREE.MathUtils.lerp(-140, 120, shotT / 15),
            3.5,
            THREE.MathUtils.lerp(-1060, -820, shotT / 15)
          );
          const shadowSpread = 0.78 + Math.max(0, wingLift + 0.15) * 0.82;
          horusWingShadowGroup.scale.set(shadowSpread, 1, 1);
        } else {
          horusGroup.visible = finaleState.shot === 'testimony';
          horusGroup.position.set(0, 340, -1460);
          horusGroup.scale.setScalar(6.5);
          horusMat.color.setHex(0xebe0c6);
          horusMat.opacity = 0.62;
          horusMat.fog = true;
          horusMat.envMapIntensity = 1.0;
          horusMat.roughness = 0.65;
          horusMat.metalness = 0.18;
          if (outerHalo) outerHalo.visible = true;
          wL.rotation.z = -0.08;
          wR.rotation.z = 0.08;
          sunsetDiscMesh.visible = false;
          horusWingShadowGroup.visible = false;
        }
      } else {
        sunsetDiscMesh.visible = false;
        horusWingShadowGroup.visible = false;
        horusGroup.visible = true;
        horusGroup.position.set(0, 268, -1120);
        horusMat.color.setHex(0xebe0c6);
        horusMat.fog = true;
        horusMat.envMapIntensity = 1.0;
        horusMat.roughness = 0.65;
        horusMat.metalness = 0.18;
        if (outerHalo) outerHalo.visible = true;
        horusGroup.scale.setScalar(bossPhase === 3 ? 4.8 : 3.2);
        horusMat.opacity = bossPhase === 3 ? 0.96 : 0.42;

        if (bossPhase === 3) {
          const wingLift = bossState?.horusCorridorReady
            ? -0.32
            : bossState?.horusWingPromptReady
              ? 0.42 + Math.sin(time * 2.2) * 0.06
              : Math.sin(time * 1.1) * 0.06;
          wL.rotation.z = -wingLift;
          wR.rotation.z = wingLift;
          if (outerHalo) {
            outerHalo.rotation.z = time * 0.22;
            outerHalo.scale.setScalar(bossState?.horusWingPromptReady ? 1.18 : 1.0);
          }
        } else {
          wL.rotation.z = -0.05;
          wR.rotation.z = 0.05;
        }
      }

      // Witness Falcon beside glider wing (Shot 3 tight close-up flying alongside wing + dissolve into sand drift)
      const showWitness = inFinale ? finaleState?.shot === 'witness' : witnessVisible;
      witnessGroup.visible = showWitness;
      if (showWitness) {
        const dissolve = finaleState?.witnessDissolve ?? 0;
        witnessGroup.scale.setScalar(inFinale ? 0.95 : 1.0);
        witnessGroup.position.set(
          gliderPos.x + 2.6 + dissolve * 2.4,
          gliderPos.y + 0.55 - dissolve * 0.45,
          gliderPos.z - 0.6 - dissolve * 3.8
        );
        // Face forward (-Z) alongside glider wing with graceful bank & subtle pitch breath
        witnessGroup.rotation.set(
          -0.04 + Math.sin(time * 2.1) * 0.032,
          Math.PI - 0.12,
          Math.sin(time * 2.4) * 0.08
        );
        witnessMat.opacity = Math.max(0.02, 0.94 * (1 - dissolve));
        witnessRimMat.opacity = Math.max(0.02, 0.92 * (1 - dissolve));
        const flapAmp = 0.22 * (1 - dissolve * 0.6);
        witnessWingL.rotation.z = Math.sin(time * 5.2) * flapAmp;
        witnessWingR.rotation.z = -Math.sin(time * 5.2 - 0.35) * flapAmp;
        witnessHeadGroup.rotation.y = Math.sin(time * 1.3) * 0.22 - 0.18;
        witnessHeadGroup.rotation.z = Math.cos(time * 1.7) * 0.08;
        witnessTail.rotation.x = Math.sin(time * 2.6) * 0.07;
      }

      // Shot 4 Interactive Testimony Points (Clay Wing Imprint + Starry Nile Trace)
      const showTestimony = Boolean(inFinale && finaleState?.shot === 'testimony');
      clayTestimonyGroup.visible = showTestimony;
      starryNileHintGroup.visible = showTestimony;
      if (showTestimony && finaleState) {
        clayMirageUniforms.uTime.value = time;
        clayMirageUniforms.uOpacity.value = finaleState.inspectedClayImprint ? 0.14 : 0.92;
        clayBeacon.visible = !finaleState.inspectedClayImprint;
        starArcMat.opacity = finaleState.inspectedStarryNile ? 0.26 : 0.88;
        starArcMat.emissiveIntensity = finaleState.inspectedStarryNile
          ? 0.25
          : 0.72 + Math.sin(time * 2.6) * 0.18;
      }

      return _emptyHazards;
    },
    triggerBurst: (x, y, z, count = 24, speedScale = 1.0) => {
      const n = Math.min(MAX_BURST, Math.max(1, Math.round(count)));
      for (let i = 0; i < n; i++) {
        const idx = burstCursor;
        burstCursor = (burstCursor + 1) % MAX_BURST;
        const i3 = idx * 3;
        const theta = (idx * 2.39996 + i * 0.618) % (Math.PI * 2);
        const phi = ((i / n) - 0.35) * Math.PI * 0.8;
        const spd = (42 + ((idx * 17) % 38)) * speedScale;
        const cPhi = Math.cos(phi);
        burstPositions[i3 + 0] = x + Math.cos(theta) * 2.5;
        burstPositions[i3 + 1] = y + Math.sin(phi) * 2.5;
        burstPositions[i3 + 2] = z + Math.sin(theta) * 2.5;
        burstVelocities[i3 + 0] = Math.cos(theta) * cPhi * spd;
        burstVelocities[i3 + 1] = Math.sin(phi) * spd + 14;
        burstVelocities[i3 + 2] = Math.sin(theta) * cPhi * spd;
        const maxLife = 0.55 + ((idx * 7) % 10) * 0.035;
        burstLives[idx] = maxLife;
        burstMaxLives[idx] = maxLife;
      }
      burstActiveCount = MAX_BURST;
      burstPoints.visible = true;
      burstPosAttr.needsUpdate = true;
    },
    dispose: () => {
      desertRockInst.dispose();
      steleInst.dispose();
      debrisInst.dispose();
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
      textures.forEach((t) => t.dispose());
      geometries.length = 0;
      materials.length = 0;
      textures.length = 0;
      rockRidgeVisuals.length = 0;
    },
  };
}
