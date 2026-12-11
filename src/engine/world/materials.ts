import * as THREE from 'three';
import {
  createCachedCanvasTexture,
  DrawContext,
  getKtx2Loader,
  getOrBakeProceduralSurface,
} from './textureCache';

export interface ProceduralMaterialSet {
  sycamore: THREE.MeshPhysicalMaterial;
  sycamoreDark: THREE.MeshStandardMaterial;
  bronze: THREE.MeshStandardMaterial;
  wax: THREE.MeshPhysicalMaterial;
  obsidian: THREE.MeshStandardMaterial;
  limestone: THREE.MeshStandardMaterial;
  limestoneDark: THREE.MeshStandardMaterial;
  mudbrick: THREE.MeshStandardMaterial;
  palmBark: THREE.MeshStandardMaterial;
  palmFrond: THREE.MeshStandardMaterial;
  moss: THREE.MeshStandardMaterial;
  lotusPetal: THREE.MeshPhysicalMaterial;
  sand: THREE.MeshStandardMaterial;
  nileWater: THREE.MeshPhysicalMaterial;
  papyrus: THREE.MeshStandardMaterial;
  rock: THREE.MeshStandardMaterial;
  linenSail: THREE.MeshPhysicalMaterial;
  starGold: THREE.MeshStandardMaterial;
  anomalyShadow: THREE.MeshStandardMaterial;
  dispose: () => void;
}

interface TextureTracker {
  track: <T extends THREE.Texture>(tex: T) => T;
}

function createNormalTextureFromHeightKey(
  normalKey: string,
  heightKey: string,
  size: number,
  heightPainter: (ctx: DrawContext) => void,
  strength: number,
  repeatX: number,
  repeatY: number,
  maxAniso: number,
  tracker: TextureTracker
): THREE.CanvasTexture {
  const heightSurface = getOrBakeProceduralSurface(
    heightKey,
    size,
    size,
    (ctx) => heightPainter(ctx),
    true
  );

  return tracker.track(
    createCachedCanvasTexture(
      normalKey,
      size,
      size,
      (nCtx) => {
        const srcCtx = heightSurface.getContext('2d', { willReadFrequently: true }) as DrawContext;
        const src = srcCtx.getImageData(0, 0, size, size).data;
        const dst = nCtx.createImageData(size, size);
        const sample = (x: number, y: number) => {
          const wx = ((x % size) + size) % size;
          const wy = ((y % size) + size) % size;
          return src[(wy * size + wx) * 4] / 255;
        };

        for (let y = 0; y < size; y++) {
          for (let x = 0; x < size; x++) {
            const dx = (sample(x + 1, y) - sample(x - 1, y)) * strength;
            const dy = (sample(x, y + 1) - sample(x, y - 1)) * strength;
            let nx = -dx;
            let ny = -dy;
            let nz = 1.0;
            const len = Math.hypot(nx, ny, nz) || 1;
            nx /= len;
            ny /= len;
            nz /= len;
            const idx = (y * size + x) * 4;
            dst.data[idx] = Math.round((nx * 0.5 + 0.5) * 255);
            dst.data[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
            dst.data[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
            dst.data[idx + 3] = 255;
          }
        }
        nCtx.putImageData(dst, 0, 0);
      },
      { repeatX, repeatY, anisotropy: maxAniso, readFrequently: true }
    )
  );
}

function createSycamoreTextures(maxAniso: number, tracker: TextureTracker) {
  const map = tracker.track(
    createCachedCanvasTexture(
      'world_sycamore_albedo_256',
      256,
      256,
      (aCtx) => {
        aCtx.fillStyle = '#b98952';
        aCtx.fillRect(0, 0, 256, 256);

        for (let y = 0; y < 256; y += 2) {
          const wave = Math.sin(y * 0.12) * 14 + (Math.random() - 0.5) * 18;
          const tone = Math.floor(155 + wave);
          aCtx.fillStyle = `rgb(${tone + 22}, ${tone - 18}, ${tone - 68})`;
          aCtx.fillRect(0, y, 256, 2);
        }

        aCtx.strokeStyle = 'rgba(65, 40, 18, 0.22)';
        for (let i = 0; i < 42; i++) {
          aCtx.beginPath();
          const y = Math.random() * 256;
          aCtx.moveTo(0, y);
          aCtx.bezierCurveTo(
            85,
            y + (Math.random() - 0.5) * 10,
            170,
            y + (Math.random() - 0.5) * 10,
            256,
            y
          );
          aCtx.stroke();
        }
      },
      { colorSpace: THREE.SRGBColorSpace, anisotropy: maxAniso }
    )
  );

  const paintRough = (rCtx: DrawContext) => {
    rCtx.fillStyle = '#9a9a9a';
    rCtx.fillRect(0, 0, 256, 256);
    for (let y = 0; y < 256; y += 2) {
      const rVal = Math.floor(135 + (Math.random() - 0.5) * 45);
      rCtx.fillStyle = `rgb(${rVal},${rVal},${rVal})`;
      rCtx.fillRect(0, y, 256, 2);
    }
  };

  const roughnessMap = tracker.track(
    createCachedCanvasTexture('world_sycamore_rough_256', 256, 256, paintRough, {
      anisotropy: maxAniso,
      readFrequently: true,
    })
  );

  const normalMap = createNormalTextureFromHeightKey(
    'world_sycamore_normal_256',
    'world_sycamore_rough_256',
    256,
    paintRough,
    1.8,
    1,
    1,
    maxAniso,
    tracker
  );

  return { map, roughnessMap, normalMap };
}

function createLimestoneTextures(maxAniso: number, tracker: TextureTracker) {
  const map = tracker.track(
    createCachedCanvasTexture(
      'world_limestone_albedo_256',
      256,
      256,
      (aCtx) => {
        aCtx.fillStyle = '#c8af84';
        aCtx.fillRect(0, 0, 256, 256);
        const rows = 4;
        const rowH = 256 / rows;
        for (let r = 0; r < rows; r++) {
          const offset = (r % 2) * 64;
          for (let x = -64; x < 256; x += 128) {
            const shade = Math.floor((Math.random() - 0.5) * 22);
            aCtx.fillStyle = `rgb(${198 + shade}, ${172 + shade}, ${130 + shade})`;
            aCtx.fillRect(x + offset + 2, r * rowH + 2, 124, rowH - 4);
          }
          aCtx.fillStyle = 'rgba(85, 68, 45, 0.45)';
          aCtx.fillRect(0, r * rowH, 256, 3);
        }
        for (let i = 0; i < 700; i++) {
          const px = Math.random() * 256;
          const py = Math.random() * 256;
          const s = 1 + Math.random() * 2.8;
          aCtx.fillStyle = Math.random() > 0.5 ? 'rgba(92,72,46,0.16)' : 'rgba(235,214,176,0.14)';
          aCtx.fillRect(px, py, s, s);
        }
      },
      { colorSpace: THREE.SRGBColorSpace, repeatX: 3, repeatY: 3, anisotropy: maxAniso }
    )
  );

  const paintHeight = (hCtx: DrawContext) => {
    hCtx.fillStyle = '#888888';
    hCtx.fillRect(0, 0, 256, 256);
    const rows = 4;
    const rowH = 256 / rows;
    for (let r = 0; r < rows; r++) {
      const offset = (r % 2) * 64;
      for (let x = -64; x < 256; x += 128) {
        const hv = Math.floor(148 + (Math.random() - 0.5) * 28);
        hCtx.fillStyle = `rgb(${hv},${hv},${hv})`;
        hCtx.fillRect(x + offset + 3, r * rowH + 3, 122, rowH - 6);
      }
      hCtx.fillStyle = '#404040';
      hCtx.fillRect(0, r * rowH, 256, 3);
    }
    for (let i = 0; i < 700; i++) {
      const px = Math.random() * 256;
      const py = Math.random() * 256;
      const s = 1 + Math.random() * 2.8;
      hCtx.fillStyle = Math.random() > 0.5 ? '#585858' : '#b2b2b2';
      hCtx.fillRect(px, py, s, s);
    }
  };

  const roughnessMap = tracker.track(
    createCachedCanvasTexture(
      'world_limestone_rough_256',
      256,
      256,
      (rCtx) => {
        rCtx.fillStyle = '#c8c8c8';
        rCtx.fillRect(0, 0, 256, 256);
        const rows = 4;
        const rowH = 256 / rows;
        for (let r = 0; r < rows; r++) {
          const offset = (r % 2) * 64;
          for (let x = -64; x < 256; x += 128) {
            const rv = Math.floor(195 + (Math.random() - 0.5) * 35);
            rCtx.fillStyle = `rgb(${rv},${rv},${rv})`;
            rCtx.fillRect(x + offset + 2, r * rowH + 2, 124, rowH - 4);
          }
          rCtx.fillStyle = '#efefef';
          rCtx.fillRect(0, r * rowH, 256, 3);
        }
      },
      { repeatX: 3, repeatY: 3, anisotropy: maxAniso }
    )
  );

  const normalMap = createNormalTextureFromHeightKey(
    'world_limestone_normal_256',
    'world_limestone_height_256',
    256,
    paintHeight,
    2.2,
    3,
    3,
    maxAniso,
    tracker
  );

  return { map, roughnessMap, normalMap };
}

function createMudbrickTextures(maxAniso: number, tracker: TextureTracker) {
  const map = tracker.track(
    createCachedCanvasTexture(
      'world_mudbrick_albedo_256',
      256,
      256,
      (aCtx) => {
        aCtx.fillStyle = '#9b744b';
        aCtx.fillRect(0, 0, 256, 256);

        const rows = 8;
        const rowH = 256 / rows;
        for (let r = 0; r < rows; r++) {
          const off = (r % 2) * 32;
          for (let x = -32; x < 256; x += 64) {
            const d = Math.floor((Math.random() - 0.5) * 26);
            aCtx.fillStyle = `rgb(${156 + d}, ${116 + d}, ${74 + Math.floor(d * 0.7)})`;
            aCtx.fillRect(x + off + 2, r * rowH + 2, 60, rowH - 4);
          }
          aCtx.fillStyle = 'rgba(58, 40, 22, 0.5)';
          aCtx.fillRect(0, r * rowH, 256, 2);
        }

        // Straw temper flecks in Nile mud brick
        aCtx.strokeStyle = 'rgba(218, 188, 125, 0.35)';
        for (let i = 0; i < 140; i++) {
          const sx = Math.random() * 256;
          const sy = Math.random() * 256;
          aCtx.beginPath();
          aCtx.moveTo(sx, sy);
          aCtx.lineTo(sx + (Math.random() - 0.5) * 10, sy + (Math.random() - 0.5) * 6);
          aCtx.stroke();
        }
      },
      { colorSpace: THREE.SRGBColorSpace, repeatX: 3, repeatY: 3, anisotropy: maxAniso }
    )
  );

  const normalMap = createNormalTextureFromHeightKey(
    'world_mudbrick_normal_256',
    'world_mudbrick_height_256',
    256,
    (hCtx) => {
      hCtx.fillStyle = '#707070';
      hCtx.fillRect(0, 0, 256, 256);
      const rows = 8;
      const rowH = 256 / rows;
      for (let r = 0; r < rows; r++) {
        const off = (r % 2) * 32;
        for (let x = -32; x < 256; x += 64) {
          const hv = Math.floor(155 + (Math.random() - 0.5) * 40);
          hCtx.fillStyle = `rgb(${hv},${hv},${hv})`;
          hCtx.fillRect(x + off + 2, r * rowH + 2, 60, rowH - 4);
        }
      }
    },
    2.5,
    3,
    3,
    maxAniso,
    tracker
  );

  return { map, normalMap };
}

function createPalmBarkTextures(maxAniso: number, tracker: TextureTracker) {
  const map = tracker.track(
    createCachedCanvasTexture(
      'world_palmbark_albedo_128',
      128,
      128,
      (aCtx) => {
        aCtx.fillStyle = '#6f4e31';
        aCtx.fillRect(0, 0, 128, 128);
        const rowH = 16;
        for (let y = 0; y < 128; y += rowH) {
          const shift = ((y / rowH) % 2) * 16;
          for (let x = -16; x < 128; x += 32) {
            const shade = Math.floor((Math.random() - 0.5) * 20);
            aCtx.fillStyle = `rgb(${112 + shade}, ${78 + shade}, ${48 + Math.floor(shade * 0.6)})`;
            aCtx.beginPath();
            aCtx.moveTo(x + shift + 16, y);
            aCtx.lineTo(x + shift + 30, y + rowH * 0.7);
            aCtx.lineTo(x + shift + 16, y + rowH);
            aCtx.lineTo(x + shift + 2, y + rowH * 0.7);
            aCtx.closePath();
            aCtx.fill();
          }
        }
      },
      { colorSpace: THREE.SRGBColorSpace, repeatX: 2, repeatY: 6, anisotropy: maxAniso }
    )
  );

  const normalMap = createNormalTextureFromHeightKey(
    'world_palmbark_normal_128',
    'world_palmbark_height_128',
    128,
    (hCtx) => {
      hCtx.fillStyle = '#808080';
      hCtx.fillRect(0, 0, 128, 128);
      const rowH = 16;
      for (let y = 0; y < 128; y += rowH) {
        const shift = ((y / rowH) % 2) * 16;
        for (let x = -16; x < 128; x += 32) {
          hCtx.fillStyle = '#c8c8c8';
          hCtx.fillRect(x + shift + 5, y + 3, 22, rowH - 5);
        }
      }
    },
    2.4,
    2,
    6,
    maxAniso,
    tracker
  );

  return { map, normalMap };
}

function createMossAlphaTexture(maxAniso: number, tracker: TextureTracker) {
  const map = tracker.track(
    createCachedCanvasTexture(
      'world_moss_albedo_128',
      128,
      128,
      (aCtx) => {
        aCtx.fillStyle = '#2d441f';
        aCtx.fillRect(0, 0, 128, 128);
        for (let i = 0; i < 420; i++) {
          const px = Math.random() * 128;
          const py = Math.random() * 128;
          const r = 1.2 + Math.random() * 2.5;
          aCtx.fillStyle = i % 3 === 0 ? '#3a5426' : i % 3 === 1 ? '#233617' : '#4a5c28';
          aCtx.beginPath();
          aCtx.arc(px, py, r, 0, Math.PI * 2);
          aCtx.fill();
        }
      },
      { colorSpace: THREE.SRGBColorSpace, wrapRepeat: false, anisotropy: maxAniso }
    )
  );

  const alphaMap = tracker.track(
    createCachedCanvasTexture(
      'world_moss_alpha_128',
      128,
      128,
      (alCtx) => {
        alCtx.fillStyle = '#000000';
        alCtx.fillRect(0, 0, 128, 128);
        for (let b = 0; b < 9; b++) {
          const cx = 36 + Math.random() * 56;
          const cy = 36 + Math.random() * 56;
          const rOuter = 14 + Math.random() * 20;
          const grad = alCtx.createRadialGradient(cx, cy, 2, cx, cy, rOuter);
          grad.addColorStop(0, 'rgba(245,245,245,0.92)');
          grad.addColorStop(0.55, 'rgba(180,180,180,0.55)');
          grad.addColorStop(1, 'rgba(0,0,0,0)');
          alCtx.fillStyle = grad;
          alCtx.fillRect(0, 0, 128, 128);
        }
      },
      { wrapRepeat: false, anisotropy: maxAniso }
    )
  );

  const normalMap = createNormalTextureFromHeightKey(
    'world_moss_normal_128',
    'world_moss_height_128',
    128,
    (hCtx) => {
      hCtx.fillStyle = '#808080';
      hCtx.fillRect(0, 0, 128, 128);
      for (let i = 0; i < 420; i++) {
        const px = Math.random() * 128;
        const py = Math.random() * 128;
        const r = 1.2 + Math.random() * 2.5;
        hCtx.fillStyle = i % 2 === 0 ? '#b0b0b0' : '#505050';
        hCtx.beginPath();
        hCtx.arc(px, py, r, 0, Math.PI * 2);
        hCtx.fill();
      }
    },
    1.8,
    1,
    1,
    maxAniso,
    tracker
  );

  return { map, alphaMap, normalMap };
}

function createSandTextures(maxAniso: number, tracker: TextureTracker) {
  const map = tracker.track(
    createCachedCanvasTexture(
      'world_sand_albedo_256',
      256,
      256,
      (aCtx) => {
        aCtx.fillStyle = '#cfa971';
        aCtx.fillRect(0, 0, 256, 256);
        for (let y = 0; y < 256; y++) {
          const ripple = Math.sin((y / 256) * Math.PI * 16) * 16;
          const c = Math.floor(204 + ripple * 0.45);
          aCtx.fillStyle = `rgb(${c}, ${c - 34}, ${c - 86})`;
          aCtx.fillRect(0, y, 256, 1);
        }
        for (let i = 0; i < 480; i++) {
          aCtx.fillStyle = 'rgba(255,240,205,0.08)';
          aCtx.fillRect(Math.random() * 256, Math.random() * 256, 2, 2);
        }
      },
      { colorSpace: THREE.SRGBColorSpace, repeatX: 18, repeatY: 18, anisotropy: maxAniso }
    )
  );

  const paintHeight = (hCtx: DrawContext) => {
    hCtx.fillStyle = '#808080';
    hCtx.fillRect(0, 0, 256, 256);
    for (let y = 0; y < 256; y++) {
      const ripple = Math.sin((y / 256) * Math.PI * 16) * 16;
      const b = Math.floor(128 + ripple * 2.4);
      hCtx.fillStyle = `rgb(${b},${b},${b})`;
      hCtx.fillRect(0, y, 256, 1);
    }
  };

  const bumpMap = tracker.track(
    createCachedCanvasTexture('world_sand_height_256', 256, 256, paintHeight, {
      repeatX: 18,
      repeatY: 18,
      anisotropy: maxAniso,
      readFrequently: true,
    })
  );

  const normalMap = createNormalTextureFromHeightKey(
    'world_sand_normal_256',
    'world_sand_height_256',
    256,
    paintHeight,
    1.4,
    18,
    18,
    maxAniso,
    tracker
  );

  return { map, bumpMap, normalMap };
}

function createWaterBumpTexture(maxAniso: number, tracker: TextureTracker) {
  return tracker.track(
    createCachedCanvasTexture(
      'world_water_bump_256',
      256,
      256,
      (ctx) => {
        ctx.fillStyle = '#808080';
        ctx.fillRect(0, 0, 256, 256);
        for (let i = 0; i < 140; i++) {
          const x = Math.random() * 256;
          const y = Math.random() * 256;
          const w = 16 + Math.random() * 44;
          const g = ctx.createLinearGradient(x, y, x + w, y + 4);
          g.addColorStop(0, 'rgba(128,128,128,0)');
          g.addColorStop(0.5, 'rgba(210,210,210,0.45)');
          g.addColorStop(1, 'rgba(128,128,128,0)');
          ctx.fillStyle = g;
          ctx.fillRect(x, y, w, 4);
        }
      },
      { repeatX: 10, repeatY: 24, anisotropy: maxAniso }
    )
  );
}

export function createProceduralMaterials(
  renderer: THREE.WebGLRenderer,
  _isSoftwareGl: boolean
): ProceduralMaterialSet {
  // Detect GPU compressed texture capability (Basis / KTX2 pipeline readiness, zero network fetches)
  getKtx2Loader(renderer);
  const maxAniso = renderer.capabilities.getMaxAnisotropy();
  const textures: THREE.Texture[] = [];
  const tracker: TextureTracker = {
    track: <T extends THREE.Texture>(tex: T) => {
      textures.push(tex);
      return tex;
    },
  };

  const syc = createSycamoreTextures(maxAniso, tracker);
  const lime = createLimestoneTextures(maxAniso, tracker);
  const mud = createMudbrickTextures(maxAniso, tracker);
  const palm = createPalmBarkTextures(maxAniso, tracker);
  const mossTex = createMossAlphaTexture(maxAniso, tracker);
  const sandTex = createSandTextures(maxAniso, tracker);
  const waterBump = createWaterBumpTexture(maxAniso, tracker);
  const materials: THREE.Material[] = [];

  // All wood, stone, sand, cloth, vegetation, water, and obsidian use matte/dusty roughness floors
  // Zero emissive glow on anything except starGold (Chapter 5 Starry Trail) and Chapter 1 kerosene lantern!
  const sycamore = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    map: syc.map,
    roughnessMap: syc.roughnessMap,
    normalMap: syc.normalMap,
    normalScale: new THREE.Vector2(0.55, 0.55),
    roughness: 0.72,
    metalness: 0.02,
    anisotropy: 0.35,
    clearcoat: 0.0,
  });

  const sycamoreDark = new THREE.MeshStandardMaterial({
    color: 0x764f2b,
    map: syc.map,
    normalMap: syc.normalMap,
    normalScale: new THREE.Vector2(0.6, 0.6),
    roughness: 0.82,
    metalness: 0.02,
  });

  // Aged matte cast bronze (roughness >= 0.45, zero mirror clearcoat)
  const bronze = new THREE.MeshStandardMaterial({
    color: 0xba8843,
    roughness: 0.52,
    metalness: 0.82,
  });

  // Beeswax seal: dusty aged wax, matte-satin >= 0.62
  const wax = new THREE.MeshPhysicalMaterial({
    color: 0xc99c4a,
    roughness: 0.64,
    metalness: 0.0,
    clearcoat: 0.0,
    sheen: 0.25,
    sheenColor: new THREE.Color(0xebd29a),
  });

  // Inlaid carved obsidian eye: volcanic stone without mirror bloom
  const obsidian = new THREE.MeshStandardMaterial({
    color: 0x161923,
    roughness: 0.52,
    metalness: 0.08,
  });

  const limestone = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: lime.map,
    normalMap: lime.normalMap,
    normalScale: new THREE.Vector2(0.7, 0.7),
    roughnessMap: lime.roughnessMap,
    roughness: 0.9,
    metalness: 0.02,
  });

  const limestoneDark = new THREE.MeshStandardMaterial({
    color: 0x948063,
    map: lime.map,
    normalMap: lime.normalMap,
    normalScale: new THREE.Vector2(0.85, 0.85),
    roughnessMap: lime.roughnessMap,
    roughness: 0.94,
    metalness: 0.02,
  });

  const mudbrick = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: mud.map,
    normalMap: mud.normalMap,
    normalScale: new THREE.Vector2(0.85, 0.85),
    roughness: 0.95,
    metalness: 0.0,
  });

  const palmBark = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: palm.map,
    normalMap: palm.normalMap,
    normalScale: new THREE.Vector2(0.9, 0.9),
    roughness: 0.88,
    metalness: 0.0,
  });

  const palmFrond = new THREE.MeshStandardMaterial({
    color: 0xffffff, // Tinted per-instance via setColorAt
    roughness: 0.82,
    metalness: 0.0,
    side: THREE.DoubleSide,
  });

  const moss = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: mossTex.map,
    alphaMap: mossTex.alphaMap,
    normalMap: mossTex.normalMap,
    transparent: true,
    alphaTest: 0.16,
    roughness: 1.0,
    metalness: 0.0,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });

  const lotusPetal = new THREE.MeshPhysicalMaterial({
    color: 0xd9adbf,
    roughness: 0.68,
    metalness: 0.0,
    sheen: 0.35,
    sheenColor: new THREE.Color(0xf2dce5),
    side: THREE.DoubleSide,
  });

  const sand = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: sandTex.map,
    normalMap: sandTex.normalMap,
    normalScale: new THREE.Vector2(0.45, 0.45),
    bumpMap: sandTex.bumpMap,
    bumpScale: 0.12,
    roughness: 0.96,
    metalness: 0.0,
  });

  // Nile River: dusty-mystical slate river surface, matte roughness >= 0.62, zero emissive, zero mirror bloom
  const nileWater = new THREE.MeshPhysicalMaterial({
    color: 0x245163,
    bumpMap: waterBump,
    bumpScale: 0.16,
    roughness: 0.64,
    metalness: 0.04,
    clearcoat: 0.0,
    transmission: 0,
    transparent: true,
    opacity: 0.94,
  });

  const papyrus = new THREE.MeshStandardMaterial({
    color: 0xffffff, // Tinted per-instance via setColorAt
    roughness: 0.78,
    metalness: 0.0,
    side: THREE.DoubleSide,
  });

  const rock = new THREE.MeshStandardMaterial({
    color: 0xffffff, // Tinted per-instance via setColorAt (grey to dark-blue/slate)
    roughness: 0.9,
    metalness: 0.02,
    normalMap: lime.normalMap,
    normalScale: new THREE.Vector2(0.75, 0.75),
  });

  const linenSail = new THREE.MeshPhysicalMaterial({
    color: 0xdfd1b8,
    roughness: 0.88,
    metalness: 0.0,
    sheen: 0.35,
    sheenColor: new THREE.Color(0xf2e7d0),
    side: THREE.DoubleSide,
  });

  // Permitted Emissive Source #2: Chapter 5 Starry Trail in Duat
  const starGold = new THREE.MeshStandardMaterial({
    color: 0xf4c96b,
    emissive: new THREE.Color(0xe5a93c),
    emissiveIntensity: 1.15,
    roughness: 0.48,
    metalness: 0.75,
  });

  // Chapter 3 Anomaly: matte tattered shadow obsidian silhouette, zero glow, zero glass
  const anomalyShadow = new THREE.MeshStandardMaterial({
    color: 0x09080c,
    roughness: 0.96,
    metalness: 0.0,
    transparent: true,
    opacity: 0.92,
  });

  materials.push(
    sycamore,
    sycamoreDark,
    bronze,
    wax,
    obsidian,
    limestone,
    limestoneDark,
    mudbrick,
    palmBark,
    palmFrond,
    moss,
    lotusPetal,
    sand,
    nileWater,
    papyrus,
    rock,
    linenSail,
    starGold,
    anomalyShadow
  );

  return {
    sycamore,
    sycamoreDark,
    bronze,
    wax,
    obsidian,
    limestone,
    limestoneDark,
    mudbrick,
    palmBark,
    palmFrond,
    moss,
    lotusPetal,
    sand,
    nileWater,
    papyrus,
    rock,
    linenSail,
    starGold,
    anomalyShadow,
    dispose: () => {
      materials.forEach((m) => m.dispose());
      textures.forEach((t) => t.dispose());
    },
  };
}
