import * as THREE from 'three';
import { createCachedCanvasTexture } from './textureCache';

export interface SetPbrTexturePack {
  basaltAlbedo: THREE.CanvasTexture;
  basaltNormal: THREE.CanvasTexture;
  basaltRoughness: THREE.CanvasTexture;
  basaltVeinEmissive: THREE.CanvasTexture;
  bronzeAlbedo: THREE.CanvasTexture;
  bronzeNormal: THREE.CanvasTexture;
  bronzeRoughness: THREE.CanvasTexture;
  hieroglyphEmissive: THREE.CanvasTexture;
  sparkSprite: THREE.CanvasTexture;
  all: THREE.Texture[];
}

export interface SetBossMaterialUniforms {
  uBossTime: { value: number };
  uBossFreeze: { value: number };
  uBossCharge: { value: number };
  uBossRimStrength: { value: number };
}

export interface SetBossMaterials {
  uniforms: SetBossMaterialUniforms;
  basaltMat: THREE.MeshPhysicalMaterial;
  obsidianMat: THREE.MeshPhysicalMaterial;
  bronzeMat: THREE.MeshPhysicalMaterial;
  chasmMat: THREE.MeshBasicMaterial;
  plasmaMat: THREE.ShaderMaterial;
  eyeMat: THREE.ShaderMaterial;
  eyeUniforms: {
    uTime: { value: number };
    uFreeze: { value: number };
    uExtinguished: { value: number };
    uAlert: { value: number };
  };
  hieroglyphMat: THREE.MeshStandardMaterial;
  foreheadSlitMat: THREE.MeshBasicMaterial;
  mouthGlowMat: THREE.MeshBasicMaterial;
  vortexFunnelMat: THREE.ShaderMaterial;
  vortexFunnelUniforms: {
    uTime: { value: number };
    uFreeze: { value: number };
    uOpacity: { value: number };
    uIntensity: { value: number };
  };
  shardVortexMat: THREE.ShaderMaterial;
  shardVortexUniforms: {
    uTime: { value: number };
    uFreeze: { value: number };
    uSettleFrac: { value: number };
    uOpacity: { value: number };
    uCharge: { value: number };
  };
  lightningMat: THREE.MeshBasicMaterial;
  all: THREE.Material[];
}

interface VoronoiOut {
  d1: number;
  d2: number;
  cellId: number;
}

const _voronoiScratch: VoronoiOut = { d1: 99, d2: 99, cellId: 0 };

function hash2D(x: number, y: number): number {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

function tileableVoronoiInto(
  u: number,
  v: number,
  cells: number,
  jitter: number,
  out: VoronoiOut
): VoronoiOut {
  const px = u * cells;
  const py = v * cells;
  const ix = Math.floor(px);
  const iy = Math.floor(py);
  const fx = px - ix;
  const fy = py - iy;

  let d1 = 99;
  let d2 = 99;
  let cellId = 0;

  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const cx = (ix + dx + cells) % cells;
      const cy = (iy + dy + cells) % cells;
      const ox = 0.5 + (hash2D(cx * 1.37, cy * 2.19) - 0.5) * jitter;
      const oy = 0.5 + (hash2D(cx * 3.11 + 17, cy * 1.73 + 29) - 0.5) * jitter;
      const rx = dx + ox - fx;
      const ry = dy + oy - fy;
      const dist = Math.hypot(rx, ry);
      if (dist < d1) {
        d2 = d1;
        d1 = dist;
        cellId = hash2D(cx * 5.7, cy * 7.3);
      } else if (dist < d2) {
        d2 = dist;
      }
    }
  }
  out.d1 = d1;
  out.d2 = d2;
  out.cellId = cellId;
  return out;
}

function buildNormalFromHeight(
  cacheKey: string,
  height: Float32Array,
  size: number,
  strength: number
): THREE.CanvasTexture {
  return createCachedCanvasTexture(
    cacheKey,
    size,
    size,
    (ctx) => {
      const img = ctx.createImageData(size, size);
      const data = img.data;

      for (let y = 0; y < size; y++) {
        const ym = (y - 1 + size) % size;
        const yp = (y + 1) % size;
        for (let x = 0; x < size; x++) {
          const xm = (x - 1 + size) % size;
          const xp = (x + 1) % size;
          const hL = height[y * size + xm];
          const hR = height[y * size + xp];
          const hD = height[ym * size + x];
          const hU = height[yp * size + x];
          let nx = (hL - hR) * strength;
          let ny = (hD - hU) * strength;
          let nz = 1.0;
          const invLen = 1 / Math.hypot(nx, ny, nz);
          nx *= invLen;
          ny *= invLen;
          nz *= invLen;

          const idx = (y * size + x) * 4;
          data[idx + 0] = Math.round((nx * 0.5 + 0.5) * 255);
          data[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
          data[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
          data[idx + 3] = 255;
        }
      }
      ctx.putImageData(img, 0, 0);
    },
    { colorSpace: THREE.NoColorSpace, anisotropy: 8, readFrequently: true }
  );
}

interface BasaltBakeFields {
  size: number;
  height: Float32Array;
  albedoRgba: Uint8ClampedArray;
  roughByte: Uint8ClampedArray;
  veinRgba: Uint8ClampedArray;
}

interface BronzeBakeFields {
  size: number;
  height: Float32Array;
  albedoRgba: Uint8ClampedArray;
  roughByte: Uint8ClampedArray;
}

let cachedBasaltFields: BasaltBakeFields | null = null;
let cachedBronzeFields: BronzeBakeFields | null = null;

function getBasaltFields(size: number): BasaltBakeFields {
  if (cachedBasaltFields && cachedBasaltFields.size === size) return cachedBasaltFields;
  const total = size * size;
  const height = new Float32Array(total);
  const albedoRgba = new Uint8ClampedArray(total * 4);
  const roughByte = new Uint8ClampedArray(total);
  const veinRgba = new Uint8ClampedArray(total * 4);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const warpX = u + Math.sin(v * Math.PI * 4) * 0.028;
      const warpY = v + Math.cos(u * Math.PI * 6) * 0.022;

      tileableVoronoiInto(warpX, warpY, 5, 0.9, _voronoiScratch);
      const v1Edge = Math.max(0, _voronoiScratch.d2 - _voronoiScratch.d1);
      const v1Cell = _voronoiScratch.cellId;

      tileableVoronoiInto(u + 0.31, v + 0.17, 13, 0.85, _voronoiScratch);
      const v2Edge = Math.max(0, _voronoiScratch.d2 - _voronoiScratch.d1);

      const primaryCrack = 1 - Math.min(1, v1Edge / 0.095);
      const secondaryCrack = 1 - Math.min(1, v2Edge / 0.065);
      const grain = hash2D(x * 0.71, y * 0.83) * 0.14;
      const strata = 0.5 + 0.5 * Math.sin(v * Math.PI * 16 + Math.sin(u * Math.PI * 6) * 1.1);
      const pIdx = y * size + x;
      const idx = pIdx * 4;

      height[pIdx] =
        0.72 + v1Cell * 0.16 + strata * 0.07 - primaryCrack * 0.56 - secondaryCrack * 0.22 - grain * 0.12;

      const dustCrevice = Math.min(1, primaryCrack * 0.65 + secondaryCrack * 0.35);
      const slabShade = 0.78 + v1Cell * 0.36 + strata * 0.12 - grain * 0.28;
      albedoRgba[idx + 0] = Math.min(255, Math.max(0, Math.round(26 * slabShade + dustCrevice * 46)));
      albedoRgba[idx + 1] = Math.min(255, Math.max(0, Math.round(21 * slabShade + dustCrevice * 24)));
      albedoRgba[idx + 2] = Math.min(255, Math.max(0, Math.round(26 * slabShade + dustCrevice * 12)));
      albedoRgba[idx + 3] = 255;

      const roughVal = Math.min(1, Math.max(0.28, 0.44 + v1Cell * 0.16 + dustCrevice * 0.44 + grain * 0.25));
      roughByte[pIdx] = Math.round(roughVal * 255);

      const veinCore = Math.pow(Math.max(0, 1 - v1Edge / 0.045), 2.1);
      const veinHot = veinCore * (0.65 + 0.35 * Math.sin(u * 24 + v * 18));
      veinRgba[idx + 0] = Math.round(Math.min(255, veinHot * 255));
      veinRgba[idx + 1] = Math.round(Math.min(255, veinHot * 155));
      veinRgba[idx + 2] = Math.round(Math.min(255, veinHot * 36));
      veinRgba[idx + 3] = 255;
    }
  }

  cachedBasaltFields = { size, height, albedoRgba, roughByte, veinRgba };
  return cachedBasaltFields;
}

function getBronzeFields(size: number): BronzeBakeFields {
  if (cachedBronzeFields && cachedBronzeFields.size === size) return cachedBronzeFields;
  const total = size * size;
  const height = new Float32Array(total);
  const albedoRgba = new Uint8ClampedArray(total * 4);
  const roughByte = new Uint8ClampedArray(total);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      tileableVoronoiInto(u, v, 10, 0.72, _voronoiScratch);
      const chevronWave = Math.abs(((u * 8 + Math.abs(v * 4 - 2)) % 1) - 0.5) * 2;
      const groove = chevronWave < 0.16 || Math.abs(v * 6 - Math.round(v * 6)) < 0.055 ? 1 : 0;
      const brush = hash2D(x * 0.25, y * 1.9) * 0.08;
      const dent = Math.min(1, _voronoiScratch.d1 * 1.45);
      const pIdx = y * size + x;
      const idx = pIdx * 4;

      height[pIdx] = 0.78 - dent * 0.18 - groove * 0.42 - brush;

      const patina = groove * 0.65 + brush * 0.7;
      const sheen = 0.88 + (1 - dent) * 0.18;
      albedoRgba[idx + 0] = Math.min(255, Math.round(234 * sheen * (1 - patina * 0.68)));
      albedoRgba[idx + 1] = Math.min(255, Math.round(172 * sheen * (1 - patina * 0.72)));
      albedoRgba[idx + 2] = Math.min(255, Math.round(68 * sheen * (1 - patina * 0.76)));
      albedoRgba[idx + 3] = 255;

      const bRough = Math.min(1, Math.max(0.18, 0.24 + groove * 0.45 + dent * 0.12 + brush));
      roughByte[pIdx] = Math.round(bRough * 255);
    }
  }

  cachedBronzeFields = { size, height, albedoRgba, roughByte };
  return cachedBronzeFields;
}

function createRgbaTextureFromBuffer(
  key: string,
  size: number,
  rgba: Uint8ClampedArray,
  colorSpace: THREE.ColorSpace
): THREE.CanvasTexture {
  return createCachedCanvasTexture(
    key,
    size,
    size,
    (ctx) => {
      const img = ctx.createImageData(size, size);
      img.data.set(rgba);
      ctx.putImageData(img, 0, 0);
    },
    { colorSpace, anisotropy: 8, readFrequently: true }
  );
}

function createGrayTextureFromBuffer(
  key: string,
  size: number,
  gray: Uint8ClampedArray
): THREE.CanvasTexture {
  return createCachedCanvasTexture(
    key,
    size,
    size,
    (ctx) => {
      const img = ctx.createImageData(size, size);
      const data = img.data;
      for (let i = 0; i < gray.length; i++) {
        const b = gray[i];
        const idx = i * 4;
        data[idx + 0] = b;
        data[idx + 1] = b;
        data[idx + 2] = b;
        data[idx + 3] = 255;
      }
      ctx.putImageData(img, 0, 0);
    },
    { colorSpace: THREE.NoColorSpace, anisotropy: 8, readFrequently: true }
  );
}

export function createSetPbrTexturePack(): SetPbrTexturePack {
  const size = 256;
  const basalt = getBasaltFields(size);
  const bronze = getBronzeFields(size);

  const basaltAlbedo = createRgbaTextureFromBuffer(
    'set_basalt_albedo_256',
    size,
    basalt.albedoRgba,
    THREE.SRGBColorSpace
  );
  const basaltRoughness = createGrayTextureFromBuffer(
    'set_basalt_rough_256',
    size,
    basalt.roughByte
  );
  const basaltVeinEmissive = createRgbaTextureFromBuffer(
    'set_basalt_vein_256',
    size,
    basalt.veinRgba,
    THREE.SRGBColorSpace
  );
  const basaltNormal = buildNormalFromHeight('set_basalt_normal_256', basalt.height, size, 4.4);

  const bronzeAlbedo = createRgbaTextureFromBuffer(
    'set_bronze_albedo_256',
    size,
    bronze.albedoRgba,
    THREE.SRGBColorSpace
  );
  const bronzeRoughness = createGrayTextureFromBuffer(
    'set_bronze_rough_256',
    size,
    bronze.roughByte
  );
  const bronzeNormal = buildNormalFromHeight('set_bronze_normal_256', bronze.height, size, 3.2);

  const hieroglyphEmissive = createCachedCanvasTexture(
    'set_hieroglyph_512x128',
    512,
    128,
    (gCtx) => {
      gCtx.fillStyle = '#070403';
      gCtx.fillRect(0, 0, 512, 128);
      gCtx.strokeStyle = '#ffbb42';
      gCtx.fillStyle = '#ffd573';
      gCtx.lineWidth = 4;
      gCtx.fillRect(0, 8, 512, 5);
      gCtx.fillRect(0, 115, 512, 5);

      for (let i = 0; i < 8; i++) {
        const cx = 32 + i * 64;
        const cy = 64;
        gCtx.save();
        gCtx.translate(cx, cy);
        const kind = i % 4;
        if (kind === 0) {
          gCtx.beginPath();
          gCtx.ellipse(0, -18, 9, 12, 0, 0, Math.PI * 2);
          gCtx.moveTo(0, -6);
          gCtx.lineTo(0, 28);
          gCtx.moveTo(-14, 4);
          gCtx.lineTo(14, 4);
          gCtx.stroke();
        } else if (kind === 1) {
          gCtx.beginPath();
          gCtx.moveTo(-14, 22);
          gCtx.lineTo(0, -24);
          gCtx.lineTo(14, 22);
          gCtx.moveTo(-8, 8);
          gCtx.lineTo(8, 8);
          gCtx.stroke();
          gCtx.beginPath();
          gCtx.arc(0, -2, 4.5, 0, Math.PI * 2);
          gCtx.fill();
        } else if (kind === 2) {
          gCtx.beginPath();
          gCtx.moveTo(0, -26);
          gCtx.lineTo(0, 16);
          gCtx.lineTo(-10, 28);
          gCtx.moveTo(0, 16);
          gCtx.lineTo(10, 28);
          gCtx.moveTo(-12, -22);
          gCtx.lineTo(12, -16);
          gCtx.stroke();
        } else {
          gCtx.beginPath();
          gCtx.moveTo(0, -26);
          gCtx.lineTo(14, 0);
          gCtx.lineTo(0, 26);
          gCtx.lineTo(-14, 0);
          gCtx.closePath();
          gCtx.stroke();
          gCtx.fillRect(-3, -10, 6, 20);
        }
        gCtx.restore();
      }
    },
    { colorSpace: THREE.SRGBColorSpace, anisotropy: 8 }
  );

  const sparkSprite = createCachedCanvasTexture(
    'set_spark_sprite_64',
    64,
    64,
    (sCtx) => {
      sCtx.clearRect(0, 0, 64, 64);
      sCtx.fillStyle = '#fff5cf';
      sCtx.beginPath();
      sCtx.moveTo(32, 2);
      sCtx.lineTo(38, 26);
      sCtx.lineTo(62, 32);
      sCtx.lineTo(38, 38);
      sCtx.lineTo(32, 62);
      sCtx.lineTo(26, 38);
      sCtx.lineTo(2, 32);
      sCtx.lineTo(26, 26);
      sCtx.closePath();
      sCtx.fill();
    },
    { colorSpace: THREE.SRGBColorSpace, wrapRepeat: false, anisotropy: 1 }
  );

  return {
    basaltAlbedo,
    basaltNormal,
    basaltRoughness,
    basaltVeinEmissive,
    bronzeAlbedo,
    bronzeNormal,
    bronzeRoughness,
    hieroglyphEmissive,
    sparkSprite,
    all: [
      basaltAlbedo,
      basaltNormal,
      basaltRoughness,
      basaltVeinEmissive,
      bronzeAlbedo,
      bronzeNormal,
      bronzeRoughness,
      hieroglyphEmissive,
      sparkSprite,
    ],
  };
}

function injectStormPbrShader(
  mat: THREE.MeshPhysicalMaterial,
  cacheKey: string,
  uniforms: SetBossMaterialUniforms,
  veinPulseStrength: number,
  rimTintHex: number
): void {
  const rimTint = new THREE.Color(rimTintHex);
  mat.customProgramCacheKey = () => cacheKey;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uBossTime = uniforms.uBossTime;
    shader.uniforms.uBossFreeze = uniforms.uBossFreeze;
    shader.uniforms.uBossCharge = uniforms.uBossCharge;
    shader.uniforms.uBossRimStrength = uniforms.uBossRimStrength;
    shader.uniforms.uBossRimTint = { value: rimTint };
    shader.uniforms.uBossVeinBoost = { value: veinPulseStrength };

    shader.vertexShader =
      `varying vec3 vBossWorldPos;\n` +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vBossWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`
      );

    shader.fragmentShader =
      `uniform float uBossTime;
      uniform float uBossFreeze;
      uniform float uBossCharge;
      uniform float uBossRimStrength;
      uniform vec3 uBossRimTint;
      uniform float uBossVeinBoost;
      varying vec3 vBossWorldPos;\n` +
      shader.fragmentShader
        .replace(
          '#include <emissivemap_fragment>',
          `#include <emissivemap_fragment>
          float stormPulseT = uBossTime * (1.0 - uBossFreeze);
          float veinSurge = 0.55 + 0.45 * sin(vBossWorldPos.y * 0.042 - stormPulseT * 3.6 + vBossWorldPos.x * 0.024);
          totalEmissiveRadiance *= (0.72 + uBossVeinBoost * veinSurge + uBossCharge * 2.15);`
        )
        .replace(
          '#include <tonemapping_fragment>',
          `vec3 bossViewDir = normalize(vViewPosition);
          vec3 bossSurfN = normalize(normal);
          float bossRim = pow(1.0 - clamp(abs(dot(bossSurfN, bossViewDir)), 0.0, 1.0), 2.25);
          float sunsetBias = smoothstep(-0.25, 0.85, bossSurfN.y * 0.6 + bossSurfN.x * 0.35 - bossSurfN.z * 0.25);
          vec3 finalRimCol = mix(vec3(0.95, 0.36, 0.06), uBossRimTint, sunsetBias);
          gl_FragColor.rgb += finalRimCol * bossRim * (uBossRimStrength + uBossCharge * 0.52);
          #include <tonemapping_fragment>`
        );
  };
}

const PLASMA_CORE_VERTEX = /* glsl */ `
  varying vec3 vLocalPos;
  varying vec3 vNormalView;
  varying vec3 vViewPos;
  void main() {
    vLocalPos = position;
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    vViewPos = -mvPos.xyz;
    vNormalView = normalize(normalMatrix * normal);
    gl_Position = projectionMatrix * mvPos;
  }
`;

const PLASMA_CORE_FRAGMENT = /* glsl */ `
  uniform float uBossTime;
  uniform float uBossFreeze;
  uniform float uBossCharge;
  varying vec3 vLocalPos;
  varying vec3 vNormalView;
  varying vec3 vViewPos;

  float hash3(vec3 p) {
    p = fract(p * 0.3183099 + 0.1);
    p *= 17.0;
    return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
  }

  float noise3(vec3 x) {
    vec3 i = floor(x);
    vec3 f = fract(x);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(mix(hash3(i + vec3(0,0,0)), hash3(i + vec3(1,0,0)), f.x),
          mix(hash3(i + vec3(0,1,0)), hash3(i + vec3(1,1,0)), f.x), f.y),
      mix(mix(hash3(i + vec3(0,0,1)), hash3(i + vec3(1,0,1)), f.x),
          mix(hash3(i + vec3(0,1,1)), hash3(i + vec3(1,1,1)), f.x), f.y),
      f.z
    );
  }

  void main() {
    float t = uBossTime * (1.0 - uBossFreeze);
    vec3 nSample = vec3(vLocalPos.x * 0.09, vLocalPos.y * 0.06 - t * 2.4, vLocalPos.z * 0.09);
    float fbm = noise3(nSample) * 0.62 + noise3(nSample * 2.3 + 4.1) * 0.38;
    float swirl = sin(vLocalPos.y * 0.16 - t * 4.8 + fbm * 4.2) * 0.5 + 0.5;
    float ndotv = clamp(abs(dot(normalize(vNormalView), normalize(vViewPos))), 0.0, 1.0);
    float energy = clamp(fbm * 0.7 + swirl * 0.45 + ndotv * 0.35 + uBossCharge * 0.38, 0.0, 1.4);

    vec3 deepEmber = vec3(0.76, 0.16, 0.02);
    vec3 moltenGold = vec3(1.0, 0.58, 0.10);
    vec3 solarWhite = vec3(1.18, 0.96, 0.58);
    vec3 col = mix(deepEmber, moltenGold, smoothstep(0.18, 0.68, energy));
    col = mix(col, solarWhite, smoothstep(0.68, 1.18, energy));
    gl_FragColor = vec4(col, 1.0);
  }
`;

const EYE_CORE_VERTEX = /* glsl */ `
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

const EYE_CORE_FRAGMENT = /* glsl */ `
  uniform float uTime;
  uniform float uFreeze;
  uniform float uExtinguished;
  uniform float uAlert;
  varying vec2 vUv;
  varying vec3 vNormalWorld;
  varying vec3 vViewDir;
  void main() {
    float ndotv = clamp(abs(dot(normalize(vNormalWorld), normalize(vViewDir))), 0.0, 1.0);
    float core = pow(ndotv, 1.35);
    vec3 abyss = vec3(0.03, 0.01, 0.005);
    vec3 crimsonEdge = vec3(0.92, 0.16, 0.02);
    vec3 amberWhite = vec3(1.15, 0.80, 0.22);
    vec3 ember = mix(crimsonEdge, amberWhite, core);
    float pulse = 0.88 + 0.12 * sin(uTime * (1.0 - uFreeze) * 4.5);
    float lit = (1.0 - uExtinguished) * (0.92 + uAlert * 0.45) * pulse;
    vec3 col = mix(abyss, ember, clamp((0.35 + 0.65 * core) * lit, 0.0, 1.0));
    gl_FragColor = vec4(col, 1.0);
  }
`;

const VORTEX_FUNNEL_VERTEX = /* glsl */ `
  uniform float uTime;
  uniform float uFreeze;
  varying vec2 vUv;
  varying vec3 vNormalWorld;
  varying vec3 vViewDir;
  void main() {
    vUv = uv;
    float t = uTime * (1.0 - uFreeze);
    vec3 p = position;
    float twist = (1.0 - uv.y) * 1.4 + t * 2.2;
    float c = cos(twist * 0.18);
    float s = sin(twist * 0.18);
    p.xz = mat2(c, -s, s, c) * p.xz;
    vec4 wp = modelMatrix * vec4(p, 1.0);
    vNormalWorld = normalize(mat3(modelMatrix) * normal);
    vViewDir = normalize(cameraPosition - wp.xyz);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const VORTEX_FUNNEL_FRAGMENT = /* glsl */ `
  uniform float uTime;
  uniform float uFreeze;
  uniform float uOpacity;
  uniform float uIntensity;
  varying vec2 vUv;
  varying vec3 vNormalWorld;
  varying vec3 vViewDir;

  float hash12(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
  }

  float noise12(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash12(i), hash12(i + vec2(1.0, 0.0)), f.x),
      mix(hash12(i + vec2(0.0, 1.0)), hash12(i + vec2(1.0, 1.0)), f.x),
      f.y
    );
  }

  void main() {
    float t = uTime * (1.0 - uFreeze);
    float angle = vUv.x * 6.2831853;
    // Sharp razor-cut logarithmic wind ribbons (zero soft circle smears)
    float streakA = noise12(vec2(vUv.x * 24.0 - t * 3.8 + vUv.y * 8.0, vUv.y * 9.0));
    float streakB = sin(angle * 7.0 - vUv.y * 28.0 + t * 6.4 + streakA * 3.0) * 0.5 + 0.5;
    float fineGrit = noise12(vec2(vUv.x * 64.0 - t * 6.5, vUv.y * 28.0 - t * 1.8));
    float ribbon = smoothstep(0.46, 0.92, streakB * 0.65 + streakA * 0.45) * (0.65 + 0.35 * fineGrit);

    float ndotv = abs(dot(normalize(vNormalWorld), normalize(vViewDir)));
    float limb = pow(1.0 - ndotv, 1.1) * 0.55 + ndotv * 0.45;
    float edgeFade = smoothstep(0.01, 0.16, vUv.y) * smoothstep(0.99, 0.38, vUv.y);
    float alpha = clamp(ribbon * limb * edgeFade * uOpacity * 0.72, 0.0, 0.68);
    if (alpha < 0.018) discard;

    vec3 darkSand = vec3(0.48, 0.21, 0.06);
    vec3 litSand = vec3(0.98, 0.68, 0.28);
    vec3 sparkGold = vec3(1.12, 0.88, 0.44);
    vec3 col = mix(darkSand, litSand, smoothstep(0.25, 0.78, ribbon));
    col = mix(col, sparkGold, pow(fineGrit, 3.0) * uIntensity);
    gl_FragColor = vec4(col, alpha);
  }
`;

const SHARD_VORTEX_VERTEX = /* glsl */ `
  attribute vec4 aSeed; // x: angle0, y: radius, z: baseY, w: speed
  attribute float aTint; // 0 = obsidian shard, 1 = sunlit sand/gold shard
  uniform float uTime;
  uniform float uFreeze;
  uniform float uSettleFrac;
  uniform float uCharge;
  varying float vTint;
  varying float vLum;
  varying float vDistFade;

  void main() {
    float t = uTime * (1.0 - uFreeze);
    float ang = aSeed.x + t * aSeed.w * (1.0 + uCharge * 0.45);
    float rad = aSeed.y + sin(t * 1.4 + aSeed.x * 3.0) * 14.0;
    float yLift = mix(aSeed.z + sin(t * 2.1 + aSeed.x * 5.0) * 10.0, 8.0 + fract(aSeed.x) * 28.0, uSettleFrac);

    // Local spin orientation per sharp shard
    float spin = t * (2.6 + aSeed.w * 2.0) + aSeed.x * 7.0;
    float cs = cos(spin);
    float sn = sin(spin);
    vec3 local = position;
    local.xz = mat2(cs, -sn, sn, cs) * local.xz;
    local.xy = mat2(cs, -sn, sn, cs) * local.xy;

    // World placement centered around Set Colossus (0, 0, -760)
    vec3 worldCenter = vec3(cos(ang) * rad, yLift, -760.0 + sin(ang) * rad * 0.82);
    vec3 wp = local + worldCenter;
    vTint = aTint;
    vLum = 0.6 + 0.4 * sin(ang + t * 2.0);
    vDistFade = smoothstep(140.0, 360.0, distance(cameraPosition, wp));
    gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
  }
`;

const SHARD_VORTEX_FRAGMENT = /* glsl */ `
  uniform float uOpacity;
  uniform float uCharge;
  varying float vTint;
  varying float vLum;
  varying float vDistFade;
  void main() {
    float a = uOpacity * vDistFade * 0.86;
    if (a < 0.04) discard;
    vec3 obsidian = vec3(0.06, 0.04, 0.06);
    vec3 ochre = vec3(0.76, 0.34, 0.10);
    vec3 goldSpark = vec3(1.06, 0.72, 0.24);
    vec3 col = mix(obsidian, mix(ochre, goldSpark, vLum), vTint);
    col += vec3(0.28, 0.12, 0.02) * uCharge * vTint;
    gl_FragColor = vec4(col, a);
  }
`;

export function createSetBossMaterials(tex: SetPbrTexturePack): SetBossMaterials {
  const uniforms: SetBossMaterialUniforms = {
    uBossTime: { value: 0 },
    uBossFreeze: { value: 0 },
    uBossCharge: { value: 0 },
    uBossRimStrength: { value: 0.78 },
  };

  const basaltMat = new THREE.MeshPhysicalMaterial({
    color: 0x3b323b,
    map: tex.basaltAlbedo,
    normalMap: tex.basaltNormal,
    normalScale: new THREE.Vector2(1.55, 1.55),
    roughnessMap: tex.basaltRoughness,
    roughness: 0.82,
    metalness: 0.12,
    emissive: new THREE.Color(0xff781c),
    emissiveMap: tex.basaltVeinEmissive,
    emissiveIntensity: 1.05,
    flatShading: false,
    envMapIntensity: 0.65,
    side: THREE.DoubleSide,
  });
  injectStormPbrShader(basaltMat, 'set_basalt_pbr_v1', uniforms, 0.55, 0xfca842);

  const obsidianMat = new THREE.MeshPhysicalMaterial({
    color: 0x0f0c14,
    normalMap: tex.basaltNormal,
    normalScale: new THREE.Vector2(1.05, 1.05),
    roughness: 0.44,
    metalness: 0.22,
    clearcoat: 0.24,
    clearcoatRoughness: 0.34,
    emissive: new THREE.Color(0xff5e14),
    emissiveMap: tex.basaltVeinEmissive,
    emissiveIntensity: 0.92,
    flatShading: false,
    envMapIntensity: 0.32,
    side: THREE.DoubleSide,
  });
  injectStormPbrShader(obsidianMat, 'set_obsidian_pbr_v1', uniforms, 0.65, 0xffba52);

  const bronzeMat = new THREE.MeshPhysicalMaterial({
    color: 0xdc9330,
    map: tex.bronzeAlbedo,
    normalMap: tex.bronzeNormal,
    normalScale: new THREE.Vector2(1.15, 1.15),
    roughnessMap: tex.bronzeRoughness,
    roughness: 0.38,
    metalness: 0.84,
    anisotropy: 0.45,
    emissive: new THREE.Color(0x6e2b06),
    emissiveIntensity: 0.26,
    envMapIntensity: 0.56,
    side: THREE.DoubleSide,
  });
  injectStormPbrShader(bronzeMat, 'set_bronze_pbr_v1', uniforms, 0.25, 0xffda78);

  const hieroglyphMat = new THREE.MeshStandardMaterial({
    color: 0x201512,
    roughness: 0.38,
    metalness: 0.78,
    emissive: new THREE.Color(0xffae34),
    emissiveMap: tex.hieroglyphEmissive,
    emissiveIntensity: 1.45,
  });

  const chasmMat = new THREE.MeshBasicMaterial({ color: 0x060202 });
  const foreheadSlitMat = new THREE.MeshBasicMaterial({ color: 0x070201 });
  const mouthGlowMat = new THREE.MeshBasicMaterial({ color: 0xffa638 });

  const plasmaMat = new THREE.ShaderMaterial({
    uniforms: {
      uBossTime: uniforms.uBossTime,
      uBossFreeze: uniforms.uBossFreeze,
      uBossCharge: uniforms.uBossCharge,
    },
    vertexShader: PLASMA_CORE_VERTEX,
    fragmentShader: PLASMA_CORE_FRAGMENT,
    side: THREE.DoubleSide,
  });

  const eyeUniforms = {
    uTime: { value: 0 },
    uFreeze: { value: 0 },
    uExtinguished: { value: 0 },
    uAlert: { value: 0.2 },
  };
  const eyeMat = new THREE.ShaderMaterial({
    uniforms: eyeUniforms,
    vertexShader: EYE_CORE_VERTEX,
    fragmentShader: EYE_CORE_FRAGMENT,
  });

  const vortexFunnelUniforms = {
    uTime: { value: 0 },
    uFreeze: { value: 0 },
    uOpacity: { value: 0.85 },
    uIntensity: { value: 0.65 },
  };
  const vortexFunnelMat = new THREE.ShaderMaterial({
    uniforms: vortexFunnelUniforms,
    vertexShader: VORTEX_FUNNEL_VERTEX,
    fragmentShader: VORTEX_FUNNEL_FRAGMENT,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  const shardVortexUniforms = {
    uTime: { value: 0 },
    uFreeze: { value: 0 },
    uSettleFrac: { value: 0 },
    uOpacity: { value: 0.92 },
    uCharge: { value: 0 },
  };
  const shardVortexMat = new THREE.ShaderMaterial({
    uniforms: shardVortexUniforms,
    vertexShader: SHARD_VORTEX_VERTEX,
    fragmentShader: SHARD_VORTEX_FRAGMENT,
    transparent: true,
    depthWrite: true,
    side: THREE.DoubleSide,
  });

  const lightningMat = new THREE.MeshBasicMaterial({
    color: 0xffebb8,
    transparent: true,
    opacity: 0.95,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  return {
    uniforms,
    basaltMat,
    obsidianMat,
    bronzeMat,
    chasmMat,
    plasmaMat,
    eyeMat,
    eyeUniforms,
    hieroglyphMat,
    foreheadSlitMat,
    mouthGlowMat,
    vortexFunnelMat,
    vortexFunnelUniforms,
    shardVortexMat,
    shardVortexUniforms,
    lightningMat,
    all: [
      basaltMat,
      obsidianMat,
      bronzeMat,
      hieroglyphMat,
      chasmMat,
      foreheadSlitMat,
      mouthGlowMat,
      plasmaMat,
      eyeMat,
      vortexFunnelMat,
      shardVortexMat,
      lightningMat,
    ],
  };
}

// Smooth lofted organic cross-section generator (zero boxy blocks)
function createOrganicLoftGeo(
  yMin: number,
  yMax: number,
  radialSegs: number,
  heightSegs: number,
  profileFn: (
    t: number,
    theta: number
  ) => { x: number; z: number; yOffset?: number }
): THREE.BufferGeometry {
  const geo = new THREE.CylinderGeometry(1, 1, yMax - yMin, radialSegs, heightSegs, false);
  geo.translate(0, (yMin + yMax) * 0.5, 0);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const px = pos.getX(i);
    const py = pos.getY(i);
    const pz = pos.getZ(i);
    const t = THREE.MathUtils.clamp((py - yMin) / Math.max(0.001, yMax - yMin), 0, 1);
    const radial = Math.hypot(px, pz);
    if (radial < 1e-4) {
      const center = profileFn(t, 0);
      pos.setXYZ(i, center.x * 0.001, py + (center.yOffset ?? 0), center.z * 0.001);
      continue;
    }
    const theta = Math.atan2(pz, px);
    const out = profileFn(t, theta);
    const capFrac = Math.min(1, radial);
    const centerSample = profileFn(t, 0);
    const midX = centerSample.x * 0.0;
    pos.setXYZ(
      i,
      THREE.MathUtils.lerp(midX, out.x, capFrac),
      py + (out.yOffset ?? 0),
      out.z * capFrac
    );
  }
  geo.computeVertexNormals();
  return geo;
}

// Normalize ExtrudeGeometry UVs into clean [0, 1] stone tiling space so normal maps never smear on tall slabs
function normalizePlanarUvs(geo: THREE.BufferGeometry, scale = 0.04): void {
  const pos = geo.attributes.position;
  const uv = geo.attributes.uv;
  if (!pos || !uv) return;
  for (let i = 0; i < pos.count; i++) {
    uv.setXY(i, pos.getX(i) * scale + 0.5, pos.getY(i) * scale + 0.5);
  }
  uv.needsUpdate = true;
}

// Sharp faceted Pharaoh Nemes side wing (crisp Egyptian geometric planes framing the beast skull)
function createSculptedNemesWingGeo(side: -1 | 1): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(9 * side, 23.5);
  shape.lineTo(28 * side, 24.5);
  shape.lineTo(56 * side, 10);
  shape.lineTo(47 * side, -21);
  shape.lineTo(30 * side, -46);
  shape.lineTo(20 * side, -46);
  shape.lineTo(18 * side, -9);
  shape.lineTo(13 * side, 16);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 12,
    bevelEnabled: true,
    bevelSize: 0.7,
    bevelThickness: 0.9,
    bevelSegments: 1,
    curveSegments: 1,
  });
  geo.translate(0, 0, -9);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const outFrac = Math.max(0, (Math.abs(x) - 15) / 41);
    const dropFrac = Math.max(0, (24 - y) / 70);
    const sweepBack = -outFrac * 15 - dropFrac * 8;
    pos.setXYZ(i, x, y, z + sweepBack);
  }
  normalizePlanarUvs(geo, 0.022);
  geo.computeVertexNormals();
  return geo;
}

// Crisp pleated gold stripe strictly flush along the faceted Nemes wing planes
function createNemesGoldRibGeo(side: -1 | 1, bandIndex: number): THREE.BufferGeometry {
  const yTop = 18 - bandIndex * 11.2;
  const xIn = (19 + bandIndex * 1.3) * side;
  const xOut = (46 - bandIndex * 2.6) * side;
  const yOut = yTop - (4.6 + bandIndex * 0.85);
  const shape = new THREE.Shape();
  shape.moveTo(xIn, yTop + 0.85);
  shape.lineTo(xOut, yOut + 0.85);
  shape.lineTo(xOut - 0.7 * side, yOut - 0.85);
  shape.lineTo(xIn, yTop - 0.85);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 1.8,
    bevelEnabled: false,
    curveSegments: 1,
  });
  geo.translate(0, 0, 2.5);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const outFrac = Math.max(0, (Math.abs(x) - 15) / 41);
    const dropFrac = Math.max(0, (24 - y) / 70);
    const sweepBack = -outFrac * 15 - dropFrac * 8;
    pos.setZ(i, pos.getZ(i) + sweepBack);
  }
  normalizePlanarUvs(geo, 0.03);
  geo.computeVertexNormals();
  return geo;
}

// Canonical tall, narrow, square-truncated trapezoid Set-animal ("Sha") ear
function createShaEarGeo(side: -1 | 1): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(-3.1 * side, 0);
  shape.lineTo(3.1 * side, 0);
  shape.lineTo(4.3 * side, 42);
  shape.lineTo(-4.1 * side, 42); // crisp flat square/trapezoidal top cut!
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 5.0,
    bevelEnabled: true,
    bevelSize: 0.25,
    bevelThickness: 0.3,
    bevelSegments: 1,
    curveSegments: 1,
  });
  geo.translate(0, 0, -2.5);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i);
    const t = THREE.MathUtils.clamp(y / 42, 0, 1);
    p.setZ(i, p.getZ(i) * (1 - t * 0.24) - t * 2.2);
  }
  normalizePlanarUvs(geo, 0.025);
  geo.computeVertexNormals();
  return geo;
}

// Crisp golden border & square-cut top edge framing the dark basalt Sha ear
function createShaEarRimGeo(side: -1 | 1): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(-3.55 * side, 0);
  shape.lineTo(-4.75 * side, 42.9);
  shape.lineTo(4.95 * side, 42.9);
  shape.lineTo(3.55 * side, 0);
  shape.lineTo(2.75 * side, 0);
  shape.lineTo(3.95 * side, 41.2);
  shape.lineTo(-3.75 * side, 41.2);
  shape.lineTo(-2.75 * side, 0);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 4.4,
    bevelEnabled: false,
    curveSegments: 1,
  });
  geo.translate(0, 0, -2.2);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i);
    const t = THREE.MathUtils.clamp(y / 42, 0, 1);
    p.setZ(i, p.getZ(i) * (1 - t * 0.24) - t * 2.2);
  }
  normalizePlanarUvs(geo, 0.025);
  geo.computeVertexNormals();
  return geo;
}

// Sharp angular Pharaoh Nemes crown hood sloping crisply over the skull (zero overhanging shelf!)
function createFacetedNemesCrownGeo(): THREE.BufferGeometry {
  const geo = new THREE.CylinderGeometry(1, 1, 40, 6, 8, false);
  geo.rotateX(Math.PI / 2); // length spans z in [-20, +20]
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const t = THREE.MathUtils.clamp((z + 20) / 40, 0, 1); // 0=back (-20), 1=forehead (+20)
    const widthX = 31 - t * 14.0;
    const heightY = 12.2 - t * 5.0;
    const roofSlopeY = 24.5 - t * 6.8;
    const flatTop = y > 0.35 ? 0.58 + (1 - y) * 0.42 : 1.0;
    pos.setXYZ(
      i,
      x * widthX,
      roofSlopeY + y * heightY * flatTop,
      z - (y > 0.2 ? 3.0 * t : 0)
    );
  }
  geo.computeVertexNormals();
  return geo;
}

// Form-hugging faceted gold Pharaoh brow diadem tracing the Nemes forehead cleanly (zero protruding tabs!)
function createNemesBrowBandGeo(): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-19.5, 11.2, 4.5),
    new THREE.Vector3(-14.5, 13.0, 13.5),
    new THREE.Vector3(-7.0, 14.1, 17.8),
    new THREE.Vector3(0, 14.5, 18.6),
    new THREE.Vector3(7.0, 14.1, 17.8),
    new THREE.Vector3(14.5, 13.0, 13.5),
    new THREE.Vector3(19.5, 11.2, 4.5),
  ]);
  const geo = new THREE.TubeGeometry(curve, 18, 1.35, 4, false);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    pos.setY(i, pos.getY(i) * 1.0 + 0.0);
  }
  geo.computeVertexNormals();
  return geo;
}

// Elongated, narrow, forward-thrusting Set-beast ("Sha") upper muzzle projecting proudly along +Z
function createPredatorySnoutGeo(): THREE.BufferGeometry {
  const geo = new THREE.CylinderGeometry(1, 1, 52, 6, 16, false);
  geo.rotateX(Math.PI / 2);
  geo.translate(0, 0, 36); // spans z = 10 .. 62
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const t = THREE.MathUtils.clamp((z - 10) / 52, 0, 1); // 0=nasal root, 1=muzzle tip
    const radial = Math.hypot(x, y);
    const tipTaper = t > 0.88 ? 1 - ((t - 0.88) / 0.12) * 0.62 : 1.0;
    const taper = 1.0 - t * 0.68;
    // Narrow chiseled hexagonal Sha-beast muzzle projecting cleanly forward with subtle predatory hook
    const rx = 7.0 * taper * tipTaper;
    const ry = 5.4 * taper * tipTaper;
    const archY = 6.2 - Math.pow(t, 1.65) * 7.6; // stays high & proud forward, subtle downward hook at tip
    const angle = Math.atan2(y, x);
    const ridgeBoost = Math.pow(Math.max(0, Math.sin(angle)), 3) * (2.0 * (1 - t * 0.4));
    const lipCut = y < -0.15 ? 0.65 : 1.0;
    pos.setXYZ(
      i,
      radial > 1e-4 ? Math.cos(angle) * rx * radial : 0,
      archY + (radial > 1e-4 ? Math.sin(angle) * ry * radial * lipCut + ridgeBoost : 0),
      z
    );
  }
  geo.computeVertexNormals();
  return geo;
}

// Sleek gilded bronze nasal ridge spline running along the forward-projecting Sha snout
function createSnoutCrestSplineGeo(): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 12.2, 13.0),
    new THREE.Vector3(0, 10.6, 25.0),
    new THREE.Vector3(0, 7.8, 39.5),
    new THREE.Vector3(0, 4.4, 51.0),
    new THREE.Vector3(0, 1.4, 58.2),
  ]);
  const geo = new THREE.TubeGeometry(curve, 18, 0.78, 6, false);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    pos.setX(i, pos.getX(i) * 0.48);
  }
  geo.computeVertexNormals();
  return geo;
}

// Sleek narrow lower jaw separated cleanly beneath the upper snout for an unmistakable snarling maw
function createOrganicMandibleGeo(): THREE.BufferGeometry {
  const geo = new THREE.CylinderGeometry(1, 1, 45, 6, 12, false);
  geo.rotateX(Math.PI / 2);
  geo.translate(0, 0, 32.5); // spans z = 10 .. 55
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const t = THREE.MathUtils.clamp((z - 10) / 45, 0, 1);
    const radial = Math.hypot(x, y);
    const tipTaper = t > 0.86 ? 1 - ((t - 0.86) / 0.14) * 0.60 : 1.0;
    const rx = 5.4 * (1 - t * 0.68) * tipTaper;
    const ry = 3.1 * (1 - t * 0.55) * tipTaper;
    const jawY = -4.2 - Math.pow(t, 1.12) * 8.2; // open downward snarl separating cleanly from upper snout!
    const angle = Math.atan2(y, x);
    pos.setXYZ(
      i,
      radial > 1e-4 ? Math.cos(angle) * rx * radial : 0,
      jawY + (radial > 1e-4 ? Math.sin(angle) * ry * radial : 0),
      z
    );
  }
  geo.computeVertexNormals();
  return geo;
}

// Sharp angular jackal cheekbones & lean throat plane (zero round human cheeks!)
function createOrganicCheekGeo(): THREE.BufferGeometry {
  return createOrganicLoftGeo(-28, 16, 12, 10, (t, theta) => {
    const cosT = Math.cos(theta);
    const sinT = Math.sin(theta);
    const cheekSwell = t > 0.45 ? Math.sin(((t - 0.45) / 0.55) * Math.PI) * 7.6 : 0;
    const w = 9.8 + t * 4.8 + cheekSwell;
    const d = 10.8 + t * 4.0;
    const facet = Math.sign(cosT) * Math.pow(Math.abs(cosT), 0.74);
    return {
      x: facet * w,
      z: 2.0 + sinT * d,
    };
  });
}

// Fierce narrow slanted amber-fire beast eyes with sharp Egyptian kohl sweep
function createTriangularEyeGeo(side: -1 | 1): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(3.0 * side, -1.6);
  shape.lineTo(10.6 * side, 2.4);
  shape.lineTo(18.0 * side, 4.8);
  shape.lineTo(13.6 * side, -0.4);
  shape.lineTo(6.8 * side, -2.5);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 3.2,
    bevelEnabled: true,
    bevelSize: 0.28,
    bevelThickness: 0.28,
    bevelSegments: 1,
  });
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const out = Math.max(0, (Math.abs(pos.getX(i)) - 5.5) / 12.5);
    pos.setZ(i, pos.getZ(i) - out * 3.8);
  }
  normalizePlanarUvs(geo, 0.04);
  geo.computeVertexNormals();
  return geo;
}

// Muscular V-taper anatomical torso shell (narrow predatory waist -> wide muscular ribcage & lats)
function createOrganicTorsoGeo(): THREE.BufferGeometry {
  return createOrganicLoftGeo(0, 142, 24, 16, (t, theta) => {
    // t=0 narrow predatory waist (y=206), t=0.68 broad lat/pec flare, t=1 shoulders/clavicle
    const vFlare = 0.44 + Math.pow(t, 0.72) * 0.78 - (t > 0.82 ? (t - 0.82) * 1.15 : 0);
    const rx = 112 * vFlare;
    const rz = 32 + Math.sin(t * Math.PI * 0.82) * 26;
    const sinT = Math.sin(theta);
    const cosT = Math.cos(theta);
    // Deep sternum cleft along front midline (sinT > 0, |cosT| small) + muscular chest swell
    const frontCenter = Math.max(0, sinT) * Math.exp(-Math.pow(cosT * 2.6, 2));
    const pecBulge =
      t > 0.45 && t < 0.88 && sinT > 0.1
        ? Math.sin(((t - 0.45) / 0.43) * Math.PI) * (1 - Math.exp(-Math.pow(cosT * 2.2, 2))) * 15
        : 0;
    const ribMuscle =
      t > 0.14 && t < 0.48 && sinT > -0.2
        ? Math.sin((t - 0.14) * 38) * 2.2 * Math.abs(cosT)
        : 0;
    // Slight forward predator hunch in upper spine
    const spineArch = Math.sin(t * Math.PI * 0.75) * 8;
    return {
      x: cosT * (rx + ribMuscle),
      z: sinT * rz + pecBulge - frontCenter * (16 - t * 4) + spineArch,
    };
  });
}

// Sculpted contoured pectoral musculature (sweeps smoothly into the deltoids, no flat slabs!)
function createOrganicPectoralGeo(side: -1 | 1): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(1, 18, 14);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const ux = pos.getX(i);
    const uy = pos.getY(i);
    const uz = pos.getZ(i);
    // Stretch into anatomical sweeping chest muscle wing
    const x = side * (56 + ux * 46 + uy * 12);
    const y = uy * 32 + ux * side * 8;
    const bulge = uz > 0 ? Math.pow(uz, 0.85) * 18 : uz * 9;
    const curveBack = -Math.pow(Math.max(0, (Math.abs(x) - 42) / 68), 1.5) * 24;
    pos.setXYZ(i, x, y, bulge + curveBack);
  }
  geo.computeVertexNormals();
  return geo;
}

// Organic anatomical pelvis & hip bridge tapering smoothly into waist and thigh sockets
function createOrganicPelvisGeo(): THREE.BufferGeometry {
  return createOrganicLoftGeo(-34, 30, 22, 12, (t, theta) => {
    // Smooth rounded flare across hip sockets (t=0.35) tapering cleanly into narrow waist (t=1)
    const hipCurve = 0.85 + Math.sin(t * Math.PI * 0.85) * 0.42 - Math.pow(t, 1.45) * 0.62;
    const rx = 98 * hipCurve;
    const rz = 44 * hipCurve;
    return {
      x: Math.cos(theta) * rx,
      z: Math.sin(theta) * rz + (1 - t) * 5,
    };
  });
}

// Draped curved shendyt kilt flowing down between Set's muscular thighs
function createShendytApronGeo(): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(-24, 0);
  shape.quadraticCurveTo(0, 4, 24, 0);
  shape.quadraticCurveTo(22, -36, 13, -64);
  shape.quadraticCurveTo(0, -74, -13, -64);
  shape.quadraticCurveTo(-22, -36, -24, 0);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 7,
    bevelEnabled: true,
    bevelSize: 2.2,
    bevelThickness: 2.2,
    bevelSegments: 2,
    curveSegments: 12,
  });
  geo.translate(0, 0, -3.5);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const y = p.getY(i);
    const curve = -Math.pow(Math.abs(x) / 26, 1.6) * 7 + Math.sin(Math.min(1, -y / 72) * Math.PI) * 5;
    p.setZ(i, p.getZ(i) + curve);
  }
  geo.computeVertexNormals();
  return geo;
}

// Muscular rounded deltoid/trapezius shoulder crest (no mecha hoop or jagged samurai spikes!)
function createOrganicDeltoidGeo(side: -1 | 1): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(1, 18, 14);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const ux = pos.getX(i);
    const uy = pos.getY(i);
    const uz = pos.getZ(i);
    // Sweeping rounded deltoid dome tapering gently down into upper arm
    const downTaper = uy < 0 ? 1 + uy * 0.28 : 1 - uy * 0.14;
    const x = ux * 54 * downTaper + uy * side * -10;
    const y = uy * 42;
    const z = uz * 44 * downTaper - uy * 6;
    pos.setXYZ(i, x, y, z);
  }
  geo.computeVertexNormals();
  return geo;
}

// Muscular sculpted thigh with rounded anatomical hip-head (zero flat top cylinder disc!)
function createOrganicThighGeo(): THREE.BufferGeometry {
  return createOrganicLoftGeo(-56, 56, 18, 14, (t, theta) => {
    // Smooth rounded hip cap at top (t->1) and knee insertion at bottom (t->0), full muscular quad mid-belly
    const capRound = Math.sin(t * Math.PI);
    const swell = 0.32 + Math.pow(capRound, 0.55) * 0.88;
    const frontQuad = Math.max(0, Math.sin(theta)) * Math.sin(t * Math.PI) * 11;
    return {
      x: Math.cos(theta) * 40 * swell,
      z: Math.sin(theta) * 42 * swell + frontQuad,
    };
  });
}

// Sculpted organic shin & muscular gastrocnemius calf (keeps central canyon pass x = -75..+75 clear!)
function createGreaveGeo(): THREE.BufferGeometry {
  return createOrganicLoftGeo(-62, 62, 18, 12, (t, theta) => {
    // t=0 ankle base embedded in storm sand, t=0.68 gastrocnemius calf swell, t=1 knee cap
    const calfSwell = t > 0.25 ? Math.sin(((t - 0.25) / 0.75) * Math.PI * 0.85) * 0.32 : (0.25 - t) * 0.45;
    const baseR = 32 * (0.95 + calfSwell);
    const sinT = Math.sin(theta);
    const cosT = Math.cos(theta);
    const shinCrest = sinT > 0.35 ? (sinT - 0.35) * 11 * Math.sin(t * Math.PI * 0.9) : 0;
    const calfBack = sinT < -0.3 && t > 0.35 ? (-sinT - 0.3) * 16 * Math.sin(((t - 0.35) / 0.65) * Math.PI) : 0;
    return {
      x: cosT * baseR,
      z: sinT * (baseR * 1.06) + shinCrest - calfBack,
    };
  });
}

export interface ColossusSculptureRefs {
  pelvisGroup: THREE.Group;
  upperBodyGroup: THREE.Group;
  pauldronL: THREE.Group;
  pauldronR: THREE.Group;
  wasStaffGroup: THREE.Group;
  faceBossGroup: THREE.Group;
  nemesLGroup: THREE.Group;
  nemesRGroup: THREE.Group;
  foreheadSlit: THREE.Mesh;
  mouthChasm: THREE.Mesh;
  mouthInnerGlow: THREE.Mesh;
  nostrilJetL: THREE.Mesh;
  nostrilJetR: THREE.Mesh;
  wasCrystal: THREE.Mesh;
  wasAstrolabeOuter: THREE.Mesh;
  wasAstrolabeInner: THREE.Mesh;
  pauldronSpikes: THREE.Mesh[];
  plasmaCores: THREE.Mesh[];
}

export function buildSetColossusSculpture(
  colossusGroup: THREE.Group,
  mats: SetBossMaterials,
  geometries: THREE.BufferGeometry[],
  extraMats: THREE.Material[]
): ColossusSculptureRefs {
  const plasmaCores: THREE.Mesh[] = [];
  const pauldronSpikes: THREE.Mesh[] = [];

  // Pelvis pivot at y=184 (counter-twists smoothly against upper torso!) + Waist pivot at y=206
  const PELVIS_PIVOT_Y = 184;
  const WAIST_PIVOT_Y = 206;
  const pelvisGroup = new THREE.Group();
  pelvisGroup.position.set(0, PELVIS_PIVOT_Y, 0);
  colossusGroup.add(pelvisGroup);

  const upperBodyGroup = new THREE.Group();
  upperBodyGroup.position.set(0, WAIST_PIVOT_Y - PELVIS_PIVOT_Y, 0);
  pelvisGroup.add(upperBodyGroup);

  // A. Central Molten Storm-Plasma Spine & Ribcage Fissure Core
  const spineCoreGeo = new THREE.CylinderGeometry(42, 30, 152, 14, 4);
  const sternumOrbGeo = new THREE.OctahedronGeometry(30, 1);
  const neckPlasmaGeo = new THREE.CylinderGeometry(30, 44, 52, 12, 2);
  const jointPlasmaGeo = new THREE.IcosahedronGeometry(24, 1);
  geometries.push(spineCoreGeo, sternumOrbGeo, neckPlasmaGeo, jointPlasmaGeo);

  const spinePlasma = new THREE.Mesh(spineCoreGeo, mats.plasmaMat);
  spinePlasma.position.set(0, 266 - WAIST_PIVOT_Y, 18);
  const sternumOrb = new THREE.Mesh(sternumOrbGeo, mats.plasmaMat);
  sternumOrb.position.set(0, 290 - WAIST_PIVOT_Y, 44);
  const neckPlasma = new THREE.Mesh(neckPlasmaGeo, mats.plasmaMat);
  neckPlasma.position.set(0, 354 - WAIST_PIVOT_Y, 16);
  upperBodyGroup.add(spinePlasma, sternumOrb, neckPlasma);
  plasmaCores.push(spinePlasma, sternumOrb, neckPlasma);

  // Bronze solar collarbones & dorsal spine vertebrae stepping cleanly along curved predator back
  const cartoucheRingGeo = new THREE.TorusGeometry(36, 4.4, 8, 22);
  const dorsalVertebraGeo = new THREE.SphereGeometry(16, 10, 8);
  geometries.push(cartoucheRingGeo, dorsalVertebraGeo);
  const cartoucheRing = new THREE.Mesh(cartoucheRingGeo, mats.bronzeMat);
  cartoucheRing.position.set(0, 290 - WAIST_PIVOT_Y, 48);
  cartoucheRing.scale.set(0.84, 1.15, 0.55);
  upperBodyGroup.add(cartoucheRing);

  for (let v = 0; v < 6; v++) {
    const vert = new THREE.Mesh(dorsalVertebraGeo, v % 2 === 0 ? mats.bronzeMat : mats.obsidianMat);
    const vf = v / 5;
    vert.position.set(0, 224 - WAIST_PIVOT_Y + v * 25, -42 - Math.sin(vf * Math.PI) * 14);
    vert.scale.set(0.72 + vf * 0.25, 0.58, 1.15);
    upperBodyGroup.add(vert);
  }

  // B. Planted Muscular Legs (keeping open canyon pass-through x = -75..+75, y = 0..165m completely clear!)
  const greaveGeo = createGreaveGeo();
  const shinBandGeo = new THREE.TorusGeometry(34, 3.2, 8, 18);
  shinBandGeo.rotateX(Math.PI / 2);
  const thighGeo = createOrganicThighGeo();
  const kneeCapGeo = new THREE.SphereGeometry(24, 14, 10);
  geometries.push(greaveGeo, shinBandGeo, thighGeo, kneeCapGeo);

  for (const side of [-1, 1] as const) {
    const shin = new THREE.Mesh(greaveGeo, mats.basaltMat);
    shin.position.set(side * 124, 58, 8);
    shin.rotation.set(-0.08, side * -0.14, side * 0.06);

    const bandLow = new THREE.Mesh(shinBandGeo, mats.bronzeMat);
    bandLow.position.set(side * 127, 26, 12);
    bandLow.scale.setScalar(1.04);
    const bandHigh = new THREE.Mesh(shinBandGeo, mats.bronzeMat);
    bandHigh.position.set(side * 121, 90, 12);
    bandHigh.scale.setScalar(0.92);

    const thigh = new THREE.Mesh(thighGeo, mats.obsidianMat);
    thigh.position.set(side * 95, 145, 6);
    thigh.rotation.set(0.16, side * -0.10, side * -0.22);

    const kneePlasma = new THREE.Mesh(jointPlasmaGeo, mats.plasmaMat);
    kneePlasma.position.set(side * 116, 118, 22);
    plasmaCores.push(kneePlasma);

    const kneeCap = new THREE.Mesh(kneeCapGeo, mats.obsidianMat);
    kneeCap.position.set(side * 118, 118, 36);
    kneeCap.scale.set(0.92, 1.12, 0.72);

    colossusGroup.add(shin, bandLow, bandHigh, thigh, kneePlasma, kneeCap);
  }

  // C. Narrow Organic Pelvis, Sleek Waist Band & Draped Shendyt (zero rectangular boxes or tassets!)
  const pelvisCoreGeo = createOrganicPelvisGeo();
  const shendytApronGeo = createShendytApronGeo();
  const waistCinchGeo = new THREE.TorusGeometry(46, 5.2, 8, 28);
  waistCinchGeo.rotateX(Math.PI / 2);
  geometries.push(pelvisCoreGeo, shendytApronGeo, waistCinchGeo);

  const pelvisCore = new THREE.Mesh(pelvisCoreGeo, mats.obsidianMat);
  pelvisCore.position.set(0, 0, 4);

  const shendytApron = new THREE.Mesh(shendytApronGeo, mats.bronzeMat);
  shendytApron.position.set(0, 18, 36);
  shendytApron.rotation.x = -0.08;

  const waistCinch = new THREE.Mesh(waistCinchGeo, mats.bronzeMat);
  waistCinch.position.set(0, 20, 6);
  waistCinch.scale.set(1.18, 1.0, 0.76);

  pelvisGroup.add(pelvisCore, shendytApron, waistCinch);

  // D. Organic V-Taper Muscular Torso, Contoured Pectorals & Sweeping Usekh Collar
  const organicTorsoGeo = createOrganicTorsoGeo();
  const pecLGeo = createOrganicPectoralGeo(-1);
  const pecRGeo = createOrganicPectoralGeo(1);
  const obliqueTendonGeo = new THREE.TorusGeometry(52, 4.2, 8, 22, Math.PI * 0.78);
  const usekhArcGeo = new THREE.TorusGeometry(82, 8.2, 8, 26, Math.PI * 1.12);
  const usekhInnerArcGeo = new THREE.TorusGeometry(62, 6.2, 8, 22, Math.PI * 1.04);
  geometries.push(
    organicTorsoGeo,
    pecLGeo,
    pecRGeo,
    obliqueTendonGeo,
    usekhArcGeo,
    usekhInnerArcGeo
  );

  const organicTorso = new THREE.Mesh(organicTorsoGeo, mats.basaltMat);
  organicTorso.position.set(0, 0, 2);

  const pecL = new THREE.Mesh(pecLGeo, mats.obsidianMat);
  pecL.position.set(0, 294 - WAIST_PIVOT_Y, 44);
  pecL.rotation.set(-0.12, 0.22, -0.06);

  const pecR = new THREE.Mesh(pecRGeo, mats.obsidianMat);
  pecR.position.set(0, 294 - WAIST_PIVOT_Y, 44);
  pecR.rotation.set(-0.12, -0.22, 0.06);

  // Sleek oblique rib tendon arcs hugging the narrow waist taper organically
  for (let r = 0; r < 2; r++) {
    const obBand = new THREE.Mesh(obliqueTendonGeo, r === 0 ? mats.bronzeMat : mats.obsidianMat);
    obBand.position.set(0, 232 - WAIST_PIVOT_Y + r * 26, 22);
    obBand.rotation.set(Math.PI * 0.42, 0, Math.PI * 0.11);
    obBand.scale.set(1.0 + r * 0.16, 0.72, 1.0);
    upperBodyGroup.add(obBand);
  }

  const collarOuter = new THREE.Mesh(usekhArcGeo, mats.bronzeMat);
  collarOuter.position.set(0, 336 - WAIST_PIVOT_Y, 16);
  collarOuter.rotation.set(Math.PI * 0.44, 0, Math.PI * 0.94);
  const collarInner = new THREE.Mesh(usekhInnerArcGeo, mats.obsidianMat);
  collarInner.position.set(0, 346 - WAIST_PIVOT_Y, 18);
  collarInner.rotation.set(Math.PI * 0.44, 0, Math.PI * 0.98);

  upperBodyGroup.add(organicTorso, pecL, pecR, collarOuter, collarInner);

  // Sculpted bronze drop pendants radiating along Usekh collar rim
  const pendantGeo = new THREE.ConeGeometry(4.5, 16, 8);
  geometries.push(pendantGeo);
  for (let p = 0; p < 7; p++) {
    const ang = -Math.PI * 0.34 + (p / 6) * Math.PI * 0.68;
    const pend = new THREE.Mesh(pendantGeo, p === 3 ? mats.plasmaMat : mats.bronzeMat);
    pend.position.set(
      Math.sin(ang) * 76,
      324 - WAIST_PIVOT_Y - Math.cos(ang) * 8,
      38 + Math.cos(ang) * 40
    );
    pend.rotation.set(-0.42, ang, 0);
    pend.rotation.z = Math.PI;
    upperBodyGroup.add(pend);
  }

  // E. Smooth Organic Muscular Shoulder Deltoids (no mecha hoops or jagged samurai spikes!)
  const deltoidLGeo = createOrganicDeltoidGeo(-1);
  const deltoidRGeo = createOrganicDeltoidGeo(1);
  const deltoidRidgeGeo = new THREE.TorusGeometry(42, 4.6, 8, 22, Math.PI * 0.85);
  geometries.push(deltoidLGeo, deltoidRGeo, deltoidRidgeGeo);

  let pauldronL!: THREE.Group;
  let pauldronR!: THREE.Group;

  for (const side of [-1, 1] as const) {
    const shPlasma = new THREE.Mesh(jointPlasmaGeo, mats.plasmaMat);
    shPlasma.position.set(side * 144, 322 - WAIST_PIVOT_Y, 12);
    shPlasma.scale.setScalar(1.04);
    upperBodyGroup.add(shPlasma);
    plasmaCores.push(shPlasma);

    const pauldronGroup = new THREE.Group();
    pauldronGroup.position.set(side * 148, 326 - WAIST_PIVOT_Y, 14);

    const deltoidMuscle = new THREE.Mesh(
      side === -1 ? deltoidLGeo : deltoidRGeo,
      mats.basaltMat
    );
    deltoidMuscle.rotation.z = side * 0.22;

    const deltoidCowl = new THREE.Mesh(
      side === -1 ? deltoidLGeo : deltoidRGeo,
      mats.obsidianMat
    );
    deltoidCowl.position.set(side * -10, 12, -2);
    deltoidCowl.scale.set(0.84, 0.72, 0.86);
    deltoidCowl.rotation.z = side * 0.34;

    // Form-hugging golden muscle-seam ridge along shoulder curve (flush with anatomy, not floating ring)
    const tendonCrest = new THREE.Mesh(deltoidRidgeGeo, mats.bronzeMat);
    tendonCrest.position.set(side * 6, 4, 4);
    tendonCrest.rotation.set(0.2, side * 0.35, side * -0.58);

    pauldronGroup.add(deltoidMuscle, deltoidCowl, tendonCrest);
    upperBodyGroup.add(pauldronGroup);
    if (side === -1) pauldronL = pauldronGroup;
    else pauldronR = pauldronGroup;
  }

  // Muscular sternocleidomastoid neck columns framing the glowing neck chasm
  const neckPillarGeo = createOrganicLoftGeo(-28, 28, 12, 6, (t, theta) => {
    const r = 16 + (1 - t) * 10;
    return { x: Math.cos(theta) * r, z: Math.sin(theta) * r };
  });
  geometries.push(neckPillarGeo);
  for (const side of [-1, 1] as const) {
    const np = new THREE.Mesh(neckPillarGeo, mats.basaltMat);
    np.position.set(side * 30, 355 - WAIST_PIVOT_Y, 12);
    np.rotation.set(0.14, 0, side * 0.18);
    upperBodyGroup.add(np);
  }

  // F. Sculptural Royal Head & Canonical Forward-Snouted Set-Beast Mask (faceBossGroup scale 2.35 at y=392, z=24)
  // Dedicated matte carved volcanic basalt/obsidian & warm satin gold head materials (zero studio envMap white-out!)
  const headObsidianMat = new THREE.MeshStandardMaterial({
    color: 0x151018,
    roughness: 0.88,
    metalness: 0.04,
    emissive: new THREE.Color(0x280d03),
    emissiveIntensity: 0.22,
    envMapIntensity: 0.05,
    side: THREE.DoubleSide,
  });
  const headBasaltMat = new THREE.MeshStandardMaterial({
    color: 0x2a1f24,
    roughness: 0.86,
    metalness: 0.06,
    emissive: new THREE.Color(0x3a1404),
    emissiveIntensity: 0.26,
    envMapIntensity: 0.07,
    side: THREE.DoubleSide,
  });
  const headGoldMat = new THREE.MeshStandardMaterial({
    color: 0xda8d24,
    roughness: 0.44,
    metalness: 0.68,
    emissive: new THREE.Color(0x5c2305),
    emissiveIntensity: 0.34,
    envMapIntensity: 0.14,
    side: THREE.DoubleSide,
  });
  extraMats.push(headObsidianMat, headBasaltMat, headGoldMat);

  const faceBossGroup = new THREE.Group();
  faceBossGroup.position.set(0, 392 - WAIST_PIVOT_Y, 24);
  faceBossGroup.scale.setScalar(2.35);
  upperBodyGroup.add(faceBossGroup);

  const crownGeo = createFacetedNemesCrownGeo();
  const headbandGeo = createNemesBrowBandGeo();
  const nemesLGeo = createSculptedNemesWingGeo(-1);
  const nemesRGeo = createSculptedNemesWingGeo(1);
  const shaEarLGeo = createShaEarGeo(-1);
  const shaEarRGeo = createShaEarGeo(1);
  const shaEarRimLGeo = createShaEarRimGeo(-1);
  const shaEarRimRGeo = createShaEarRimGeo(1);
  const snoutGeo = createPredatorySnoutGeo();
  const snoutCrestGeo = createSnoutCrestSplineGeo();
  const mandibleGeo = createOrganicMandibleGeo();
  const cheekGeo = createOrganicCheekGeo();
  const eyeLGeo = createTriangularEyeGeo(-1);
  const eyeRGeo = createTriangularEyeGeo(1);

  const foreheadBlockGeo = new THREE.CylinderGeometry(2.6, 3.2, 8.5, 6, 1);
  const foreheadSlitGeo = new THREE.CylinderGeometry(0.85, 1.2, 7.5, 6, 1);
  const uraeusCrestGeo = new THREE.ConeGeometry(2.5, 7.5, 6);
  const eyeSocketGeo = new THREE.SphereGeometry(5.6, 10, 8);
  const nostrilGeo = new THREE.SphereGeometry(1.15, 8, 6);
  const nostrilJetGeo = new THREE.ConeGeometry(4.4, 24, 10, 1, true);
  const mouthChasmGeo = new THREE.CylinderGeometry(3.4, 1.8, 30, 8, 1);
  mouthChasmGeo.rotateX(Math.PI / 2);
  const mouthGlowGeo = new THREE.CylinderGeometry(2.6, 1.2, 26, 8, 1);
  mouthGlowGeo.rotateX(Math.PI / 2);
  const fangGeo = new THREE.ConeGeometry(1.08, 4.2, 5);

  geometries.push(
    crownGeo,
    headbandGeo,
    nemesLGeo,
    nemesRGeo,
    shaEarLGeo,
    shaEarRGeo,
    shaEarRimLGeo,
    shaEarRimRGeo,
    snoutGeo,
    snoutCrestGeo,
    mandibleGeo,
    eyeLGeo,
    eyeRGeo,
    cheekGeo,
    foreheadBlockGeo,
    foreheadSlitGeo,
    uraeusCrestGeo,
    eyeSocketGeo,
    nostrilGeo,
    nostrilJetGeo,
    mouthChasmGeo,
    mouthGlowGeo,
    fangGeo
  );

  // Faceted angular Pharaoh Nemes crown hood + sleek form-hugging brow diadem (zero protruding tabs!)
  const crown = new THREE.Mesh(crownGeo, headObsidianMat);
  crown.position.set(0, 1, -2);
  const headband = new THREE.Mesh(headbandGeo, headGoldMat);

  // Separate left & right sharp-faceted Nemes side wings with clean matte stone & satin gold stripes
  const nemesLGroup = new THREE.Group();
  const nemesRGroup = new THREE.Group();
  const nemesL = new THREE.Mesh(nemesLGeo, headBasaltMat);
  const nemesR = new THREE.Mesh(nemesRGeo, headBasaltMat);
  nemesLGroup.add(nemesL);
  nemesRGroup.add(nemesR);
  faceBossGroup.add(crown, headband, nemesLGroup, nemesRGroup);

  for (let b = 0; b < 4; b++) {
    const ribLGeo = createNemesGoldRibGeo(-1, b);
    const ribRGeo = createNemesGoldRibGeo(1, b);
    geometries.push(ribLGeo, ribRGeo);
    nemesLGroup.add(new THREE.Mesh(ribLGeo, headGoldMat));
    nemesRGroup.add(new THREE.Mesh(ribRGeo, headGoldMat));
  }

  // Tall Canonical Square-Truncated Trapezoid Sha Ears (dark obsidian silhouette with crisp satin-gold rim)
  const shaEarL = new THREE.Mesh(shaEarLGeo, headObsidianMat);
  shaEarL.position.set(-14.0, 24, -4.5);
  shaEarL.rotation.set(-0.08, 0, 0.11);
  const shaEarR = new THREE.Mesh(shaEarRGeo, headObsidianMat);
  shaEarR.position.set(14.0, 24, -4.5);
  shaEarR.rotation.set(-0.08, 0, -0.11);
  const earRimL = new THREE.Mesh(shaEarRimLGeo, headGoldMat);
  earRimL.position.copy(shaEarL.position);
  earRimL.rotation.copy(shaEarL.rotation);
  const earRimR = new THREE.Mesh(shaEarRimRGeo, headGoldMat);
  earRimR.position.copy(shaEarR.position);
  earRimR.rotation.copy(shaEarR.rotation);

  const innerCheek = new THREE.Mesh(cheekGeo, headObsidianMat);

  // Tucked regal Uraeus brow emblem seated cleanly against the faceted Nemes forehead
  const foreheadBlock = new THREE.Mesh(foreheadBlockGeo, headGoldMat);
  foreheadBlock.position.set(0, 17.0, 16.2);
  foreheadBlock.scale.set(1.0, 1.0, 0.72);
  const foreheadSlit = new THREE.Mesh(foreheadSlitGeo, mats.foreheadSlitMat);
  foreheadSlit.position.set(0, 17.4, 18.6);
  const uraeusCrest = new THREE.Mesh(uraeusCrestGeo, headGoldMat);
  uraeusCrest.position.set(0, 23.2, 16.6);

  const uraeusHoodGeo = new THREE.CylinderGeometry(3.1, 1.9, 5.0, 8);
  const uraeusDiscGeo = new THREE.CylinderGeometry(2.0, 2.0, 1.5, 14);
  uraeusDiscGeo.rotateX(Math.PI / 2);
  geometries.push(uraeusHoodGeo, uraeusDiscGeo);
  const uraeusHood = new THREE.Mesh(uraeusHoodGeo, headGoldMat);
  uraeusHood.position.set(0, 21.4, 17.6);
  uraeusHood.scale.set(1.1, 1, 0.48);
  const uraeusDisc = new THREE.Mesh(uraeusDiscGeo, mats.plasmaMat);
  uraeusDisc.position.set(0, 24.4, 18.3);
  faceBossGroup.add(uraeusHood, uraeusDisc);

  // Sleek recessed kohl sockets & proud blazing narrow amber beast eyes
  const socketL = new THREE.Mesh(eyeSocketGeo, mats.chasmMat);
  socketL.position.set(-9.4, 8.8, 15.8);
  socketL.scale.set(1.52, 0.48, 0.34);
  socketL.rotation.set(0.12, 0.24, -0.34);
  const socketR = new THREE.Mesh(eyeSocketGeo, mats.chasmMat);
  socketR.position.set(9.4, 8.8, 15.8);
  socketR.scale.set(1.52, 0.48, 0.34);
  socketR.rotation.set(0.12, -0.24, 0.34);

  const eyeL = new THREE.Mesh(eyeLGeo, mats.eyeMat);
  eyeL.position.set(-1.6, 8.2, 19.4);
  eyeL.rotation.set(0.06, -0.22, -0.06);
  const eyeR = new THREE.Mesh(eyeRGeo, mats.eyeMat);
  eyeR.position.set(1.6, 8.2, 19.4);
  eyeR.rotation.set(0.06, 0.22, 0.06);

  const snout = new THREE.Mesh(snoutGeo, headObsidianMat);
  const snoutCrest = new THREE.Mesh(snoutCrestGeo, headGoldMat);
  const mandible = new THREE.Mesh(mandibleGeo, headObsidianMat);

  const fangMat = new THREE.MeshStandardMaterial({
    color: 0xf0d79a,
    roughness: 0.36,
    metalness: 0.28,
    emissive: new THREE.Color(0x4a2a06),
    emissiveIntensity: 0.35,
    envMapIntensity: 0.14,
  });
  extraMats.push(fangMat);

  // Sharp canine fangs clearly visible inside the parted snarling Sha jaws
  for (const side of [-1, 1] as const) {
    const upperFang = new THREE.Mesh(fangGeo, fangMat);
    upperFang.position.set(side * 2.2, -1.6, 47.0);
    upperFang.rotation.x = Math.PI + 0.14;
    const lowerFang = new THREE.Mesh(fangGeo, fangMat);
    lowerFang.position.set(side * 1.9, -7.8, 44.5);
    lowerFang.scale.setScalar(0.84);
    lowerFang.rotation.x = -0.14;
    faceBossGroup.add(upperFang, lowerFang);
  }

  const nostrilJetMat = new THREE.MeshBasicMaterial({
    color: 0xffa642,
    transparent: true,
    opacity: 0.56,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  extraMats.push(nostrilJetMat);

  const nostrilL = new THREE.Mesh(nostrilGeo, mats.chasmMat);
  nostrilL.position.set(-1.35, -0.8, 59.5);
  nostrilL.scale.set(0.75, 1.15, 1.35);
  const nostrilR = new THREE.Mesh(nostrilGeo, mats.chasmMat);
  nostrilR.position.set(1.35, -0.8, 59.5);
  nostrilR.scale.set(0.75, 1.15, 1.35);

  const nostrilJetL = new THREE.Mesh(nostrilJetGeo, nostrilJetMat);
  nostrilJetL.position.set(-10, -0.8, 56);
  nostrilJetL.rotation.z = Math.PI / 2;
  nostrilJetL.visible = false;
  const nostrilJetR = new THREE.Mesh(nostrilJetGeo, nostrilJetMat);
  nostrilJetR.position.set(10, -0.8, 56);
  nostrilJetR.rotation.z = -Math.PI / 2;
  nostrilJetR.visible = false;

  const mouthChasm = new THREE.Mesh(mouthChasmGeo, mats.chasmMat);
  mouthChasm.position.set(0, -3.5, 34.0);
  mouthChasm.scale.set(0.95, 0.42, 1.0);
  mouthChasm.rotation.x = 0.18;

  const mouthInnerGlow = new THREE.Mesh(mouthGlowGeo, mats.mouthGlowMat);
  mouthInnerGlow.position.set(0, -3.5, 35.0);
  mouthInnerGlow.scale.set(0.82, 0.28, 0.92);
  mouthInnerGlow.rotation.x = 0.18;
  mouthInnerGlow.visible = false;

  faceBossGroup.add(
    shaEarL,
    shaEarR,
    earRimL,
    earRimR,
    innerCheek,
    foreheadBlock,
    foreheadSlit,
    uraeusCrest,
    socketL,
    socketR,
    eyeL,
    eyeR,
    snout,
    snoutCrest,
    mandible,
    nostrilL,
    nostrilR,
    nostrilJetL,
    nostrilJetR,
    mouthChasm,
    mouthInnerGlow
  );

  // G. Monumental Was-Staff with Hieroglyphic Rings, Sculpted Set Finial & Spinning Energy Vortex Crystal
  const wasStaffGroup = new THREE.Group();
  const wasShaftGeo = new THREE.CylinderGeometry(8.5, 11.2, 435, 10, 6);
  const wasGlyphBandGeo = new THREE.CylinderGeometry(11.4, 11.4, 34, 12, 1, true);
  const wasBronzeRingGeo = new THREE.TorusGeometry(12.2, 2.4, 6, 16);
  wasBronzeRingGeo.rotateX(Math.PI / 2);
  const wasForkGeo = new THREE.CylinderGeometry(5.5, 3.2, 62, 6);
  const wasHeadSkullGeo = new THREE.DodecahedronGeometry(19, 0);
  const wasSnoutGeo = new THREE.CylinderGeometry(5.5, 8.5, 44, 6);
  const wasEarGeo = createShaEarGeo(1);
  const wasCrystalGeo = new THREE.OctahedronGeometry(16, 0);
  const wasAstroOuterGeo = new THREE.TorusGeometry(28, 2.2, 8, 32);
  const wasAstroInnerGeo = new THREE.TorusGeometry(21, 1.8, 8, 28);

  geometries.push(
    wasShaftGeo,
    wasGlyphBandGeo,
    wasBronzeRingGeo,
    wasForkGeo,
    wasHeadSkullGeo,
    wasSnoutGeo,
    wasEarGeo,
    wasCrystalGeo,
    wasAstroOuterGeo,
    wasAstroInnerGeo
  );

  const wasShaft = new THREE.Mesh(wasShaftGeo, mats.obsidianMat);
  wasShaft.position.y = 228;
  wasStaffGroup.add(wasShaft);

  // Hieroglyphic glowing collars spaced along the monolith shaft
  for (const bandY of [88, 178, 268, 358, 418]) {
    const gBand = new THREE.Mesh(wasGlyphBandGeo, mats.hieroglyphMat);
    gBand.position.y = bandY;
    const ringBot = new THREE.Mesh(wasBronzeRingGeo, mats.bronzeMat);
    ringBot.position.y = bandY - 17;
    const ringTop = new THREE.Mesh(wasBronzeRingGeo, mats.bronzeMat);
    ringTop.position.y = bandY + 17;
    wasStaffGroup.add(gBand, ringBot, ringTop);
  }

  const wasForkL = new THREE.Mesh(wasForkGeo, mats.bronzeMat);
  wasForkL.position.set(-15, 22, 0);
  wasForkL.rotation.z = 0.44;
  const wasForkR = new THREE.Mesh(wasForkGeo, mats.bronzeMat);
  wasForkR.position.set(15, 22, 0);
  wasForkR.rotation.z = -0.44;

  // Sculpted Set-Animal Finial atop Was-Staff (no cube!)
  const wasHeadSkull = new THREE.Mesh(wasHeadSkullGeo, mats.bronzeMat);
  wasHeadSkull.position.set(0, 452, 8);
  wasHeadSkull.scale.set(0.85, 0.92, 1.45);

  const wasSnout = new THREE.Mesh(wasSnoutGeo, mats.bronzeMat);
  wasSnout.position.set(0, 434, 34);
  wasSnout.rotation.x = 0.42;

  const wasEarL = new THREE.Mesh(wasEarGeo, mats.obsidianMat);
  wasEarL.position.set(-9, 464, -4);
  wasEarL.scale.set(0.65, 0.92, 0.72);
  wasEarL.rotation.z = 0.08;
  const wasEarR = new THREE.Mesh(wasEarGeo, mats.obsidianMat);
  wasEarR.position.set(9, 464, -4);
  wasEarR.scale.set(0.65, 0.92, 0.72);
  wasEarR.rotation.z = -0.08;

  // Spinning Storm Vortex Crystal & Counter-Rotating Astrolabe Rings crowned above staff finial
  const wasCrystal = new THREE.Mesh(wasCrystalGeo, mats.plasmaMat);
  wasCrystal.position.set(0, 498, 4);
  wasCrystal.scale.set(0.9, 1.45, 0.9);

  const wasAstrolabeOuter = new THREE.Mesh(wasAstroOuterGeo, mats.bronzeMat);
  wasAstrolabeOuter.position.set(0, 498, 4);
  const wasAstrolabeInner = new THREE.Mesh(wasAstroInnerGeo, mats.hieroglyphMat);
  wasAstrolabeInner.position.set(0, 498, 4);

  wasStaffGroup.add(
    wasForkL,
    wasForkR,
    wasHeadSkull,
    wasSnout,
    wasEarL,
    wasEarR,
    wasCrystal,
    wasAstrolabeOuter,
    wasAstrolabeInner
  );
  wasStaffGroup.position.set(272, 0, 56);
  wasStaffGroup.rotation.set(0.03, -0.18, -0.04);
  colossusGroup.add(wasStaffGroup);

  return {
    pelvisGroup,
    upperBodyGroup,
    pauldronL,
    pauldronR,
    wasStaffGroup,
    faceBossGroup,
    nemesLGroup,
    nemesRGroup,
    foreheadSlit,
    mouthChasm,
    mouthInnerGlow,
    nostrilJetL,
    nostrilJetR,
    wasCrystal,
    wasAstrolabeOuter,
    wasAstrolabeInner,
    pauldronSpikes,
    plasmaCores,
  };
}

export interface StormVortexAtmosphere {
  funnelGroup: THREE.Group;
  shardMesh: THREE.Mesh;
  lightningGroup: THREE.Group;
  lightningBolts: THREE.Mesh[];
  updateAtmosphere: (time: number, isFrozen: boolean, inFinale: boolean, settleFrac: number, charge: number) => void;
}

export function buildStormVortexAtmosphere(
  root: THREE.Group,
  mats: SetBossMaterials,
  geometries: THREE.BufferGeometry[]
): StormVortexAtmosphere {
  // 1. Multi-layered Swirling Tornado Funnel Shaders around Set's Base & Legs (replaces misty sprite squares!)
  const funnelGroup = new THREE.Group();
  funnelGroup.position.set(0, 0, -760);

  const outerFunnelGeo = new THREE.CylinderGeometry(205, 315, 165, 36, 12, true);
  outerFunnelGeo.translate(0, 82.5, 0);
  const innerFunnelGeo = new THREE.CylinderGeometry(148, 225, 132, 32, 10, true);
  innerFunnelGeo.translate(0, 66, 0);
  const lowSkirtGeo = new THREE.CylinderGeometry(285, 395, 58, 36, 6, true);
  lowSkirtGeo.translate(0, 29, 0);
  geometries.push(outerFunnelGeo, innerFunnelGeo, lowSkirtGeo);

  const outerFunnel = new THREE.Mesh(outerFunnelGeo, mats.vortexFunnelMat);
  const innerFunnel = new THREE.Mesh(innerFunnelGeo, mats.vortexFunnelMat);
  innerFunnel.rotation.y = Math.PI * 0.45;
  const lowSkirt = new THREE.Mesh(lowSkirtGeo, mats.vortexFunnelMat);
  funnelGroup.add(outerFunnel, innerFunnel, lowSkirt);
  root.add(funnelGroup);

  // 2. 1,800 Fine Angular Sand & Obsidian Vortex Shards via GPU-Animated InstancedBufferGeometry
  const SHARD_COUNT = 1800;
  const baseShardGeo = new THREE.OctahedronGeometry(1.75, 0);
  baseShardGeo.scale(0.42, 1.55, 0.36);
  const instGeo = new THREE.InstancedBufferGeometry();
  if (baseShardGeo.index) {
    instGeo.setIndex(baseShardGeo.index.clone());
  }
  instGeo.setAttribute('position', baseShardGeo.attributes.position.clone());
  instGeo.instanceCount = SHARD_COUNT;

  const seeds = new Float32Array(SHARD_COUNT * 4);
  const tints = new Float32Array(SHARD_COUNT);
  for (let i = 0; i < SHARD_COUNT; i++) {
    const r0 = hash2D(i * 1.13, 3.7);
    const r1 = hash2D(i * 2.41, 7.1);
    const r2 = hash2D(i * 3.89, 11.3);
    const r3 = hash2D(i * 5.07, 17.9);
    const isAnkleBelt = i < 820;
    const isShoulderHalo = i >= 820 && i < 1460;
    const radius = isAnkleBelt
      ? 145 + r1 * 210
      : isShoulderHalo
        ? 210 + r1 * 255
        : 360 + r1 * 380;
    const baseY = isAnkleBelt
      ? 6 + r2 * 165
      : isShoulderHalo
        ? 165 + r2 * 295
        : 18 + r2 * 240;
    const speed = (isAnkleBelt ? 1.25 : isShoulderHalo ? 0.72 : 0.38) * (0.65 + r3 * 0.85);
    seeds[i * 4 + 0] = r0 * Math.PI * 2;
    seeds[i * 4 + 1] = radius;
    seeds[i * 4 + 2] = baseY;
    seeds[i * 4 + 3] = speed;
    tints[i] = r3 > 0.32 ? 1.0 : 0.0; // mix of obsidian chips and golden sand shards
  }
  instGeo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seeds, 4));
  instGeo.setAttribute('aTint', new THREE.InstancedBufferAttribute(tints, 1));
  instGeo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 180, -760), 920);
  baseShardGeo.dispose();
  geometries.push(instGeo);

  const shardMesh = new THREE.Mesh(instGeo, mats.shardVortexMat);
  shardMesh.frustumCulled = true;
  root.add(shardMesh);

  // 3. Sharp Forked Storm Lightning Flashes around Set's Shoulders, Crown & Was-Staff
  const lightningGroup = new THREE.Group();
  lightningGroup.position.set(0, 0, -760);
  root.add(lightningGroup);

  const lightningBolts: THREE.Mesh[] = [];
  const createJaggedBoltGeo = (seed: number): THREE.BufferGeometry => {
    const pts: THREE.Vector3[] = [];
    const segs = 10;
    for (let s = 0; s <= segs; s++) {
      const f = s / segs;
      const jitterX = s === 0 || s === segs ? 0 : (hash2D(seed + s, 19.3) - 0.5) * 38;
      const jitterZ = s === 0 || s === segs ? 0 : (hash2D(seed + s, 31.7) - 0.5) * 28;
      pts.push(new THREE.Vector3(jitterX, -f * 155, jitterZ));
    }
    const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal', 0.1);
    const geo = new THREE.TubeGeometry(curve, 16, 1.85, 4, false);
    geometries.push(geo);
    return geo;
  };

  const boltAnchors: Array<[number, number, number, number]> = [
    [-195, 435, 18, 0.25],
    [195, 435, 18, -0.25],
    [-85, 505, -24, 0.14],
    [274, 525, 56, -0.18],
    [95, 505, -24, -0.14],
  ];
  for (let i = 0; i < boltAnchors.length; i++) {
    const [bx, by, bz, rz] = boltAnchors[i];
    const boltGeo = createJaggedBoltGeo(i * 13 + 7);
    const bolt = new THREE.Mesh(boltGeo, mats.lightningMat);
    bolt.position.set(bx, by, bz);
    bolt.rotation.z = rz;
    bolt.visible = false;
    lightningGroup.add(bolt);
    lightningBolts.push(bolt);
  }

  return {
    funnelGroup,
    shardMesh,
    lightningGroup,
    lightningBolts,
    updateAtmosphere: (time, isFrozen, inFinale, settleFrac, charge) => {
      const showFunnel = !inFinale || settleFrac < 0.92;
      const showShards = !inFinale || settleFrac < 0.95;
      funnelGroup.visible = showFunnel;
      shardMesh.visible = showShards;

      if (showFunnel) {
        mats.vortexFunnelUniforms.uTime.value = time;
        mats.vortexFunnelUniforms.uFreeze.value = isFrozen ? 1 : 0;
        mats.vortexFunnelUniforms.uOpacity.value = inFinale
          ? Math.max(0, 0.72 * (1 - settleFrac * 1.1))
          : 0.92;
        mats.vortexFunnelUniforms.uIntensity.value = 0.55 + charge * 0.75;
        if (!isFrozen) {
          funnelGroup.rotation.y = -time * 0.35;
        }
      }

      if (showShards) {
        mats.shardVortexUniforms.uTime.value = time;
        mats.shardVortexUniforms.uFreeze.value = isFrozen ? 1 : 0;
        mats.shardVortexUniforms.uSettleFrac.value = inFinale ? settleFrac : 0;
        mats.shardVortexUniforms.uOpacity.value = inFinale ? Math.max(0.15, 0.85 - settleFrac * 0.65) : 0.94;
        mats.shardVortexUniforms.uCharge.value = charge;
      }

      // Stochastic crisp lightning flashes (high contrast, zero lingering fog)
      lightningGroup.visible = !inFinale && !isFrozen;
      if (lightningGroup.visible) {
        const rate = 2.6 + charge * 3.8;
        let anyVisible = false;
        for (let i = 0; i < lightningBolts.length; i++) {
          const cycle = (time * rate + i * 1.37) % 3.2;
          const on = cycle < 0.24 || (cycle > 0.38 && cycle < 0.52);
          lightningBolts[i].visible = on;
          if (on) anyVisible = true;
        }
        if (anyVisible) {
          mats.lightningMat.opacity = 0.78 + Math.sin(time * 48) * 0.2;
        }
      }
    },
  };
}
