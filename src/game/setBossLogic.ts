import { DifficultyLevel } from '../types/game';
import { Vec3 } from './flightPhysics';

export type SetPhaseNumber = 1 | 2 | 3;

export type SetFaceId = 'eyes' | 'nostrils' | 'mouth';

export type SetPhase1Maneuver = 'hug_low' | 'climb_high' | 'shadow_pocket';

export type SetTelegraphDirection =
  | 'top_down'
  | 'bottom_up'
  | 'radial_ring'
  | 'corridor'
  | 'arm_left'
  | 'arm_right'
  | 'spears';

export interface SetFaceProgress {
  hits: number; // 0..3; 3 = permanently extinguished
  extinguished: boolean;
  failures: number;
}

export interface SetWeakPoint {
  id: string;
  phase: SetPhaseNumber;
  pos: Vec3;
  radius: number;
  labelRu: string;
  labelEn: string;
  broken: boolean;
}

export interface SetArmKinematics {
  side: 'left' | 'right';
  stage: 'idle' | 'telegraph' | 'sweep' | 'recover';
  timer: number;
  duration: number;
  altitudeBand: 'low' | 'high';
  shoulderPos: Vec3;
  elbowPos: Vec3;
  handPos: Vec3;
  armAngleRad: number; // sweep yaw around Y
  armRaiseRad: number; // elevation angle
  hitRadius: number;
  nearMissRegistered: boolean;
}

export interface SetSandSpear {
  id: string;
  stage: 'telegraph' | 'flying';
  timer: number;
  pos: Vec3;
  vel: Vec3;
  origin: Vec3;
  radius: number;
}

export interface SetRockRidge {
  id: string;
  pos: Vec3;
  ridgeHeight: number;
  ridgeLength: number;
  ridgeThickness: number;
  pocketLength: number;
  pocketHeight: number;
  pocketDepth: number;
  spokeDirX: number;
  spokeDirZ: number;
  length: number;
  height: number;
  depth: number;
  radius: number;
}
export type SetCalmSlit = SetRockRidge;
export type SetShadowPocket = SetRockRidge;

export const SET_ARENA_CENTER: Vec3 = { x: 0, y: 0, z: -320 };
export const SET_ARENA_RADIUS = 2800;
// Full-body colossal Set planted at z = -760 facing +Z (south), rising ~480m above the desert floor
export const SET_COLOSSUS_POS: Vec3 = { x: 0, y: 0, z: -760 };
export const SET_MOUTH_ORIGIN: Vec3 = { x: 0, y: 20, z: -760 };
export const SET_COLOSSUS_HEIGHT = 480;

export const SET_LOW_MAX_ALTITUDE = 50;
export const SET_HIGH_MIN_ALTITUDE = 150;
export const SET_UPPER_SILENCE_ALTITUDE = 250;
export const UPPER_SILENCE_ALTITUDE = SET_UPPER_SILENCE_ALTITUDE;
export const SET_SLIT_ANTI_BUG_MARGIN = 22;
export const SET_MIN_ATTACK_SPEED = 78; // Hit-and-Run minimum attack speed
export const SET_PHASE3_EARNED_CALM_SEC = 4.5; // Post-Crown-Breach earned stillness window

export const SET_PHASE2_PILLAR_POS: Vec3 = { x: 0, y: 0, z: -520 };
export const SET_PHASE2_PILLAR_RADIUS = 195;

export const SET_CATAPULT_PADS: Array<{ id: string; pos: Vec3; radius: number }> = [
  { id: 'catapult_foot_w', pos: { x: -225, y: 0, z: -510 }, radius: 165 },
  { id: 'catapult_foot_e', pos: { x: 225, y: 0, z: -510 }, radius: 165 },
  { id: 'catapult_center', pos: SET_PHASE2_PILLAR_POS, radius: SET_PHASE2_PILLAR_RADIUS },
];

function makeRockRidge(
  id: string,
  x: number,
  y: number,
  z: number,
  ridgeHeight: number,
  ridgeLength: number,
  pocketLength: number,
  pocketHeight: number
): SetRockRidge {
  const sx = x - SET_ARENA_CENTER.x;
  const sz = z - SET_ARENA_CENTER.z;
  const sLen = Math.max(1, Math.hypot(sx, sz));
  let spokeDirX = sx / sLen;
  let spokeDirZ = sz / sLen;

  const mx = x - SET_MOUTH_ORIGIN.x;
  const mz = z - SET_MOUTH_ORIGIN.z;
  const mLen = Math.max(1, Math.hypot(mx, mz));
  const fmx = mx / mLen;
  const fmz = mz / mLen;
  const perpX = -spokeDirZ;
  const perpZ = spokeDirX;
  if (Math.abs(perpX * fmx + perpZ * fmz) < 0.48) {
    const angle = Math.atan2(spokeDirZ, spokeDirX) + 0.65;
    spokeDirX = Math.cos(angle);
    spokeDirZ = Math.sin(angle);
  }

  return {
    id,
    pos: { x, y, z },
    ridgeHeight,
    ridgeLength,
    ridgeThickness: 38,
    pocketLength,
    pocketHeight,
    pocketDepth: 125,
    spokeDirX,
    spokeDirZ,
    length: pocketLength,
    height: pocketHeight,
    depth: 125,
    radius: pocketLength * 0.55,
  };
}

export function createInitialRockRidges(): SetRockRidge[] {
  // 4 sandstone mesas framing Set's outer flanks for high-speed skim-ramp wave evasion
  return [
    makeRockRidge('ridge_ne_low', 455, 40, -430, 106, 330, 275, 72),
    makeRockRidge('ridge_nw_high', -455, 110, -430, 126, 350, 285, 80),
    makeRockRidge('ridge_se_high', 430, 120, 40, 144, 360, 285, 80),
    makeRockRidge('ridge_sw_low', -430, 40, 40, 112, 330, 275, 72),
  ];
}

export const SET_ROCK_RIDGES: SetRockRidge[] = createInitialRockRidges();
export const SET_CALM_SLITS = SET_ROCK_RIDGES;
export const SET_WALL_NICHES = SET_ROCK_RIDGES;
export const SET_SHADOW_POCKETS = SET_ROCK_RIDGES;

export function createInitialWeakPoints(): SetWeakPoint[] {
  return [
    // Phase 1: Lower Body & Canyon Arch between Set's Legs
    {
      id: 'leg_arch_core',
      phase: 1,
      pos: { x: 0, y: 84, z: -740 },
      radius: 82,
      labelRu: 'Проход между ног Колосса',
      labelEn: 'Colossus Leg Arch',
      broken: false,
    },
    {
      id: 'left_knee_fissure',
      phase: 1,
      pos: { x: -125, y: 126, z: -690 },
      radius: 80,
      labelRu: 'Трещина левого колена Сета',
      labelEn: 'Left Knee Fissure',
      broken: false,
    },
    {
      id: 'torso_solar_fissure',
      phase: 1,
      pos: { x: 0, y: 218, z: -665 },
      radius: 84,
      labelRu: 'Разлом нижней груди Сета',
      labelEn: 'Lower Torso Fissure',
      broken: false,
    },
    // Phase 2: Upper Shoulders & Sternum Heart (reached via Foot Catapults)
    {
      id: 'left_shoulder_joint',
      phase: 2,
      pos: { x: -158, y: 318, z: -705 },
      radius: 84,
      labelRu: 'Левый плечевой сустав Сета',
      labelEn: 'Left Shoulder Joint',
      broken: false,
    },
    {
      id: 'right_shoulder_joint',
      phase: 2,
      pos: { x: 158, y: 318, z: -705 },
      radius: 84,
      labelRu: 'Правый плечевой сустав Сета',
      labelEn: 'Right Shoulder Joint',
      broken: false,
    },
    {
      id: 'sternum_heart',
      phase: 2,
      pos: { x: 0, y: 288, z: -660 },
      radius: 86,
      labelRu: 'Сердцевина груди Сета',
      labelEn: 'Upper Sternum Core',
      broken: false,
    },
    // Phase 3A: Crown / Third-Eye Slit (final hit-and-run strike before Horus stillness)
    {
      id: 'crown_slit',
      phase: 3,
      pos: { x: 0, y: 405, z: -675 },
      radius: 96,
      labelRu: 'Корона и око Сета',
      labelEn: 'Crown & Third Eye of Set',
      broken: false,
    },
  ];
}

function solveTwoBoneIKInto(
  shoulderX: number,
  shoulderY: number,
  shoulderZ: number,
  targetX: number,
  targetY: number,
  targetZ: number,
  upperLen: number,
  foreLen: number,
  poleX: number,
  poleY: number,
  poleZ: number,
  outElbow: Vec3,
  outHand: Vec3
): void {
  const dx = targetX - shoulderX;
  const dy = targetY - shoulderY;
  const dz = targetZ - shoulderZ;
  const rawDist = Math.max(1e-4, Math.hypot(dx, dy, dz));
  const minDist = Math.abs(upperLen - foreLen) + 14;
  // Cap reach at 94% so the colossus arm always preserves a natural, powerful elbow bend
  const maxDist = (upperLen + foreLen) * 0.94;
  const dist = Math.min(maxDist, Math.max(minDist, rawDist));

  const dirX = dx / rawDist;
  const dirY = dy / rawDist;
  const dirZ = dz / rawDist;

  outHand.x = shoulderX + dirX * dist;
  outHand.y = Math.max(28, shoulderY + dirY * dist);
  outHand.z = shoulderZ + dirZ * dist;

  const cosAlpha = Math.max(
    -0.98,
    Math.min(0.98, (upperLen * upperLen + dist * dist - foreLen * foreLen) / (2 * upperLen * dist))
  );
  const proj = upperLen * cosAlpha;
  const perp = Math.sqrt(Math.max(0, upperLen * upperLen - proj * proj));

  // Orthogonalize bend pole vector against shoulder->hand axis
  const dot = poleX * dirX + poleY * dirY + poleZ * dirZ;
  let ox = poleX - dirX * dot;
  let oy = poleY - dirY * dot;
  let oz = poleZ - dirZ * dot;
  let oLen = Math.hypot(ox, oy, oz);
  if (oLen < 1e-4) {
    ox = 0;
    oy = -1;
    oz = 0;
    oLen = 1;
  }
  ox /= oLen;
  oy /= oLen;
  oz /= oLen;

  outElbow.x = shoulderX + dirX * proj + ox * perp;
  outElbow.y = Math.max(40, shoulderY + dirY * proj + oy * perp);
  outElbow.z = shoulderZ + dirZ * proj + oz * perp;
}

function heavyAttackEase(p: number): number {
  const t = Math.max(0, Math.min(1, p));
  // Rapid stone-giant whip surge peaking mid-arc, followed by heavy decelerating brake
  if (t < 0.42) {
    return 0.48 * Math.pow(t / 0.42, 2.05);
  }
  return 1 - 0.52 * Math.pow((1 - t) / 0.58, 2.75);
}

function createInitialArm(side: 'left' | 'right'): SetArmKinematics {
  const s = side === 'left' ? -1 : 1;
  const shoulderPos: Vec3 = { x: s * 158, y: 318, z: -754 };
  const elbowPos: Vec3 = { x: 0, y: 0, z: 0 };
  const handPos: Vec3 = { x: 0, y: 0, z: 0 };
  const targetX = side === 'right' ? 268 : -236;
  const targetY = side === 'right' ? 286 : 205;
  const targetZ = side === 'right' ? -700 : -662;
  const poleX = side === 'right' ? 0.52 : -0.78;
  const poleY = side === 'right' ? -0.82 : -0.45;
  const poleZ = side === 'right' ? -0.24 : -0.44;
  solveTwoBoneIKInto(
    shoulderPos.x,
    shoulderPos.y,
    shoulderPos.z,
    targetX,
    targetY,
    targetZ,
    134,
    138,
    poleX,
    poleY,
    poleZ,
    elbowPos,
    handPos
  );
  return {
    side,
    stage: 'idle',
    timer: side === 'left' ? 1.2 : 3.4,
    duration: 2.2,
    altitudeBand: 'low',
    shoulderPos,
    elbowPos,
    handPos,
    armAngleRad: 0,
    armRaiseRad: 0,
    hitRadius: 64,
    nearMissRegistered: false,
  };
}

function updateArmTransformInPlace(
  arm: SetArmKinematics,
  time: number,
  difficulty: DifficultyLevel,
  phase: SetPhaseNumber
): void {
  const s = arm.side === 'left' ? -1 : 1;
  const isStaffArm = arm.side === 'right'; // +X anatomical left arm grips Was-staff
  const upperLen = 134;
  const foreLen = 138;
  const highBand = arm.altitudeBand === 'high';

  // Deep monumental breath cadence (slow heavy rise + pause + gradual settle)
  const breathRaw = Math.sin(time * 0.72) * 0.5 + 0.5;
  const breath = breathRaw * breathRaw * (3 - 2 * breathRaw);
  const shoulderLiftY = breath * 4.2;

  let shOffsetX = 0;
  let shOffsetZ = 0;
  let handTargetX = 0;
  let handTargetY = 0;
  let handTargetZ = 0;
  let poleX = isStaffArm ? 0.52 : -0.78;
  let poleY = isStaffArm ? -0.82 : -0.45;
  let poleZ = isStaffArm ? -0.24 : -0.44;
  let swingYaw = 0;
  let raisePitch = -0.35;

  const sweepHighY = highBand ? 248 : 152;

  if (arm.stage === 'idle') {
    if (isStaffArm) {
      // Confidently grips Was-staff at chest/shoulder height with weighty idle shift
      handTargetX = 268 + Math.sin(time * 0.58) * 3.0;
      handTargetY = 286 + shoulderLiftY * 1.15;
      handTargetZ = -700 + Math.cos(time * 0.46) * 2.5;
      poleX = 0.52 + Math.sin(time * 0.72) * 0.06;
      poleY = -0.82;
      poleZ = -0.24;
      swingYaw = Math.sin(time * 0.58) * 0.06;
      raisePitch = -0.22;
    } else {
      // Predatory crouched guard with natural ~95° elbow bend & slight forearm poise
      handTargetX = -236 - Math.sin(time * 0.62) * 8;
      handTargetY = 204 + shoulderLiftY * 1.8 + Math.cos(time * 0.85) * 5;
      handTargetZ = -662 + Math.cos(time * 0.52) * 7;
      poleX = -0.78 - Math.sin(time * 0.72) * 0.08;
      poleY = -0.42;
      poleZ = -0.46;
      swingYaw = Math.sin(time * 0.62) * 0.14;
      raisePitch = -0.48;
    }
  } else if (arm.stage === 'telegraph') {
    const p = Math.min(1, arm.timer / Math.max(0.1, arm.duration));
    const ease = p * p * (3 - 2 * p);
    // Coil shoulder backward (-Z) and draw hand out/up in a heavy parabolic windup
    shOffsetX = s * 10 * ease;
    shOffsetZ = -18 * ease;
    if (isStaffArm) {
      handTargetX = 268 + 32 * ease;
      handTargetY = 286 + (highBand ? 62 : 24) * ease;
      handTargetZ = -700 - 66 * ease;
      poleX = 0.68;
      poleY = -0.52 + 0.35 * ease;
      poleZ = -0.52;
    } else {
      handTargetX = -236 - 62 * ease;
      handTargetY = 204 + (highBand ? 86 : 38) * ease;
      handTargetZ = -662 - 106 * ease;
      poleX = -0.84;
      poleY = -0.28 + 0.42 * ease;
      poleZ = -0.54;
    }
    swingYaw = -0.62 * ease;
    raisePitch = -0.15 + 0.52 * ease;
  } else if (arm.stage === 'sweep') {
    const p = Math.min(1, arm.timer / Math.max(0.1, arm.duration));
    const u = heavyAttackEase(p);
    const arcDip = Math.sin(p * Math.PI);
    // Heavy shoulder torque forward during strike, then settle
    shOffsetX = s * (10 - 24 * u);
    shOffsetZ = -18 + 44 * arcDip;

    const startX = isStaffArm ? 300 : -298;
    const endX = isStaffArm ? -32 : 56;
    const startY = isStaffArm ? (highBand ? 348 : 310) : (highBand ? 290 : 242);
    const startZ = -766;
    const apexZ = -542;
    const endZ = -588;

    handTargetX = startX + (endX - startX) * u;
    handTargetY = startY + (sweepHighY - startY) * u - arcDip * 34;
    handTargetZ =
      (1 - u) * (1 - u) * startZ + 2 * (1 - u) * u * apexZ + u * u * endZ;

    poleX = s * (0.72 - 0.32 * u);
    poleY = -0.35 - 0.35 * arcDip;
    poleZ = -0.45;
    swingYaw = -0.62 + u * 2.08;
    raisePitch = 0.25 - arcDip * 0.42;
  } else {
    // Recover: weighted ease-out return back to staff-grip or predatory guard
    const p = Math.min(1, arm.timer / Math.max(0.1, arm.duration));
    const ease = 1 - Math.pow(1 - p, 2.6);
    const fromX = isStaffArm ? -32 : 56;
    const toX = isStaffArm ? 268 : -236;
    const fromY = sweepHighY;
    const toY = isStaffArm ? 286 : 204;
    const fromZ = -588;
    const toZ = isStaffArm ? -700 : -662;

    shOffsetX = s * -14 * (1 - ease);
    shOffsetZ = 14 * (1 - ease);
    handTargetX = fromX + (toX - fromX) * ease;
    handTargetY = fromY + (toY - fromY) * ease + Math.sin(p * Math.PI) * 18;
    handTargetZ = fromZ + (toZ - fromZ) * ease;
    poleX = isStaffArm ? 0.52 : -0.78;
    poleY = isStaffArm ? -0.82 : -0.45;
    poleZ = isStaffArm ? -0.24 : -0.44;
    swingYaw = 1.46 * (1 - ease);
    raisePitch = -0.32;
  }

  arm.shoulderPos.x = s * 158 + shOffsetX;
  arm.shoulderPos.y = 318 + shoulderLiftY;
  arm.shoulderPos.z = -754 + shOffsetZ;
  solveTwoBoneIKInto(
    arm.shoulderPos.x,
    arm.shoulderPos.y,
    arm.shoulderPos.z,
    handTargetX,
    handTargetY,
    handTargetZ,
    upperLen,
    foreLen,
    poleX,
    poleY,
    poleZ,
    arm.elbowPos,
    arm.handPos
  );

  const diffRadius = difficulty === 'pilgrim' ? 54 : difficulty === 'master' ? 72 : 64;
  arm.armAngleRad = swingYaw;
  arm.armRaiseRad = raisePitch;
  arm.hitRadius = phase === 2 ? diffRadius + 4 : diffRadius;
}

export interface SetBossState {
  phase: SetPhaseNumber;
  phaseElapsedSec: number;
  totalBattleSec: number;
  breathingRemainingSec: number;
  pendingNextPhase: SetPhaseNumber | null;

  // Hit-and-Run Weak Points & Colossus State
  weakPoints: SetWeakPoint[];
  leftArm: SetArmKinematics;
  rightArm: SetArmKinematics;
  activeArmSide: 'left' | 'right';
  sandSpears: SetSandSpear[];
  spearCooldownSec: number;

  // Stride Sand Shockwave (countered by High-Speed Mesa Skimming or high altitude)
  shockwaveStage: 'idle' | 'telegraph' | 'expanding';
  shockwaveTimer: number;
  mouthWaveRadius: number;
  shockwaveAvoidedThisCycle: boolean;

  // Anti-Stall Enforcement (circling slowly or lingering near Set triggers arm swat)
  antiStallTimer: number;
  antiStallWarning: boolean;
  nearMissCount: number;
  nearMissFlashTimer: number;

  // Phase 3 Split: Crown Breach (Stage 3A) -> Earned Horus Calm (Stage 3B)
  crownBroken: boolean;

  // Legacy-compatible state fields kept synced for smooth HUD/engine/tests integration
  activeFace: SetFaceId;
  faces: Record<SetFaceId, SetFaceProgress>;
  faceCycleStage: 'telegraph' | 'wave_sweep' | 'impact_flash' | 'between_faces';
  stageElapsedSec: number;
  telegraphDurationSec: number;
  telegraphProgress: number;
  mouthWaveClearedThisCycle: boolean;
  ridges: SetRockRidge[];
  waveAttemptInFace: number;
  showHintForCurrentFace: boolean;

  waveIndex: number;
  waveCount: number;
  phase2WaveStage: 'lull' | 'telegraph' | 'sweep';
  phase2StageTimer: number;
  pillarActive: boolean;
  pillarCheckpointReached: boolean;

  steadinessSec: number;
  steadinessWarning: boolean;
  stillnessJerkAccum: number;
  stillnessWarning: boolean;
  horusWingPromptReady: boolean;
  horusCorridorReady: boolean;

  phase1Maneuver: SetPhase1Maneuver;
  requiresUpperSilence: boolean;
  lastFailureKey:
    | 'eyes_fail'
    | 'nostrils_fail'
    | 'mouth_fail'
    | 'phase2_corridor_fail'
    | 'stillness_jerk'
    | 'arm_swipe_hit'
    | 'sand_spear_hit'
    | 'anti_stall_swat'
    | 'slow_approach'
    | null;
}

export interface SetPhaseConfig {
  durationSec: number;
  waveCount: number;
  breathingAfterSec: number;
}

export const SET_PHASE_CONFIGS: Record<SetPhaseNumber, SetPhaseConfig> = {
  1: { durationSec: 90, waveCount: 3, breathingAfterSec: 3.5 },
  2: { durationSec: 110, waveCount: 3, breathingAfterSec: 3.5 },
  3: { durationSec: 60, waveCount: 1, breathingAfterSec: 0 },
};

export const SET_TOTAL_MIN_DURATION_SEC =
  SET_PHASE_CONFIGS[1].durationSec +
  SET_PHASE_CONFIGS[1].breathingAfterSec +
  SET_PHASE_CONFIGS[2].durationSec +
  SET_PHASE_CONFIGS[2].breathingAfterSec +
  SET_PHASE_CONFIGS[3].durationSec; // >= 260s full encounter budget

export function createInitialSetBossState(): SetBossState {
  return {
    phase: 1,
    phaseElapsedSec: 0,
    totalBattleSec: 0,
    breathingRemainingSec: 0,
    pendingNextPhase: null,

    weakPoints: createInitialWeakPoints(),
    leftArm: createInitialArm('left'),
    rightArm: createInitialArm('right'),
    activeArmSide: 'left',
    sandSpears: [],
    spearCooldownSec: 5.5,

    shockwaveStage: 'idle',
    shockwaveTimer: 0,
    mouthWaveRadius: 0,
    shockwaveAvoidedThisCycle: false,

    antiStallTimer: 0,
    antiStallWarning: false,
    nearMissCount: 0,
    nearMissFlashTimer: 0,

    crownBroken: false,

    activeFace: 'eyes',
    faces: {
      eyes: { hits: 0, extinguished: false, failures: 0 },
      nostrils: { hits: 0, extinguished: false, failures: 0 },
      mouth: { hits: 0, extinguished: false, failures: 0 },
    },
    faceCycleStage: 'telegraph',
    stageElapsedSec: 0,
    telegraphDurationSec: 4.5,
    telegraphProgress: 0,
    mouthWaveClearedThisCycle: false,
    ridges: createInitialRockRidges(),
    waveAttemptInFace: 1,
    showHintForCurrentFace: true,

    waveIndex: 1,
    waveCount: 3,
    phase2WaveStage: 'lull',
    phase2StageTimer: 0,
    pillarActive: true, // Foot catapults & central catapult always exhilaratingly active!
    pillarCheckpointReached: false,

    steadinessSec: 0,
    steadinessWarning: false,
    stillnessJerkAccum: 0,
    stillnessWarning: false,
    horusWingPromptReady: false,
    horusCorridorReady: false,

    phase1Maneuver: 'hug_low',
    requiresUpperSilence: false,
    lastFailureKey: null,
  };
}

export function resetSetPhaseToCheckpoint(
  prev: SetBossState,
  phaseToReset: SetPhaseNumber = prev.phase
): SetBossState {
  const freshArms = {
    leftArm: createInitialArm('left'),
    rightArm: createInitialArm('right'),
  };
  if (phaseToReset === 1) {
    return {
      ...prev,
      ...freshArms,
      phase: 1,
      breathingRemainingSec: 0,
      pendingNextPhase: null,
      sandSpears: [],
      shockwaveStage: 'idle',
      shockwaveTimer: 0,
      mouthWaveRadius: 0,
      antiStallTimer: 0,
      antiStallWarning: false,
      telegraphProgress: 0,
      pillarActive: true,
    };
  }
  if (phaseToReset === 2) {
    return {
      ...prev,
      ...freshArms,
      phase: 2,
      breathingRemainingSec: 0,
      pendingNextPhase: null,
      sandSpears: [],
      spearCooldownSec: 4.2,
      shockwaveStage: 'idle',
      shockwaveTimer: 0,
      mouthWaveRadius: 0,
      antiStallTimer: 0,
      antiStallWarning: false,
      telegraphProgress: 0,
      pillarActive: true,
      pillarCheckpointReached: true,
    };
  }
  return {
    ...prev,
    ...freshArms,
    phase: 3,
    breathingRemainingSec: 0,
    pendingNextPhase: null,
    sandSpears: [],
    shockwaveStage: 'idle',
    shockwaveTimer: 0,
    mouthWaveRadius: 0,
    antiStallTimer: 0,
    antiStallWarning: false,
    telegraphProgress: 0,
    pillarActive: !prev.crownBroken,
    steadinessSec: 0,
    steadinessWarning: false,
    stillnessJerkAccum: 0,
    stillnessWarning: false,
    horusWingPromptReady: false,
    horusCorridorReady: false,
  };
}

export interface SetStepInputs {
  dt: number;
  altitude: number;
  posX: number;
  posZ: number;
  speed?: number;
  rudderAngle: number;
  pitch: number;
  roll: number;
  wingSurge: boolean;
  horusSignAccepted?: boolean;
  difficulty: DifficultyLevel;
}

export interface SetStepOutcome {
  state: SetBossState;
  enteredBreathingToPhase: SetPhaseNumber | null;
  startedPhase: SetPhaseNumber | null;
  weakPointStruck: SetWeakPoint | null;
  crownShatteredJustNow: boolean;
  nearMissJustTriggered: boolean;
  armSweepJustStarted: 'left' | 'right' | null;
  spearFiredJustNow: boolean;
  faceCounterSucceeded: SetFaceId | null;
  faceExtinguished: SetFaceId | null;
  pillarJustSpawned: boolean;
  horusPromptJustAppeared: boolean;
  triggeredStrikeReset: boolean;
  strikeReason:
    | 'eyes_fail'
    | 'nostrils_fail'
    | 'mouth_fail'
    | 'phase2_corridor_fail'
    | 'stillness_jerk'
    | 'arm_swipe_hit'
    | 'sand_spear_hit'
    | 'anti_stall_swat'
    | null;
  horusJustUnlocked: boolean;
}

export interface RidgeLeewardFrame {
  spokeX: number;
  spokeZ: number;
  leewardX: number;
  leewardZ: number;
  pocketCenter: Vec3;
}

const ridgeFrameCache = new WeakMap<SetRockRidge, RidgeLeewardFrame>();

export function getRidgeLeewardFrame(ridge: SetRockRidge): RidgeLeewardFrame {
  const cached = ridgeFrameCache.get(ridge);
  if (cached) return cached;

  const sx = ridge.spokeDirX;
  const sz = ridge.spokeDirZ;
  const sLen = Math.max(1e-4, Math.hypot(sx, sz));
  const spokeX = sx / sLen;
  const spokeZ = sz / sLen;

  const mx = ridge.pos.x - SET_MOUTH_ORIGIN.x;
  const mz = ridge.pos.z - SET_MOUTH_ORIGIN.z;
  const mLen = Math.max(1e-4, Math.hypot(mx, mz));
  const fmx = mx / mLen;
  const fmz = mz / mLen;

  let leewardX = -spokeZ;
  let leewardZ = spokeX;
  if (leewardX * fmx + leewardZ * fmz < 0) {
    leewardX = -leewardX;
    leewardZ = -leewardZ;
  }

  const offset = ridge.ridgeThickness * 0.5 + ridge.pocketDepth * 0.5;
  const frame: RidgeLeewardFrame = {
    spokeX,
    spokeZ,
    leewardX,
    leewardZ,
    pocketCenter: {
      x: ridge.pos.x + leewardX * offset,
      y: ridge.pos.y,
      z: ridge.pos.z + leewardZ * offset,
    },
  };
  ridgeFrameCache.set(ridge, frame);
  return frame;
}

export function findNearestRidgePocket(
  pos: Vec3,
  ridges: SetRockRidge[] = SET_ROCK_RIDGES
): { ridge: SetRockRidge; frame: RidgeLeewardFrame; dist: number; horizDist: number } {
  let best = ridges[0] ?? SET_ROCK_RIDGES[0];
  let bestFrame = getRidgeLeewardFrame(best);
  let bestWeighted = Infinity;
  let bestDist = Infinity;
  let bestHoriz = Infinity;

  for (const r of ridges) {
    const frame = getRidgeLeewardFrame(r);
    const dx = frame.pocketCenter.x - pos.x;
    const dy = frame.pocketCenter.y - pos.y;
    const dz = frame.pocketCenter.z - pos.z;
    const horiz = Math.hypot(dx, dz);
    const d3 = Math.hypot(dx, dy, dz);
    const weighted = Math.hypot(dx, dy * 0.9, dz);
    if (weighted < bestWeighted) {
      bestWeighted = weighted;
      best = r;
      bestFrame = frame;
      bestDist = d3;
      bestHoriz = horiz;
    }
  }
  return { ridge: best, frame: bestFrame, dist: bestDist, horizDist: bestHoriz };
}

export function isInsideMesaSkimZone(
  pos: Vec3,
  ridges: SetRockRidge[] = SET_ROCK_RIDGES
): boolean {
  for (let i = 0; i < ridges.length; i++) {
    const ridge = ridges[i];
    const frame = getRidgeLeewardFrame(ridge);
    const dx = pos.x - ridge.pos.x;
    const dz = pos.z - ridge.pos.z;
    const alongSpoke = Math.abs(dx * frame.spokeX + dz * frame.spokeZ);
    const alongLeeward = dx * frame.leewardX + dz * frame.leewardZ;
    const halfL = ridge.pocketLength * 0.5 + SET_SLIT_ANTI_BUG_MARGIN;
    const minLeeward = -20;
    const maxLeeward = ridge.ridgeThickness * 0.5 + ridge.pocketDepth + SET_SLIT_ANTI_BUG_MARGIN;
    // Any altitude below ridge crest + 45m while skimming along/behind the mesa counts as ramp shield!
    if (
      alongSpoke <= halfL &&
      alongLeeward >= minLeeward &&
      alongLeeward <= maxLeeward &&
      pos.y <= ridge.ridgeHeight + 45
    ) {
      return true;
    }
  }
  return false;
}
export const isInsideCalmPocket = isInsideMesaSkimZone;
export const isInsideCalmSlit = isInsideMesaSkimZone;
export const isInsideWallNiche = isInsideMesaSkimZone;
export const isInsideShadowPocket = isInsideMesaSkimZone;

export function isInsidePhase2Pillar(pos: Vec3): boolean {
  for (const pad of SET_CATAPULT_PADS) {
    const dx = pos.x - pad.pos.x;
    const dz = pos.z - pad.pos.z;
    if (dx * dx + dz * dz <= pad.radius * pad.radius) return true;
  }
  return false;
}

export function findNearestActiveWeakPoint(
  pos: Vec3,
  state: SetBossState
): { weakPoint: SetWeakPoint | null; dist: number } {
  let best: SetWeakPoint | null = null;
  let bestDist = Infinity;
  for (let i = 0; i < state.weakPoints.length; i++) {
    const w = state.weakPoints[i];
    if (w.phase !== state.phase || w.broken) continue;
    const d = Math.hypot(w.pos.x - pos.x, w.pos.y - pos.y, w.pos.z - pos.z);
    if (d < bestDist) {
      bestDist = d;
      best = w;
    }
  }
  return { weakPoint: best, dist: bestDist };
}

function pointSegmentDist3(p: Vec3, a: Vec3, b: Vec3): number {
  const abx = b.x - a.x;
  const aby = b.y - a.y;
  const abz = b.z - a.z;
  const apx = p.x - a.x;
  const apy = p.y - a.y;
  const apz = p.z - a.z;
  const abLenSq = abx * abx + aby * aby + abz * abz;
  const t = abLenSq > 1e-4 ? Math.max(0, Math.min(1, (apx * abx + apy * aby + apz * abz) / abLenSq)) : 0;
  const cx = a.x + abx * t;
  const cy = a.y + aby * t;
  const cz = a.z + abz * t;
  return Math.hypot(p.x - cx, p.y - cy, p.z - cz);
}

function makeSetOutcome(
  state: SetBossState,
  overrides?: Partial<SetStepOutcome>
): SetStepOutcome {
  return {
    state,
    enteredBreathingToPhase: null,
    startedPhase: null,
    weakPointStruck: null,
    crownShatteredJustNow: false,
    nearMissJustTriggered: false,
    armSweepJustStarted: null,
    spearFiredJustNow: false,
    faceCounterSucceeded: null,
    faceExtinguished: null,
    pillarJustSpawned: false,
    horusPromptJustAppeared: false,
    triggeredStrikeReset: false,
    strikeReason: null,
    horusJustUnlocked: false,
    ...overrides,
  };
}

function cloneArm(arm: SetArmKinematics): SetArmKinematics {
  return {
    ...arm,
    shoulderPos: { ...arm.shoulderPos },
    elbowPos: { ...arm.elbowPos },
    handPos: { ...arm.handPos },
  };
}

export function stepSetBossEncounter(
  prev: SetBossState,
  input: SetStepInputs
): SetStepOutcome {
  const safeDt = Number.isFinite(input.dt) ? input.dt : 0.016;
  const dt = Math.max(0, Math.min(safeDt, 0.25));
  const next: SetBossState = {
    ...prev,
    weakPoints: prev.weakPoints.map((w) => ({ ...w })),
    leftArm: cloneArm(prev.leftArm),
    rightArm: cloneArm(prev.rightArm),
    sandSpears:
      prev.phase >= 2 && prev.sandSpears.length > 0
        ? prev.sandSpears.map((s) => ({
            ...s,
            pos: { ...s.pos },
            vel: { ...s.vel },
            origin: { ...s.origin },
          }))
        : [],
    faces: {
      eyes: { ...prev.faces.eyes },
      nostrils: { ...prev.faces.nostrils },
      mouth: { ...prev.faces.mouth },
    },
  };
  next.totalBattleSec += dt;
  next.nearMissFlashTimer = Math.max(0, next.nearMissFlashTimer - dt);

  // 1. Breathing pause between major phases
  if (next.breathingRemainingSec > 0 && next.pendingNextPhase) {
    next.breathingRemainingSec = Math.max(0, next.breathingRemainingSec - dt);
    next.leftArm.stage = 'idle';
    next.leftArm.timer = 0;
    next.rightArm.stage = 'idle';
    next.rightArm.timer = 0;
    updateArmTransformInPlace(next.leftArm, next.totalBattleSec, input.difficulty, next.phase);
    updateArmTransformInPlace(next.rightArm, next.totalBattleSec, input.difficulty, next.phase);
    if (next.breathingRemainingSec <= 0) {
      const targetPhase = next.pendingNextPhase;
      next.phase = targetPhase;
      next.phaseElapsedSec = 0;
      next.breathingRemainingSec = 0;
      next.pendingNextPhase = null;
      next.shockwaveStage = 'idle';
      next.shockwaveTimer = 0;
      next.mouthWaveRadius = 0;
      next.sandSpears = [];
      next.antiStallTimer = 0;
      next.antiStallWarning = false;
      next.pillarActive = targetPhase !== 3 || !next.crownBroken;
      next.lastFailureKey = null;
      next.waveIndex = 1;
      next.waveCount = targetPhase === 3 ? 1 : 3;
      return makeSetOutcome(next, { startedPhase: targetPhase });
    }
    return makeSetOutcome(next);
  }

  next.phaseElapsedSec += dt;

  // ============================================================================
  // PHASE 3B: Earned Calm after Crown Breach -> 4.5s steady wing -> Horus Sign
  // ============================================================================
  if (next.phase === 3 && next.crownBroken) {
    next.leftArm.stage = 'idle';
    next.leftArm.timer = 0;
    next.rightArm.stage = 'idle';
    next.rightArm.timer = 0;
    updateArmTransformInPlace(next.leftArm, next.totalBattleSec, input.difficulty, 3);
    updateArmTransformInPlace(next.rightArm, next.totalBattleSec, input.difficulty, 3);

    const rollDeg = Math.abs((input.roll * 180) / Math.PI);
    const pitchDeg = Math.abs((input.pitch * 180) / Math.PI);
    const withinTolerance =
      rollDeg <= 12.0 &&
      pitchDeg <= 12.0 &&
      Math.abs(input.rudderAngle) <= 0.45;

    const prePromptWingJerk = !next.horusWingPromptReady && input.wingSurge;
    const isJerky = prePromptWingJerk || !withinTolerance;

    if (!next.horusWingPromptReady) {
      if (isJerky) {
        next.stillnessJerkAccum += dt;
        next.steadinessWarning = true;
        next.stillnessWarning = true;
        if (prePromptWingJerk || next.stillnessJerkAccum > 0.65) {
          const resetState = resetSetPhaseToCheckpoint(next, 3);
          resetState.lastFailureKey = 'stillness_jerk';
          return makeSetOutcome(resetState, {
            triggeredStrikeReset: true,
            strikeReason: 'stillness_jerk',
          });
        }
      } else {
        next.stillnessJerkAccum = Math.max(0, next.stillnessJerkAccum - dt * 1.5);
        next.steadinessWarning = false;
        next.stillnessWarning = false;
        next.steadinessSec = Math.min(SET_PHASE3_EARNED_CALM_SEC, next.steadinessSec + dt);
      }

      if (next.steadinessSec >= SET_PHASE3_EARNED_CALM_SEC) {
        next.horusWingPromptReady = true;
        next.steadinessWarning = false;
        next.stillnessWarning = false;
        return makeSetOutcome(next, { horusPromptJustAppeared: true });
      }
    } else if (!next.horusCorridorReady && input.horusSignAccepted) {
      next.horusCorridorReady = true;
      return makeSetOutcome(next, { horusJustUnlocked: true });
    }

    return makeSetOutcome(next);
  }

  // ============================================================================
  // ACTIVE HIT-AND-RUN PHASES (Phase 1, Phase 2, and Phase 3A Crown Breach)
  // ============================================================================
  const playerPos: Vec3 = { x: input.posX, y: input.altitude, z: input.posZ };
  const playerSpeed = input.speed ?? 155;
  const distToSetXZ = Math.hypot(input.posX - SET_COLOSSUS_POS.x, input.posZ - SET_COLOSSUS_POS.z);

  // A. Weak Point Strike Check (Must fly through fissure at attack speed >= 78 m/s)
  let weakPointStruck: SetWeakPoint | null = null;
  let crownShatteredJustNow = false;

  for (const wp of next.weakPoints) {
    if (wp.phase !== next.phase || wp.broken) continue;
    const d = Math.hypot(playerPos.x - wp.pos.x, playerPos.y - wp.pos.y, playerPos.z - wp.pos.z);
    if (d <= wp.radius) {
      if (playerSpeed >= SET_MIN_ATTACK_SPEED) {
        wp.broken = true;
        weakPointStruck = { ...wp };
        next.antiStallTimer = 0;
        next.antiStallWarning = false;
        next.lastFailureKey = null;
        break;
      } else {
        next.lastFailureKey = 'slow_approach';
      }
    }
  }

  let remainingInPhase = 0;
  let totalInPhase = 0;
  for (let i = 0; i < next.weakPoints.length; i++) {
    const w = next.weakPoints[i];
    if (w.phase !== next.phase) continue;
    totalInPhase++;
    if (!w.broken) remainingInPhase++;
  }
  const brokenInPhase = totalInPhase - remainingInPhase;

  // Keep HUD-friendly legacy counters synchronized with weak point progress
  if (next.phase === 1) {
    next.waveIndex = Math.min(3, brokenInPhase + 1);
    next.faces.eyes.hits = Math.min(3, brokenInPhase);
    next.faces.eyes.extinguished = brokenInPhase >= 1;
    next.faces.nostrils.extinguished = brokenInPhase >= 2;
    next.faces.mouth.extinguished = brokenInPhase >= 3;
  } else if (next.phase === 2) {
    next.waveIndex = Math.min(3, brokenInPhase + 1);
  }

  if (weakPointStruck && remainingInPhase === 0) {
    if (next.phase === 1) {
      next.breathingRemainingSec = SET_PHASE_CONFIGS[1].breathingAfterSec;
      next.pendingNextPhase = 2;
      return makeSetOutcome(next, {
        weakPointStruck,
        enteredBreathingToPhase: 2,
        pillarJustSpawned: true,
      });
    }
    if (next.phase === 2) {
      next.breathingRemainingSec = SET_PHASE_CONFIGS[2].breathingAfterSec;
      next.pendingNextPhase = 3;
      return makeSetOutcome(next, {
        weakPointStruck,
        enteredBreathingToPhase: 3,
      });
    }
    if (next.phase === 3) {
      next.crownBroken = true;
      next.pillarActive = false;
      next.sandSpears = [];
      next.shockwaveStage = 'idle';
      next.mouthWaveRadius = 0;
      crownShatteredJustNow = true;
      return makeSetOutcome(next, {
        weakPointStruck,
        crownShatteredJustNow: true,
      });
    }
  }

  // B. Anti-Stall Enforcement (circling slowly or parking near Set triggers rapid arm swat)
  if (distToSetXZ < 560 && playerSpeed < SET_MIN_ATTACK_SPEED) {
    next.antiStallTimer += dt;
    next.antiStallWarning = next.antiStallTimer >= 1.25;
    if (next.antiStallTimer >= 2.85 && input.difficulty !== 'pilgrim') {
      const resetState = resetSetPhaseToCheckpoint(next, next.phase);
      resetState.lastFailureKey = 'anti_stall_swat';
      return makeSetOutcome(resetState, {
        triggeredStrikeReset: true,
        strikeReason: 'anti_stall_swat',
        weakPointStruck,
      });
    }
  } else {
    next.antiStallTimer = Math.max(0, next.antiStallTimer - dt * 2.0);
    next.antiStallWarning = false;
  }

  // C. Articulated Left/Right Colossal Arm Swipes + Near-Miss Dodge Detection
  let armSweepJustStarted: 'left' | 'right' | null = null;
  let nearMissJustTriggered = false;

  const stepArmInPlace = (a: SetArmKinematics, isActiveArm: boolean): void => {
    a.timer += dt;

    if (a.stage === 'idle') {
      const triggerDist = next.phase === 1 ? 680 : 760;
      const idleWait = next.phase === 1 ? 2.6 : 2.0;
      if (isActiveArm && a.timer >= idleWait && distToSetXZ < triggerDist) {
        a.stage = 'telegraph';
        a.timer = 0;
        a.duration = next.phase === 1 ? 2.1 : 1.75;
        a.altitudeBand = input.altitude > 195 || next.phase >= 2 ? 'high' : 'low';
        a.nearMissRegistered = false;
      }
    } else if (a.stage === 'telegraph') {
      if (a.timer >= a.duration) {
        a.stage = 'sweep';
        a.timer = 0;
        a.duration = next.phase === 1 ? 1.35 : 1.15;
        a.nearMissRegistered = false;
        armSweepJustStarted = a.side;
      }
    } else if (a.stage === 'sweep') {
      if (a.timer >= a.duration) {
        a.stage = 'recover';
        a.timer = 0;
        a.duration = 1.4;
        next.activeArmSide = a.side === 'left' ? 'right' : 'left';
      }
    } else if (a.stage === 'recover') {
      if (a.timer >= a.duration) {
        a.stage = 'idle';
        a.timer = 0;
        a.duration = 2.0;
      }
    }

    updateArmTransformInPlace(a, next.totalBattleSec, input.difficulty, next.phase);
  };

  stepArmInPlace(next.leftArm, next.activeArmSide === 'left');
  stepArmInPlace(next.rightArm, next.activeArmSide === 'right');

  const checkArmCollision = (arm: SetArmKinematics): SetStepOutcome | null => {
    if (arm.stage !== 'sweep') return null;
    const armDist = pointSegmentDist3(playerPos, arm.elbowPos, arm.handPos);
    if (armDist <= arm.hitRadius) {
      if (input.difficulty !== 'pilgrim') {
        const resetState = resetSetPhaseToCheckpoint(next, next.phase);
        resetState.lastFailureKey = 'arm_swipe_hit';
        return makeSetOutcome(resetState, {
          triggeredStrikeReset: true,
          strikeReason: 'arm_swipe_hit',
          weakPointStruck,
        });
      }
    } else if (
      !arm.nearMissRegistered &&
      armDist <= arm.hitRadius + 56 &&
      playerSpeed >= 88
    ) {
      arm.nearMissRegistered = true;
      nearMissJustTriggered = true;
      next.nearMissCount += 1;
      next.nearMissFlashTimer = 1.45;
    }
    return null;
  };

  const leftArmHit = checkArmCollision(next.leftArm);
  if (leftArmHit) return leftArmHit;
  const rightArmHit = checkArmCollision(next.rightArm);
  if (rightArmHit) return rightArmHit;

  // Update overall telegraphProgress for HUD warning banner
  const activeArm = next.activeArmSide === 'left' ? next.leftArm : next.rightArm;
  if (activeArm.stage === 'telegraph') {
    next.telegraphProgress = Math.min(1, activeArm.timer / Math.max(0.1, activeArm.duration));
  } else if (activeArm.stage === 'sweep') {
    next.telegraphProgress = 1;
  } else {
    next.telegraphProgress = 0;
  }

  // D. Stride Sand Shockwave (Phase 1 & Phase 2): countered by High-Speed Mesa Skim or Climbing > 180m
  next.shockwaveTimer += dt;
  if (next.shockwaveStage === 'idle') {
    const strideInterval = next.phase === 1 ? 8.5 : 10.5;
    if (next.shockwaveTimer >= strideInterval) {
      next.shockwaveStage = 'telegraph';
      next.shockwaveTimer = 0;
      next.mouthWaveRadius = 150;
      next.shockwaveAvoidedThisCycle = false;
    }
  } else if (next.shockwaveStage === 'telegraph') {
    if (next.shockwaveTimer >= 2.6) {
      next.shockwaveStage = 'expanding';
      next.shockwaveTimer = 0;
      next.mouthWaveRadius = 175;
    }
  } else if (next.shockwaveStage === 'expanding') {
    const waveSpeed = 195; // m/s outward sand wave (easily outrun or dodged via mesas/catapults)
    next.mouthWaveRadius += waveSpeed * dt;
    const inMesaRamp = isInsideMesaSkimZone(playerPos, next.ridges) && playerSpeed >= SET_MIN_ATTACK_SPEED;
    const highEnough = input.altitude >= 175;
    if (inMesaRamp) {
      next.shockwaveAvoidedThisCycle = true;
    }
    if (
      !inMesaRamp &&
      !highEnough &&
      Math.abs(distToSetXZ - next.mouthWaveRadius) <= 58 &&
      input.difficulty !== 'pilgrim'
    ) {
      const resetState = resetSetPhaseToCheckpoint(next, next.phase);
      resetState.lastFailureKey = 'mouth_fail';
      return makeSetOutcome(resetState, {
        triggeredStrikeReset: true,
        strikeReason: 'mouth_fail',
        weakPointStruck,
      });
    }
    if (next.mouthWaveRadius >= 1520) {
      next.shockwaveStage = 'idle';
      next.shockwaveTimer = 0;
      next.mouthWaveRadius = 0;
    }
  }

  // E. Sand Spears in Phase 2 & Phase 3A
  let spearFiredJustNow = false;
  if (next.phase >= 2) {
    next.spearCooldownSec -= dt;
    if (next.spearCooldownSec <= 0 && next.sandSpears.length < 3 && distToSetXZ < 980) {
      next.spearCooldownSec = next.phase === 3 ? 2.4 : 3.2;
      const sideSign = next.sandSpears.length % 2 === 0 ? -1 : 1;
      const origin: Vec3 = { x: sideSign * 140, y: 315, z: -700 };
      const dx = playerPos.x - origin.x;
      const dy = playerPos.y - origin.y;
      const dz = playerPos.z - origin.z;
      const len = Math.max(1e-4, Math.hypot(dx, dy, dz));
      const spearSpeed = input.difficulty === 'master' ? 290 : 240;
      next.sandSpears.push({
        id: `spear_${Math.round(next.totalBattleSec * 100)}_${next.sandSpears.length}`,
        stage: 'telegraph',
        timer: 0,
        origin,
        pos: { ...origin },
        vel: { x: (dx / len) * spearSpeed, y: (dy / len) * spearSpeed, z: (dz / len) * spearSpeed },
        radius: input.difficulty === 'pilgrim' ? 24 : 30,
      });
      spearFiredJustNow = true;
    }

    const survivingSpears: SetSandSpear[] = [];
    for (let i = 0; i < next.sandSpears.length; i++) {
      const sp = next.sandSpears[i];
      sp.timer += dt;
      if (sp.stage === 'telegraph') {
        if (sp.timer >= 1.15) {
          sp.stage = 'flying';
          sp.timer = 0;
        }
        survivingSpears.push(sp);
      } else {
        sp.pos.x += sp.vel.x * dt;
        sp.pos.y += sp.vel.y * dt;
        sp.pos.z += sp.vel.z * dt;
        const d = Math.hypot(playerPos.x - sp.pos.x, playerPos.y - sp.pos.y, playerPos.z - sp.pos.z);
        if (d <= sp.radius && input.difficulty !== 'pilgrim') {
          const resetState = resetSetPhaseToCheckpoint(next, next.phase);
          resetState.lastFailureKey = 'sand_spear_hit';
          return makeSetOutcome(resetState, {
            triggeredStrikeReset: true,
            strikeReason: 'sand_spear_hit',
            weakPointStruck,
          });
        }
        if (sp.timer < 4.5 && sp.pos.y > -20) {
          survivingSpears.push(sp);
        }
      }
    }
    next.sandSpears = survivingSpears;
  }

  return makeSetOutcome(next, {
    weakPointStruck,
    crownShatteredJustNow,
    nearMissJustTriggered,
    armSweepJustStarted,
    spearFiredJustNow,
  });
}
