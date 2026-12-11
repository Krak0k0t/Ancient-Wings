import * as THREE from 'three';
import { GraphicsQuality } from '../../types/game';
import { ProceduralMaterialSet } from './materials';

export interface NatureLayerHandle {
  group: THREE.Group;
  riverMesh: THREE.Mesh;
  update: (
    time: number,
    dt: number,
    quality: GraphicsQuality,
    atmosphere: 'dawn' | 'duat' | 'memphis' | 'set'
  ) => void;
  setQuality: (quality: GraphicsQuality) => void;
  dispose: () => void;
}

const _dummy = new THREE.Object3D();
const _color = new THREE.Color();

export function nileCenterX(z: number): number {
  return -Math.sin(z * 0.014) * 18;
}

export function groundHeightAt(x: number, z: number): number {
  const riverDist = Math.abs(x - nileCenterX(z));
  if (riverDist < 28) {
    return -3.8 * (1 - riverDist / 28);
  }
  let h =
    Math.sin(x * 0.025) * Math.cos(z * 0.022) * 3.8 +
    Math.sin((x + z) * 0.05) * 1.1;
  if (Math.abs(x) > 165) {
    const ridgeT = Math.min(1, (Math.abs(x) - 165) / 85);
    h += ridgeT * ridgeT * (22 + Math.sin(z * 0.035) * 8 + Math.cos(x * 0.06) * 5);
  }
  const distCourt = Math.hypot(x, z - 110);
  if (distCourt < 36) {
    const blend = Math.max(0, (distCourt - 16) / 20);
    h *= blend;
  }
  return h;
}

const SUNBEAM_VERTEX = /* glsl */ `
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

const SUNBEAM_FRAGMENT = /* glsl */ `
  uniform float uTime;
  uniform vec3 uColor;
  uniform float uStrength;
  varying vec2 vUv;
  varying vec3 vNormalWorld;
  varying vec3 vViewDir;
  void main() {
    float ndotv = abs(dot(normalize(vNormalWorld), normalize(vViewDir)));
    float edgeFade = smoothstep(0.18, 0.78, ndotv);
    float yFade = smoothstep(0.0, 0.35, vUv.y) * smoothstep(1.0, 0.45, vUv.y);
    float shimmer = 0.8 + 0.2 * sin(vUv.x * 12.56 + uTime * 0.5);
    float alpha = edgeFade * yFade * shimmer * uStrength;
    if (alpha < 0.008) discard;
    gl_FragColor = vec4(uColor, alpha);
  }
`;

const SAND_WISP_FRAGMENT = /* glsl */ `
  uniform float uTime;
  uniform vec3 uColor;
  uniform float uOpacity;
  varying vec2 vUv;
  void main() {
    float flow = sin(vUv.x * 12.0 - uTime * 2.4 + sin(vUv.y * 8.0)) * 0.5 + 0.5;
    float edgeX = smoothstep(0.0, 0.25, vUv.x) * smoothstep(1.0, 0.75, vUv.x);
    float edgeY = smoothstep(0.0, 0.35, vUv.y) * smoothstep(1.0, 0.65, vUv.y);
    float alpha = flow * edgeX * edgeY * uOpacity;
    if (alpha < 0.01) discard;
    gl_FragColor = vec4(uColor, alpha);
  }
`;

const ATMOS_SKY_VERTEX = /* glsl */ `
  varying vec3 vWorldDir;
  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldDir = position;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const ATMOS_SKY_FRAGMENT = /* glsl */ `
  uniform float uTime;
  uniform vec3 uHorizonColor;
  uniform vec3 uMidColor;
  uniform vec3 uZenithColor;
  uniform vec3 uSunDir;
  uniform float uSunStrength;
  uniform float uStarStrength;
  varying vec3 vWorldDir;

  float hash21(vec2 p) {
    p = fract(p * vec2(234.34, 435.345));
    p += dot(p, p + 34.23);
    return fract(p.x * p.y);
  }

  void main() {
    vec3 dir = normalize(vWorldDir);
    float h = clamp(dir.y, -0.2, 1.0);

    vec3 col = mix(uHorizonColor, uMidColor, smoothstep(-0.02, 0.22, h));
    col = mix(col, uZenithColor, smoothstep(0.18, 0.78, h));

    // Matte dusty sun disc (strictly muted below bloom threshold — zero glare blowout)
    if (uSunStrength > 0.01) {
      float sunDot = max(dot(dir, normalize(uSunDir)), 0.0);
      float halo = pow(sunDot, 5.0) * 0.16 * uSunStrength;
      float core = smoothstep(0.9968, 0.9992, sunDot) * 0.34 * uSunStrength;
      col += vec3(0.84, 0.72, 0.52) * (halo + core);
    }

    // Subtle Book of the Dead horizontal golden register lines & nocturnal starfield (Ch. 1_5)
    if (uStarStrength > 0.01 && dir.y > -0.05) {
      vec2 skyUv = dir.xz / (abs(dir.y) + 0.35) * 18.0;
      vec2 id = floor(skyUv);
      vec2 gv = fract(skyUv) - 0.5;
      float r = hash21(id);
      if (r > 0.87) {
        float dist = length(gv - (vec2(fract(r * 17.3), fract(r * 43.1)) - 0.5) * 0.55);
        float twinkle = 0.65 + 0.35 * sin(uTime * 2.2 + r * 62.8);
        float star = smoothstep(0.13, 0.01, dist) * twinkle * smoothstep(-0.02, 0.16, dir.y);
        col += mix(vec3(0.65, 0.78, 0.92), vec3(0.92, 0.80, 0.52), fract(r * 9.1)) * star * 0.78 * uStarStrength;
      }
      float band = exp(-pow((dir.x * 0.7 + dir.z * 0.4 - 0.15) * 3.8, 2.0)) * smoothstep(0.0, 0.35, dir.y);
      col += vec3(0.07, 0.10, 0.20) * band * uStarStrength;
      // Golden papyrus register dividers across the black Duat sky
      float reg1 = exp(-pow((h - 0.11) * 165.0, 2.0));
      float reg2 = exp(-pow((h - 0.27) * 165.0, 2.0));
      float reg3 = exp(-pow((h - 0.46) * 165.0, 2.0));
      col += vec3(0.76, 0.59, 0.26) * (reg1 + reg2 + reg3) * 0.38 * uStarStrength;
    }

    gl_FragColor = vec4(col, 1.0);
  }
`;

export function buildNatureLayer(mats: ProceduralMaterialSet): NatureLayerHandle {
  const group = new THREE.Group();
  group.name = 'NatureLayer';
  const geometries: THREE.BufferGeometry[] = [];
  const localMaterials: THREE.Material[] = [];

  // 0. Atmospheric Procedural Matte Sky Dome
  const atmosSkyGeo = new THREE.SphereGeometry(430, 28, 18);
  geometries.push(atmosSkyGeo);
  const atmosSkyUniforms = {
    uTime: { value: 0 },
    uHorizonColor: { value: new THREE.Color(0xcfa87c) },
    uMidColor: { value: new THREE.Color(0xa6968c) },
    uZenithColor: { value: new THREE.Color(0x4b6884) },
    uSunDir: { value: new THREE.Vector3(0.45, 0.22, -0.86) },
    uSunStrength: { value: 0.75 },
    uStarStrength: { value: 0.0 },
  };
  const atmosSkyMat = new THREE.ShaderMaterial({
    uniforms: atmosSkyUniforms,
    vertexShader: ATMOS_SKY_VERTEX,
    fragmentShader: ATMOS_SKY_FRAGMENT,
    side: THREE.BackSide,
    depthWrite: false,
  });
  localMaterials.push(atmosSkyMat);
  const atmosSkyMesh = new THREE.Mesh(atmosSkyGeo, atmosSkyMat);
  atmosSkyMesh.renderOrder = -10;
  group.add(atmosSkyMesh);

  // 1. Desert Ground Plane with Dune Waves, Nile Alluvial Silt & Sandstone Valley Ridges
  const desertGeo = new THREE.PlaneGeometry(760, 760, 72, 72);
  desertGeo.rotateX(-Math.PI / 2);
  const posAttr = desertGeo.attributes.position;
  const desertColors = new Float32Array(posAttr.count * 3);
  for (let i = 0; i < posAttr.count; i++) {
    const x = posAttr.getX(i);
    const z = posAttr.getZ(i);
    const h = groundHeightAt(x, z);
    posAttr.setY(i, h);
    const riverDist = Math.abs(x - nileCenterX(z));
    const siltT = THREE.MathUtils.clamp(1 - (riverDist - 24) / 18, 0, 1);
    const ridgeT = THREE.MathUtils.clamp((Math.abs(x) - 155) / 95, 0, 1);
    const duneShade = 0.94 + 0.06 * Math.sin(x * 0.04 + z * 0.03);
    const r = THREE.MathUtils.lerp(THREE.MathUtils.lerp(1.0, 0.72, siltT), 1.04, ridgeT) * duneShade;
    const g = THREE.MathUtils.lerp(THREE.MathUtils.lerp(0.96, 0.76, siltT), 0.78, ridgeT) * duneShade;
    const b = THREE.MathUtils.lerp(THREE.MathUtils.lerp(0.88, 0.65, siltT), 0.62, ridgeT) * duneShade;
    desertColors[i * 3 + 0] = r;
    desertColors[i * 3 + 1] = g;
    desertColors[i * 3 + 2] = b;
  }
  desertGeo.setAttribute('color', new THREE.BufferAttribute(desertColors, 3));
  desertGeo.computeVertexNormals();
  geometries.push(desertGeo);

  const desertMat = mats.sand.clone();
  desertMat.vertexColors = true;
  localMaterials.push(desertMat);
  const desertMesh = new THREE.Mesh(desertGeo, desertMat);
  desertMesh.receiveShadow = true;
  group.add(desertMesh);

  // 2. Matte Nile River Water Ribbon (non-emissive, zero mirror specular bloom)
  const riverGeo = new THREE.PlaneGeometry(58, 760, 24, 96);
  riverGeo.rotateX(-Math.PI / 2);
  const rAttr = riverGeo.attributes.position;
  for (let i = 0; i < rAttr.count; i++) {
    const x = rAttr.getX(i);
    const z = rAttr.getZ(i);
    rAttr.setX(i, x + nileCenterX(z));
  }
  riverGeo.computeVertexNormals();
  geometries.push(riverGeo);

  const riverMesh = new THREE.Mesh(riverGeo, mats.nileWater);
  riverMesh.position.y = -0.65;
  riverMesh.receiveShadow = true;
  group.add(riverMesh);

  // 3. Instanced Stratified Desert & Limestone Rocks
  const rockGeo = new THREE.DodecahedronGeometry(1.4, 1);
  const rockPos = rockGeo.attributes.position;
  const rockColors = new Float32Array(rockPos.count * 3);
  for (let i = 0; i < rockPos.count; i++) {
    const vx = rockPos.getX(i);
    const vy = rockPos.getY(i);
    const vz = rockPos.getZ(i);
    const strataLedge = 0.9 + 0.14 * Math.sin(vy * 6.4 + vx * 1.4);
    const noise = (0.78 + 0.34 * Math.sin(vx * 3.1 + vz * 2.4)) * strataLedge;
    rockPos.setXYZ(i, vx * noise * 1.28, vy * noise * 0.56, vz * noise * 1.12);
    const t = THREE.MathUtils.clamp((vy + 1.2) / 2.4, 0, 1);
    _color.setRGB(
      THREE.MathUtils.lerp(0.24, 0.58, t),
      THREE.MathUtils.lerp(0.27, 0.52, t),
      THREE.MathUtils.lerp(0.35, 0.45, t)
    );
    rockColors[i * 3] = _color.r;
    rockColors[i * 3 + 1] = _color.g;
    rockColors[i * 3 + 2] = _color.b;
  }
  rockGeo.setAttribute('color', new THREE.BufferAttribute(rockColors, 3));
  rockGeo.computeVertexNormals();
  geometries.push(rockGeo);

  const rockMat = mats.rock.clone();
  rockMat.vertexColors = true;
  localMaterials.push(rockMat);

  const MAX_ROCKS = 160;
  const rockInst = new THREE.InstancedMesh(rockGeo, rockMat, MAX_ROCKS);
  rockInst.castShadow = true;
  rockInst.receiveShadow = true;
  for (let i = 0; i < MAX_ROCKS; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    const z = -220 + ((i * 37) % 420);
    const riverX = nileCenterX(z);
    const x = riverX + side * (34 + ((i * 23) % 135));
    const gy = groundHeightAt(x, z);
    _dummy.position.set(x, gy + 0.25, z);
    _dummy.rotation.set((i % 5) * 0.14, (i * 1.7) % (Math.PI * 2), (i % 3) * 0.12);
    const s = 0.75 + ((i * 19) % 100) * 0.025;
    _dummy.scale.set(s * 1.35, s * 0.72, s);
    _dummy.updateMatrix();
    rockInst.setMatrixAt(i, _dummy.matrix);
    _color.setHSL(0.1 + (i % 7) * 0.015, 0.15, 0.46 + (i % 5) * 0.05);
    rockInst.setColorAt(i, _color);
  }
  rockInst.instanceMatrix.needsUpdate = true;
  if (rockInst.instanceColor) rockInst.instanceColor.needsUpdate = true;
  rockInst.computeBoundingSphere();
  group.add(rockInst);

  // 4. Authentic Nile Date Palms (Phoenix dactylifera) with flared leaf-scar crown & golden date clusters
  const trunkCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0.35, 2.4, 0.15),
    new THREE.Vector3(0.95, 5.2, -0.1),
    new THREE.Vector3(1.45, 7.8, -0.25),
  ]);
  const palmTrunkGeo = new THREE.TubeGeometry(trunkCurve, 12, 0.28, 7, false);
  const ptPos = palmTrunkGeo.attributes.position;
  for (let i = 0; i < ptPos.count; i++) {
    const y = ptPos.getY(i);
    const ny = THREE.MathUtils.clamp(y / 8.0, 0, 1);
    const crownSwell = ny > 0.86 ? (ny - 0.86) * 2.4 : 0;
    const taper = 1.15 - ny * 0.45 + crownSwell;
    const centerOnCurve = trunkCurve.getPoint(THREE.MathUtils.clamp(y / 7.8, 0, 1));
    ptPos.setX(i, centerOnCurve.x + (ptPos.getX(i) - centerOnCurve.x) * taper);
    ptPos.setZ(i, centerOnCurve.z + (ptPos.getZ(i) - centerOnCurve.z) * taper);
  }
  palmTrunkGeo.computeVertexNormals();
  geometries.push(palmTrunkGeo);

  const frondGeo = new THREE.PlaneGeometry(0.85, 3.6, 2, 7);
  const fPos = frondGeo.attributes.position;
  for (let i = 0; i < fPos.count; i++) {
    const y = fPos.getY(i) + 1.8;
    const ny = y / 3.6;
    const x = fPos.getX(i);
    const widthProfile = Math.sin(ny * Math.PI) * 1.15;
    const archY = Math.sin(ny * Math.PI * 0.78) * 0.72 - ny * ny * 1.25;
    fPos.setXYZ(i, x * widthProfile, archY, y);
  }
  frondGeo.computeVertexNormals();
  const dateClusterGeo = new THREE.ConeGeometry(0.24, 0.68, 6);
  dateClusterGeo.rotateX(Math.PI);
  const dateClusterMat = new THREE.MeshStandardMaterial({
    color: 0xc28534,
    roughness: 0.78,
    metalness: 0.02,
  });
  geometries.push(frondGeo, dateClusterGeo);
  localMaterials.push(dateClusterMat);

  const MAX_PALMS = 56;
  const FRONDS_PER_PALM = 9;
  const CLUSTERS_PER_PALM = 2;
  const palmTrunkInst = new THREE.InstancedMesh(palmTrunkGeo, mats.palmBark, MAX_PALMS);
  palmTrunkInst.castShadow = true;
  palmTrunkInst.receiveShadow = true;
  const palmFrondInst = new THREE.InstancedMesh(
    frondGeo,
    mats.palmFrond,
    MAX_PALMS * FRONDS_PER_PALM
  );
  palmFrondInst.castShadow = true;
  const palmClusterInst = new THREE.InstancedMesh(
    dateClusterGeo,
    dateClusterMat,
    MAX_PALMS * CLUSTERS_PER_PALM
  );

  for (let i = 0; i < MAX_PALMS; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    let z = -205 + ((i * 17.3) % 390);
    if (z > 84 && z < 134) z -= 54;
    const x = nileCenterX(z) + side * (29.5 + (i % 5) * 2.1);
    const y = groundHeightAt(x, z) - 0.1;
    const rotY = (i * 2.39) % (Math.PI * 2);
    const scale = 0.8 + (i % 5) * 0.1;

    _dummy.position.set(x, y, z);
    _dummy.rotation.set(0, rotY, 0);
    _dummy.scale.setScalar(scale);
    _dummy.updateMatrix();
    palmTrunkInst.setMatrixAt(i, _dummy.matrix);

    const cosR = Math.cos(rotY);
    const sinR = Math.sin(rotY);
    const crownX = x + (1.45 * cosR - -0.25 * sinR) * scale;
    const crownY = y + 7.75 * scale;
    const crownZ = z + (-1.45 * sinR - 0.25 * cosR) * scale;

    for (let c = 0; c < CLUSTERS_PER_PALM; c++) {
      const cAng = rotY + c * Math.PI + 0.6;
      _dummy.position.set(
        crownX + Math.cos(cAng) * 0.42 * scale,
        crownY - 0.42 * scale,
        crownZ + Math.sin(cAng) * 0.42 * scale
      );
      _dummy.rotation.set(0.18, cAng, 0);
      _dummy.scale.setScalar(scale);
      _dummy.updateMatrix();
      palmClusterInst.setMatrixAt(i * CLUSTERS_PER_PALM + c, _dummy.matrix);
    }

    for (let f = 0; f < FRONDS_PER_PALM; f++) {
      const idx = i * FRONDS_PER_PALM + f;
      const fYaw = (f / FRONDS_PER_PALM) * Math.PI * 2 + (i % 3) * 0.25;
      const fPitch = f % 2 === 0 ? 0.18 : -0.14;
      _dummy.position.set(crownX, crownY, crownZ);
      _dummy.rotation.set(fPitch, fYaw, 0, 'YXZ');
      _dummy.scale.setScalar(scale * (0.92 + (f % 3) * 0.08));
      _dummy.updateMatrix();
      palmFrondInst.setMatrixAt(idx, _dummy.matrix);
      _color.setHSL(0.25 + (f % 3) * 0.02, 0.48, 0.19 + (i % 4) * 0.03);
      palmFrondInst.setColorAt(idx, _color);
    }
  }
  palmTrunkInst.instanceMatrix.needsUpdate = true;
  palmFrondInst.instanceMatrix.needsUpdate = true;
  palmClusterInst.instanceMatrix.needsUpdate = true;
  if (palmFrondInst.instanceColor) palmFrondInst.instanceColor.needsUpdate = true;
  palmTrunkInst.computeBoundingSphere();
  palmFrondInst.computeBoundingSphere();
  palmClusterInst.computeBoundingSphere();
  group.add(palmTrunkInst, palmFrondInst, palmClusterInst);

  // 5. Desert Tamarisk / Acacia Scrub Limbs
  const branchGeo = new THREE.CylinderGeometry(0.05, 0.16, 2.2, 5, 3);
  const bPos = branchGeo.attributes.position;
  for (let i = 0; i < bPos.count; i++) {
    const y = bPos.getY(i) + 1.1;
    const spread = (y / 2.2) * (y / 2.2) * 0.95;
    bPos.setXYZ(i, bPos.getX(i) + spread, y, bPos.getZ(i));
  }
  branchGeo.computeVertexNormals();
  geometries.push(branchGeo);

  const SHRUB_CLUSTERS = 28;
  const LIMBS_PER_SHRUB = 4;
  const MAX_BRANCHES = SHRUB_CLUSTERS * LIMBS_PER_SHRUB;
  const branchInst = new THREE.InstancedMesh(branchGeo, mats.sycamoreDark, MAX_BRANCHES);
  for (let c = 0; c < SHRUB_CLUSTERS; c++) {
    const side = c % 2 === 0 ? -1 : 1;
    const z = -185 + ((c * 31) % 365);
    const x = nileCenterX(z) + side * (36 + ((c * 23) % 85));
    const y = groundHeightAt(x, z) - 0.15;
    const baseScale = 0.7 + (c % 4) * 0.16;
    for (let k = 0; k < LIMBS_PER_SHRUB; k++) {
      const idx = c * LIMBS_PER_SHRUB + k;
      _dummy.position.set(x, y, z);
      _dummy.rotation.set(0.42 + (k % 2) * 0.15, (k / LIMBS_PER_SHRUB) * Math.PI * 2 + c * 0.7, 0.35);
      _dummy.scale.setScalar(baseScale * (0.8 + (k % 3) * 0.12));
      _dummy.updateMatrix();
      branchInst.setMatrixAt(idx, _dummy.matrix);
    }
  }
  branchInst.instanceMatrix.needsUpdate = true;
  branchInst.computeBoundingSphere();
  group.add(branchInst);

  // 6. Riverbank Moss / Wet Silt Patches (organic scalloped lobe contour)
  const mossShape = new THREE.Shape();
  const mossPts = 12;
  for (let m = 0; m < mossPts; m++) {
    const a = (m / mossPts) * Math.PI * 2;
    const r = 1.48 + (m % 2 === 0 ? 0.34 : -0.18);
    const mx = Math.cos(a) * r * 1.18;
    const my = Math.sin(a) * r * 0.92;
    if (m === 0) mossShape.moveTo(mx, my);
    else mossShape.lineTo(mx, my);
  }
  mossShape.closePath();
  const mossGeo = new THREE.ShapeGeometry(mossShape, 4);
  mossGeo.rotateX(-Math.PI / 2);
  geometries.push(mossGeo);
  const MAX_MOSS = 68;
  const mossInst = new THREE.InstancedMesh(mossGeo, mats.moss, MAX_MOSS);
  for (let i = 0; i < MAX_MOSS; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    const z = -195 + ((i * 19.5) % 380);
    const x = nileCenterX(z) + side * (22.2 + (i % 4) * 0.75);
    const y = Math.max(-0.55, groundHeightAt(x, z) + 0.06);
    _dummy.position.set(x, y, z);
    _dummy.rotation.set(0, (i * 1.4) % (Math.PI * 2), 0);
    const sc = 0.75 + (i % 4) * 0.22;
    _dummy.scale.set(sc, 1, sc * 1.15);
    _dummy.updateMatrix();
    mossInst.setMatrixAt(i, _dummy.matrix);
  }
  mossInst.instanceMatrix.needsUpdate = true;
  mossInst.computeBoundingSphere();
  group.add(mossInst);

  // 7. Instanced Papyrus / Riverbank Reeds with flared tufted umbel head
  const reedGeo = new THREE.PlaneGeometry(0.45, 3.6, 2, 5);
  const reedPos = reedGeo.attributes.position;
  for (let i = 0; i < reedPos.count; i++) {
    const y = reedPos.getY(i) + 1.8;
    const ny = y / 3.6;
    const bend = ny * ny * 0.7;
    const umbelFlare = ny > 0.82 ? 1.85 : 1 - ny * 0.7;
    reedPos.setY(i, y);
    reedPos.setZ(i, bend);
    reedPos.setX(i, reedPos.getX(i) * umbelFlare);
  }
  reedGeo.computeVertexNormals();
  geometries.push(reedGeo);

  const MAX_REEDS = 380;
  const reedInst = new THREE.InstancedMesh(reedGeo, mats.papyrus, MAX_REEDS);
  const reedData: { x: number; y: number; z: number; rotY: number; scale: number }[] = [];
  for (let i = 0; i < MAX_REEDS; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    const z = -210 + ((i * 18.2) % 400);
    const x = nileCenterX(z) + side * (25 + (i % 9));
    const y = Math.max(-0.75, groundHeightAt(x, z) - 0.15);
    const rotY = (i * 1.31) % (Math.PI * 2);
    const scale = 0.75 + (i % 7) * 0.12;
    reedData.push({ x, y, z, rotY, scale });

    _dummy.position.set(x, y, z);
    _dummy.rotation.set(0, rotY, 0);
    _dummy.scale.setScalar(scale);
    _dummy.updateMatrix();
    reedInst.setMatrixAt(i, _dummy.matrix);
    _color.setHSL(0.24 + (i % 5) * 0.02, 0.34, 0.32 + (i % 4) * 0.04);
    reedInst.setColorAt(i, _color);
  }
  reedInst.instanceMatrix.needsUpdate = true;
  if (reedInst.instanceColor) reedInst.instanceColor.needsUpdate = true;
  reedInst.computeBoundingSphere();
  group.add(reedInst);

  // 8. Floating Nile Lotus Pads + Sculpted Cupped Blossoms (matte, zero bloom)
  const lotusPadGeo = new THREE.CircleGeometry(0.95, 10, 0.2, Math.PI * 1.85);
  lotusPadGeo.rotateX(-Math.PI / 2);
  const lotusGeo = new THREE.LatheGeometry(
    [
      new THREE.Vector2(0.06, -0.14),
      new THREE.Vector2(0.26, -0.08),
      new THREE.Vector2(0.45, 0.09),
      new THREE.Vector2(0.32, 0.14),
      new THREE.Vector2(0.18, 0.02),
    ],
    7
  );
  geometries.push(lotusPadGeo, lotusGeo);
  const lotusPadMat = new THREE.MeshStandardMaterial({
    color: 0x2f5425,
    roughness: 0.78,
    side: THREE.DoubleSide,
  });
  localMaterials.push(lotusPadMat);

  const MAX_LOTUS = 44;
  const lotusPadInst = new THREE.InstancedMesh(lotusPadGeo, lotusPadMat, MAX_LOTUS);
  const lotusInst = new THREE.InstancedMesh(lotusGeo, mats.lotusPetal, MAX_LOTUS);
  for (let i = 0; i < MAX_LOTUS; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    const z = -185 + ((i * 23) % 360);
    const x = nileCenterX(z) + side * (20 + (i % 5) * 1.0);
    const sc = 0.75 + (i % 4) * 0.2;
    _dummy.position.set(x, -0.60, z);
    _dummy.rotation.set(0, (i * 0.9) % (Math.PI * 2), 0);
    _dummy.scale.setScalar(sc);
    _dummy.updateMatrix();
    lotusPadInst.setMatrixAt(i, _dummy.matrix);

    _dummy.position.set(x, -0.49, z);
    _dummy.scale.setScalar(sc * 0.85);
    _dummy.updateMatrix();
    lotusInst.setMatrixAt(i, _dummy.matrix);
  }
  lotusPadInst.instanceMatrix.needsUpdate = true;
  lotusInst.instanceMatrix.needsUpdate = true;
  lotusPadInst.computeBoundingSphere();
  lotusInst.computeBoundingSphere();
  group.add(lotusPadInst, lotusInst);

  // 9. Natural Phenomena: Dusty Shafts (NormalBlending, ultra-subtle) + Dune Sand Wisps + Soaring Birds
  const sunbeamGroup = new THREE.Group();
  const beamGeo = new THREE.CylinderGeometry(9, 26, 130, 14, 1, true);
  geometries.push(beamGeo);
  const sunbeamUniforms = {
    uTime: { value: 0 },
    uColor: { value: new THREE.Color(0xdcc296) },
    uStrength: { value: 0.035 },
  };
  const sunbeamMat = new THREE.ShaderMaterial({
    uniforms: sunbeamUniforms,
    vertexShader: SUNBEAM_VERTEX,
    fragmentShader: SUNBEAM_FRAGMENT,
    transparent: true,
    depthWrite: false,
    blending: THREE.NormalBlending,
    side: THREE.DoubleSide,
  });
  localMaterials.push(sunbeamMat);
  const beamPositions = [
    { x: 52, y: 42, z: 38, rz: 0.38 },
    { x: 58, y: 46, z: -48, rz: 0.4 },
    { x: -46, y: 44, z: -115, rz: 0.34 },
  ];
  for (const bp of beamPositions) {
    const beam = new THREE.Mesh(beamGeo, sunbeamMat);
    beam.position.set(bp.x, bp.y, bp.z);
    beam.rotation.z = bp.rz;
    sunbeamGroup.add(beam);
  }
  group.add(sunbeamGroup);

  const sandWispUniforms = {
    uTime: { value: 0 },
    uColor: { value: new THREE.Color(0xcfa878) },
    uOpacity: { value: 0.14 },
  };
  const sandWispMat = new THREE.ShaderMaterial({
    uniforms: sandWispUniforms,
    vertexShader: SUNBEAM_VERTEX,
    fragmentShader: SAND_WISP_FRAGMENT,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  localMaterials.push(sandWispMat);
  const wispGeo = new THREE.PlaneGeometry(34, 12);
  wispGeo.rotateX(-Math.PI / 2);
  geometries.push(wispGeo);
  const wispGroup = new THREE.Group();
  for (let i = 0; i < 8; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    const z = -140 + i * 36;
    const x = nileCenterX(z) + side * (52 + (i % 3) * 18);
    const w = new THREE.Mesh(wispGeo, sandWispMat);
    w.position.set(x, groundHeightAt(x, z) + 0.65, z);
    w.rotation.y = (i % 3) * 0.25;
    wispGroup.add(w);
  }
  group.add(wispGroup);

  const birdWingGeo = new THREE.BufferGeometry();
  const birdVerts = new Float32Array([
    0, 0, 0.3, -1.6, 0.2, -0.2, 0, 0, -0.35,
    0, 0, 0.3, 0, 0, -0.35, 1.6, 0.2, -0.2,
  ]);
  birdWingGeo.setAttribute('position', new THREE.BufferAttribute(birdVerts, 3));
  birdWingGeo.computeVertexNormals();
  geometries.push(birdWingGeo);
  const birdMat = new THREE.MeshStandardMaterial({ color: 0x3b2c20, roughness: 0.72, side: THREE.DoubleSide });
  localMaterials.push(birdMat);
  const MAX_BIRDS = 14;
  const birdInst = new THREE.InstancedMesh(birdWingGeo, birdMat, MAX_BIRDS);
  birdInst.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 38, 0), 220);
  birdInst.frustumCulled = true;
  group.add(birdInst);

  // 10. Instanced Matte Airborne Dust Motes (non-emissive)
  const moteGeo = new THREE.OctahedronGeometry(0.12, 0);
  geometries.push(moteGeo);
  const moteMat = new THREE.MeshStandardMaterial({
    color: 0xcab490,
    roughness: 0.9,
    transparent: true,
    opacity: 0.45,
  });
  localMaterials.push(moteMat);
  const MAX_MOTES = 180;
  const moteInst = new THREE.InstancedMesh(moteGeo, moteMat, MAX_MOTES);
  const moteSeeds = new Float32Array(MAX_MOTES * 4);
  for (let i = 0; i < MAX_MOTES; i++) {
    moteSeeds[i * 4 + 0] = (Math.random() - 0.5) * 180;
    moteSeeds[i * 4 + 1] = 2 + Math.random() * 48;
    moteSeeds[i * 4 + 2] = -140 + Math.random() * 290;
    moteSeeds[i * 4 + 3] = 0.5 + Math.random() * 1.5;
  }
  moteInst.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 28, 5), 210);
  moteInst.frustumCulled = true;
  group.add(moteInst);

  const setQuality = (quality: GraphicsQuality) => {
    if (quality === 'low') {
      reedInst.count = 0;
      mossInst.count = 18;
      lotusPadInst.count = 14;
      lotusInst.count = 14;
      palmTrunkInst.count = 24;
      palmFrondInst.count = 24 * FRONDS_PER_PALM;
      palmClusterInst.count = 24 * CLUSTERS_PER_PALM;
      branchInst.count = 32;
      rockInst.count = 55;
      moteInst.count = 40;
      birdInst.count = 6;
    } else if (quality === 'balanced') {
      reedInst.count = 110;
      mossInst.count = 40;
      lotusPadInst.count = 26;
      lotusInst.count = 26;
      palmTrunkInst.count = 36;
      palmFrondInst.count = 36 * FRONDS_PER_PALM;
      palmClusterInst.count = 36 * CLUSTERS_PER_PALM;
      branchInst.count = 64;
      rockInst.count = 95;
      moteInst.count = 85;
      birdInst.count = 10;
    } else if (quality === 'high') {
      reedInst.count = 260;
      mossInst.count = MAX_MOSS;
      lotusPadInst.count = MAX_LOTUS;
      lotusInst.count = MAX_LOTUS;
      palmTrunkInst.count = MAX_PALMS;
      palmFrondInst.count = MAX_PALMS * FRONDS_PER_PALM;
      palmClusterInst.count = MAX_PALMS * CLUSTERS_PER_PALM;
      branchInst.count = MAX_BRANCHES;
      rockInst.count = MAX_ROCKS;
      moteInst.count = 135;
      birdInst.count = MAX_BIRDS;
    } else {
      reedInst.count = MAX_REEDS;
      mossInst.count = MAX_MOSS;
      lotusPadInst.count = MAX_LOTUS;
      lotusInst.count = MAX_LOTUS;
      palmTrunkInst.count = MAX_PALMS;
      palmFrondInst.count = MAX_PALMS * FRONDS_PER_PALM;
      palmClusterInst.count = MAX_PALMS * CLUSTERS_PER_PALM;
      branchInst.count = MAX_BRANCHES;
      rockInst.count = MAX_ROCKS;
      moteInst.count = MAX_MOTES;
      birdInst.count = MAX_BIRDS;
    }
  };

  let reedAccum = 0;
  let moteAccum = 0;
  let birdAccum = 1;
  let lastAtmosphere: 'dawn' | 'duat' | 'memphis' | 'set' | null = null;

  return {
    group,
    riverMesh,
    setQuality,
    update: (time, dt, quality, atmosphere) => {
      const isDuat = atmosphere === 'duat';
      const isSet = atmosphere === 'set';

      if (riverMesh.visible && mats.nileWater.bumpMap) {
        mats.nileWater.bumpMap.offset.y = (time * 0.04) % 1;
      }

      if (atmosphere !== lastAtmosphere) {
        lastAtmosphere = atmosphere;
        atmosSkyMesh.visible = !isSet;
        if (!isSet) {
          if (isDuat) {
            // Book of the Dead: deep obsidian black sky for crisp golden registers
            atmosSkyUniforms.uHorizonColor.value.setHex(0x090d1b);
            atmosSkyUniforms.uMidColor.value.setHex(0x050812);
            atmosSkyUniforms.uZenithColor.value.setHex(0x02040a);
            atmosSkyUniforms.uSunStrength.value = 0.0;
            atmosSkyUniforms.uStarStrength.value = 1.0;
          } else if (atmosphere === 'memphis') {
            // White city Memphis at crisp noon: sunlit horizon, clear noon azure zenith
            atmosSkyUniforms.uHorizonColor.value.setHex(0xe2d2b8);
            atmosSkyUniforms.uMidColor.value.setHex(0xa8c4d4);
            atmosSkyUniforms.uZenithColor.value.setHex(0x3f6e96);
            atmosSkyUniforms.uSunDir.value.set(0.28, 0.68, -0.68).normalize();
            atmosSkyUniforms.uSunStrength.value = 0.88;
            atmosSkyUniforms.uStarStrength.value = 0.0;
          } else {
            // Dawn air-layer readability: low = dusty ochre, mid = warm gold, high = cool sky blue
            atmosSkyUniforms.uHorizonColor.value.setHex(0xc99c6e);
            atmosSkyUniforms.uMidColor.value.setHex(0xd6b882);
            atmosSkyUniforms.uZenithColor.value.setHex(0x3f688f);
            atmosSkyUniforms.uSunDir.value.set(0.45, 0.22, -0.86).normalize();
            atmosSkyUniforms.uSunStrength.value = 0.82;
            atmosSkyUniforms.uStarStrength.value = 0.0;
          }
        }
        desertMesh.visible = !isSet;
        rockInst.visible = !isSet;
        branchInst.visible = !isSet;
        riverMesh.visible = !isSet;
        reedInst.visible = !isSet;
        palmTrunkInst.visible = !isSet;
        palmFrondInst.visible = !isSet;
        palmClusterInst.visible = !isSet;
        mossInst.visible = !isDuat && !isSet;
        lotusPadInst.visible = !isDuat && !isSet;
        lotusInst.visible = !isDuat && !isSet;
        rockMat.color.setHex(isSet ? 0xb55d2c : 0xffffff);
        wispGroup.visible = !isDuat && !isSet;
        moteInst.visible = !isSet;
        birdInst.visible = !isDuat && !isSet;
        moteMat.color.setHex(isDuat ? 0x8aa2c8 : 0xcab490);
        sunbeamUniforms.uStrength.value = atmosphere === 'memphis' ? 0.028 : 0.036;
        sandWispUniforms.uOpacity.value = isSet ? 0.24 : 0.13;
        moteAccum = 1; // Ensure immediate matrix population on atmosphere switch
        birdAccum = 1;
      }

      if (riverMesh.visible) {
        riverMesh.position.y = -0.65 + Math.sin(time * 0.9) * 0.04;
      }

      if (atmosSkyMesh.visible) {
        atmosSkyUniforms.uTime.value = time;
      }

      sunbeamGroup.visible = !isDuat && !isSet && quality !== 'low';
      if (sunbeamGroup.visible) {
        sunbeamUniforms.uTime.value = time;
      }

      if (wispGroup.visible) {
        sandWispUniforms.uTime.value = time * (isSet ? 2.1 : 1.0);
      }

      if (birdInst.visible) {
        birdAccum += dt;
        const birdInterval = quality === 'low' ? 0.048 : quality === 'balanced' ? 0.032 : 0;
        if (birdAccum >= birdInterval) {
          birdAccum = 0;
          for (let i = 0; i < birdInst.count; i++) {
            const side = i % 2 === 0 ? -1 : 1;
            const cx = side * (64 + (i % 4) * 18);
            const cz = -90 + (i % 5) * 48;
            const ang = time * (0.28 + (i % 3) * 0.06) + i * 1.1;
            const rad = 14 + (i % 4) * 5;
            _dummy.position.set(
              cx + Math.cos(ang) * rad,
              34 + Math.sin(time * 0.9 + i) * 3.5 + (i % 3) * 6,
              cz + Math.sin(ang) * rad
            );
            _dummy.rotation.set(
              Math.sin(time * 4 + i) * 0.08,
              -ang,
              Math.sin(time * 5 + i) * 0.18
            );
            _dummy.scale.setScalar(0.85 + (i % 3) * 0.18);
            _dummy.updateMatrix();
            birdInst.setMatrixAt(i, _dummy.matrix);
          }
          birdInst.instanceMatrix.needsUpdate = true;
        }
      }

      if (reedInst.visible) {
        reedAccum += dt;
        if ((quality === 'high' || quality === 'cinematic') && reedAccum >= 0.032) {
          reedAccum = 0;
          const count = Math.min(reedInst.count, reedData.length);
          for (let i = 0; i < count; i++) {
            const d = reedData[i];
            _dummy.position.set(d.x, d.y, d.z);
            _dummy.rotation.set(Math.sin(time * 1.6 + d.x * 0.2) * (isSet ? 0.18 : 0.08), d.rotY, 0);
            _dummy.scale.setScalar(d.scale);
            _dummy.updateMatrix();
            reedInst.setMatrixAt(i, _dummy.matrix);
          }
          reedInst.instanceMatrix.needsUpdate = true;
        }
      }

      if (moteInst.visible) {
        moteAccum += dt;
        const moteInterval = quality === 'low' ? 0.048 : quality === 'balanced' ? 0.032 : 0.016;
        if (moteAccum >= moteInterval) {
          moteAccum = 0;
          for (let i = 0; i < moteInst.count; i++) {
            const i4 = i * 4;
            const bx = moteSeeds[i4 + 0];
            const by = moteSeeds[i4 + 1];
            const bz = moteSeeds[i4 + 2];
            const spd = moteSeeds[i4 + 3];
            _dummy.position.set(
              bx + Math.sin(time * 0.4 * spd + i) * 3.5,
              by + Math.cos(time * 0.6 * spd + i) * 1.8,
              bz + ((time * 2.5 * spd) % 30) - 15
            );
            _dummy.rotation.set(time * spd, time * 0.7 * spd, 0);
            const sc = 0.6 + 0.5 * Math.sin(time * 2 + i);
            _dummy.scale.setScalar(sc);
            _dummy.updateMatrix();
            moteInst.setMatrixAt(i, _dummy.matrix);
          }
          moteInst.instanceMatrix.needsUpdate = true;
        }
      }
    },
    dispose: () => {
      rockInst.dispose();
      palmTrunkInst.dispose();
      palmFrondInst.dispose();
      palmClusterInst.dispose();
      branchInst.dispose();
      mossInst.dispose();
      reedInst.dispose();
      lotusPadInst.dispose();
      lotusInst.dispose();
      birdInst.dispose();
      moteInst.dispose();
      geometries.forEach((g) => g.dispose());
      localMaterials.forEach((m) => m.dispose());
      geometries.length = 0;
      localMaterials.length = 0;
      reedData.length = 0;
    },
  };
}
