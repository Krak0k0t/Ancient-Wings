import * as THREE from 'three';
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';

export type DrawSurface = HTMLCanvasElement | OffscreenCanvas;
export type DrawContext = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

const proceduralSurfaceCache = new Map<string, DrawSurface>();
const proceduralBitmapCache = new Map<string, ImageBitmap>();
const pendingBitmapJobs = new Map<string, Promise<ImageBitmap | null>>();

let sharedKtx2Loader: KTX2Loader | null = null;
let sharedKtx2Configured = false;

export function createDrawSurface(
  width: number,
  height = width,
  readFrequently = false
): [DrawSurface, DrawContext] {
  if (typeof OffscreenCanvas !== 'undefined') {
    const canvas = new OffscreenCanvas(width, height);
    const ctx = canvas.getContext('2d', readFrequently ? { willReadFrequently: true } : undefined);
    if (ctx) return [canvas, ctx];
  }
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', readFrequently ? { willReadFrequently: true } : undefined)!;
  return [canvas, ctx];
}

/**
 * Caches procedural OffscreenCanvas surfaces by semantic key so spawning/remounting
 * NPCs, props, or Set Colossus never recomputes Voronoi/normal-map pixel passes.
 * Also schedules background ImageBitmap conversion when supported by the runtime.
 */
export function getOrBakeProceduralSurface(
  key: string,
  width: number,
  height: number,
  painter: (ctx: DrawContext, canvas: DrawSurface) => void,
  readFrequently = false
): DrawSurface {
  const existing = proceduralSurfaceCache.get(key);
  if (existing) return existing;

  const [surface, ctx] = createDrawSurface(width, height, readFrequently);
  painter(ctx, surface);
  proceduralSurfaceCache.set(key, surface);

  // Warm ImageBitmap asynchronously if OffscreenCanvas.transferToImageBitmap isn't needed synchronously
  if (typeof createImageBitmap === 'function' && !proceduralBitmapCache.has(key) && !pendingBitmapJobs.has(key)) {
    const job = createImageBitmap(surface as ImageBitmapSource)
      .then((bmp) => {
        proceduralBitmapCache.set(key, bmp);
        pendingBitmapJobs.delete(key);
        return bmp;
      })
      .catch(() => {
        pendingBitmapJobs.delete(key);
        return null;
      });
    pendingBitmapJobs.set(key, job);
  }

  return surface;
}

/**
 * Creates a GPU THREE.CanvasTexture backed by a cached ImageBitmap (if ready) or cached
 * OffscreenCanvas/HTMLCanvasElement. Safe to dispose() per-scene without losing the CPU bake.
 */
export function createCachedCanvasTexture(
  key: string,
  width: number,
  height: number,
  painter: (ctx: DrawContext, canvas: DrawSurface) => void,
  options?: {
    colorSpace?: THREE.ColorSpace;
    wrapRepeat?: boolean;
    repeatX?: number;
    repeatY?: number;
    anisotropy?: number;
    readFrequently?: boolean;
  }
): THREE.CanvasTexture {
  const surface = getOrBakeProceduralSurface(
    key,
    width,
    height,
    painter,
    options?.readFrequently ?? false
  );
  const cachedBitmap = proceduralBitmapCache.get(key);
  const tex = new THREE.CanvasTexture(
    (cachedBitmap ?? surface) as unknown as HTMLCanvasElement
  );
  if (options?.wrapRepeat !== false) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
  }
  if (options?.repeatX !== undefined || options?.repeatY !== undefined) {
    tex.repeat.set(options?.repeatX ?? 1, options?.repeatY ?? 1);
  }
  tex.anisotropy = options?.anisotropy ?? 8;
  tex.colorSpace = options?.colorSpace ?? THREE.NoColorSpace;
  return tex;
}

/**
 * Configures and returns a singleton Basis Universal KTX2Loader for compressed GPU PBR maps.
 * Supports optional external transcoder path; seamlessly falls back to procedural maps when unused.
 */
export function getKtx2Loader(
  renderer: THREE.WebGLRenderer,
  transcoderPath = '/basis/'
): KTX2Loader {
  if (!sharedKtx2Loader) {
    sharedKtx2Loader = new KTX2Loader();
    sharedKtx2Loader.setTranscoderPath(transcoderPath);
  }
  if (!sharedKtx2Configured) {
    sharedKtx2Loader.detectSupport(renderer);
    sharedKtx2Configured = true;
  }
  return sharedKtx2Loader;
}

export async function loadKtx2TextureAsync(
  url: string,
  renderer: THREE.WebGLRenderer,
  onProgress?: (fraction: number) => void
): Promise<THREE.CompressedTexture | null> {
  try {
    const loader = getKtx2Loader(renderer);
    return await new Promise<THREE.CompressedTexture | null>((resolve) => {
      loader.load(
        url,
        (tex) => {
          onProgress?.(1);
          resolve(tex);
        },
        (evt) => {
          if (evt.lengthComputable && evt.total > 0) {
            onProgress?.(Math.min(1, evt.loaded / evt.total));
          }
        },
        () => resolve(null)
      );
    });
  } catch {
    return null;
  }
}

export function clearProceduralTextureCacheForTests(): void {
  proceduralBitmapCache.forEach((bmp) => {
    if (typeof bmp.close === 'function') bmp.close();
  });
  proceduralBitmapCache.clear();
  proceduralSurfaceCache.clear();
  pendingBitmapJobs.clear();
}

export function disposeSharedKtx2Loader(): void {
  if (sharedKtx2Loader) {
    sharedKtx2Loader.dispose();
    sharedKtx2Loader = null;
    sharedKtx2Configured = false;
  }
}
