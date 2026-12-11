export interface VerletRibbonState {
  readonly nodeCount: number;
  readonly segmentLen: number;
  readonly pos: Float32Array;
  readonly prevPos: Float32Array;
}

export interface VerletStepOptions {
  readonly phaseOffset?: number;
  readonly gravityY?: number;
  readonly axialWindZ?: number;
  readonly damping?: number;
  readonly flutterScale?: number;
}

export function createVerletRibbon(
  nodeCount = 8,
  segmentLen = 0.16,
  anchorX = 0,
  anchorY = 0,
  anchorZ = 0,
  initialAxis: 'z' | '-y' = 'z'
): VerletRibbonState {
  const pos = new Float32Array(nodeCount * 3);
  const prevPos = new Float32Array(nodeCount * 3);
  for (let i = 0; i < nodeCount; i++) {
    const idx = i * 3;
    pos[idx] = anchorX;
    pos[idx + 1] = anchorY + (initialAxis === '-y' ? -i * segmentLen : 0);
    pos[idx + 2] = anchorZ + (initialAxis === 'z' ? i * segmentLen : 0);
    prevPos[idx] = pos[idx];
    prevPos[idx + 1] = pos[idx + 1];
    prevPos[idx + 2] = pos[idx + 2];
  }
  return { nodeCount, segmentLen, pos, prevPos };
}

export function stepVerletRibbon(
  ribbon: VerletRibbonState,
  dt: number,
  anchorX: number,
  anchorY: number,
  anchorZ: number,
  lateralForce: number,
  verticalForce: number,
  speed: number,
  time: number,
  phaseOrOptions: number | VerletStepOptions = 0
): void {
  const opts = typeof phaseOrOptions === 'number' ? undefined : phaseOrOptions;
  const phaseOffset = typeof phaseOrOptions === 'number' ? phaseOrOptions : (opts?.phaseOffset ?? 0);
  const gravityY = opts?.gravityY ?? -1.8;
  const damping = opts?.damping ?? 0.86;
  const flutterScale = opts?.flutterScale ?? 1.0;

  const safeDt = Math.max(0.001, Math.min(dt, 0.033));
  const dtSq = safeDt * safeDt;
  const { nodeCount, segmentLen, pos, prevPos } = ribbon;

  // Backward airflow along +Z (or ambient breeze override) + flutter turbulence
  const airDragZ = opts?.axialWindZ ?? (18 + Math.min(260, Math.max(0, speed)) * 0.65);
  const flutterFreq = 7.5 + Math.min(14, speed * 0.08);
  const flutterAmp = (2.4 + Math.min(6.5, speed * 0.045)) * flutterScale;

  pos[0] = anchorX;
  pos[1] = anchorY;
  pos[2] = anchorZ;
  prevPos[0] = anchorX;
  prevPos[1] = anchorY;
  prevPos[2] = anchorZ;

  for (let i = 1; i < nodeCount; i++) {
    const idx = i * 3;
    const x = pos[idx];
    const y = pos[idx + 1];
    const z = pos[idx + 2];

    const vx = (x - prevPos[idx]) * damping;
    const vy = (y - prevPos[idx + 1]) * damping;
    const vz = (z - prevPos[idx + 2]) * damping;

    prevPos[idx] = x;
    prevPos[idx + 1] = y;
    prevPos[idx + 2] = z;

    const tipGain = 0.45 + 0.55 * (i / Math.max(1, nodeCount - 1));
    const flutter = Math.sin(time * flutterFreq - i * 0.85 + phaseOffset) * flutterAmp * tipGain;
    const flutterY = Math.cos(time * (flutterFreq * 0.82) - i * 0.7 + phaseOffset) * flutterAmp * 0.55 * tipGain;

    const ax = lateralForce + flutter;
    const ay = verticalForce + gravityY + flutterY;
    const az = airDragZ;

    pos[idx] = x + vx + ax * dtSq;
    pos[idx + 1] = y + vy + ay * dtSq;
    pos[idx + 2] = z + vz + az * dtSq;
  }

  // Distance constraint relaxation (6 iterations keep linen ribbon crisp without elastic stretching)
  for (let iter = 0; iter < 6; iter++) {
    pos[0] = anchorX;
    pos[1] = anchorY;
    pos[2] = anchorZ;

    for (let i = 0; i < nodeCount - 1; i++) {
      const a = i * 3;
      const b = (i + 1) * 3;
      const dx = pos[b] - pos[a];
      const dy = pos[b + 1] - pos[a + 1];
      const dz = pos[b + 2] - pos[a + 2];
      const dist = Math.hypot(dx, dy, dz);
      if (dist < 1e-5) {
        pos[b + 2] = pos[a + 2] + segmentLen;
        continue;
      }
      const diff = (dist - segmentLen) / dist;
      if (i === 0) {
        pos[b] -= dx * diff;
        pos[b + 1] -= dy * diff;
        pos[b + 2] -= dz * diff;
      } else {
        const half = diff * 0.5;
        pos[a] += dx * half;
        pos[a + 1] += dy * half;
        pos[a + 2] += dz * half;
        pos[b] -= dx * half;
        pos[b + 1] -= dy * half;
        pos[b + 2] -= dz * half;
      }
    }
  }
}

export function writeRibbonStrip(
  ribbon: VerletRibbonState,
  outPositions: Float32Array,
  halfWidth = 0.036,
  outVertexOffset = 0,
  taperRate = 0.72
): void {
  const { nodeCount, pos } = ribbon;
  for (let i = 0; i < nodeCount; i++) {
    const src = i * 3;
    const dst = outVertexOffset + i * 6;
    const taper = 1 - (i / Math.max(1, nodeCount - 1)) * taperRate;
    const w = halfWidth * taper;
    const x = pos[src];
    const y = pos[src + 1];
    const z = pos[src + 2];
    outPositions[dst] = x - w;
    outPositions[dst + 1] = y;
    outPositions[dst + 2] = z;
    outPositions[dst + 3] = x + w;
    outPositions[dst + 4] = y;
    outPositions[dst + 5] = z;
  }
}

export function buildRibbonBatchIndices(ribbonCount: number, nodeCount: number): number[] {
  const indices: number[] = [];
  for (let r = 0; r < ribbonCount; r++) {
    const base = r * nodeCount * 2;
    for (let s = 0; s < nodeCount - 1; s++) {
      const i0 = base + s * 2;
      const i1 = i0 + 1;
      const i2 = i0 + 2;
      const i3 = i0 + 3;
      indices.push(i0, i2, i1, i1, i2, i3);
    }
  }
  return indices;
}

