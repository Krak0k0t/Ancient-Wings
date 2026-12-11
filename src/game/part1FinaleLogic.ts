import { dist3, Vec3 } from './flightPhysics';

export type FinaleShotId =
  | 'settle' // Shot 1 (25s): Set settles into dune, player orbits & still steers
  | 'horus_rise' // Shot 2 (15s): Low camera near sand, Horus rises backlit, wing shadow + spoken line
  | 'witness' // Shot 3 (5s): Close beside wing, silence + wind, Witness falcon + spoken line, melts
  | 'testimony' // Shot 4 (Interactive): Fly to inspect clay imprint & starry Nile trace -> warm flash
  | 'return_shelf'; // Shot 5 (32s): Twilight flight through portal to workshop shelf + chord + title -> Next CTA

export const FINALE_SHOT_DURATIONS = {
  settle: 25,
  horus_rise: 15,
  witness: 5,
  return_shelf: 32,
} as const;

export const FINALE_HOLD_SKIP_SEC = 1.1;
export const FINALE_RETURN_FLIGHT_SEC = 25; // 0..25s flight back -> 25s glider lands on shelf -> 26.2..32s title & CTA

export const FINALE_CLAY_INSPECT_POS: Vec3 = { x: 0, y: 14, z: -960 };
export const FINALE_STAR_INSPECT_POS: Vec3 = { x: 0, y: 58, z: -1080 };
export const FINALE_INSPECT_RADIUS = 44;

export interface Part1FinaleState {
  active: boolean;
  shot: FinaleShotId;
  shotElapsedSec: number;
  totalElapsedSec: number;
  holdSkipProgress: number; // 0..1 when holding skip key on skippable shots (2, 3, 5)

  // Shot 1..3 progress flags
  setSettleFraction: number; // 0..1
  horusRiseFraction: number; // 0..1
  horusSpoken: boolean;
  witnessSpoken: boolean;
  witnessDissolve: number; // 0..1

  // Shot 4: Clay testimony + Starry Nile trace inspection
  inspectedClayImprint: boolean;
  inspectedStarryNile: boolean;
  inspectTargetInRange: 'clay' | 'stars' | null;
  inspectDwellSec: number;
  memoryFlashTimer: number; // 0..1.4s warm amber memory flash
  memoryFlashKind: 'clay' | 'stars' | null;
  testimonyFinalizeDelay: number;

  // Shot 5: Return to workshop twilight -> shelf -> title card -> Next button
  returnFlightProgress: number; // 0..1 across 0..25s
  shelfLanded: boolean;
  titleVisible: boolean;
  canAdvanceVisible: boolean;
}

export interface Part1FinaleInputs {
  dt: number;
  playerPos: Vec3;
  holdSkipKey: boolean;
}

export interface Part1FinaleOutcome {
  state: Part1FinaleState;
  enteredShot: FinaleShotId | null;
  horusLineJustTriggered: boolean;
  witnessLineJustTriggered: boolean;
  memoryFlashJustTriggered: 'clay' | 'stars' | null;
  shelfLandedJustNow: boolean;
  titleBecameVisibleJustNow: boolean;
  canAdvanceJustUnlocked: boolean;
}

export function createInitialPart1FinaleState(
  initialShot: FinaleShotId = 'settle'
): Part1FinaleState {
  return {
    active: true,
    shot: initialShot,
    shotElapsedSec: 0,
    totalElapsedSec: 0,
    holdSkipProgress: 0,
    setSettleFraction: initialShot === 'settle' ? 0 : 1,
    horusRiseFraction:
      initialShot === 'witness' || initialShot === 'testimony' || initialShot === 'return_shelf'
        ? 1
        : 0,
    horusSpoken: false,
    witnessSpoken: false,
    witnessDissolve: 0,
    inspectedClayImprint: false,
    inspectedStarryNile: false,
    inspectTargetInRange: null,
    inspectDwellSec: 0,
    memoryFlashTimer: 0,
    memoryFlashKind: null,
    testimonyFinalizeDelay: 0,
    returnFlightProgress: 0,
    shelfLanded: false,
    titleVisible: false,
    canAdvanceVisible: false,
  };
}

export function isFinaleShotSkippable(state: Part1FinaleState): boolean {
  // Section 9.1 point 5 (Antijuk): all shots EXCEPT Shot 1 (settle) and Shot 4 (testimony) can be fast-forwarded
  if (state.shot === 'settle' || state.shot === 'testimony') return false;
  if (state.shot === 'return_shelf' && state.titleVisible) return false;
  return true;
}

export function stepPart1Finale(
  prev: Part1FinaleState,
  inputs: Part1FinaleInputs
): Part1FinaleOutcome {
  if (!prev.active) {
    return {
      state: prev,
      enteredShot: null,
      horusLineJustTriggered: false,
      witnessLineJustTriggered: false,
      memoryFlashJustTriggered: null,
      shelfLandedJustNow: false,
      titleBecameVisibleJustNow: false,
      canAdvanceJustUnlocked: false,
    };
  }

  const dt = Math.max(0, Math.min(inputs.dt, 0.25));
  const next: Part1FinaleState = { ...prev };
  next.totalElapsedSec += dt;
  next.shotElapsedSec += dt;

  if (next.memoryFlashTimer > 0) {
    next.memoryFlashTimer = Math.max(0, next.memoryFlashTimer - dt);
  }

  let enteredShot: FinaleShotId | null = null;
  let horusLineJustTriggered = false;
  let witnessLineJustTriggered = false;
  let memoryFlashJustTriggered: 'clay' | 'stars' | null = null;
  let shelfLandedJustNow = false;
  let titleBecameVisibleJustNow = false;
  let canAdvanceJustUnlocked = false;

  // Hold-to-skip progress for Shots 2, 3, and 5 (never Shots 1 & 4)
  if (isFinaleShotSkippable(next) && inputs.holdSkipKey) {
    next.holdSkipProgress = Math.min(1, next.holdSkipProgress + dt / FINALE_HOLD_SKIP_SEC);
  } else {
    next.holdSkipProgress = Math.max(0, next.holdSkipProgress - dt * 2.5);
  }

  const skipTriggered = isFinaleShotSkippable(next) && next.holdSkipProgress >= 1;

  // SHOT 1: Set settles into sand dune (25s), player orbits & keeps steering
  if (next.shot === 'settle') {
    next.setSettleFraction = Math.min(1, next.shotElapsedSec / FINALE_SHOT_DURATIONS.settle);
    if (next.shotElapsedSec >= FINALE_SHOT_DURATIONS.settle) {
      next.shot = 'horus_rise';
      next.shotElapsedSec = 0;
      next.holdSkipProgress = 0;
      next.setSettleFraction = 1;
      enteredShot = 'horus_rise';
    }
  }
  // SHOT 2: Low ground camera, Horus rises backlit behind Set, wing unfurls & casts dune shadows (15s)
  else if (next.shot === 'horus_rise') {
    next.horusRiseFraction = Math.min(1, next.shotElapsedSec / 6.5);
    if (!next.horusSpoken && next.shotElapsedSec >= 3.2) {
      next.horusSpoken = true;
      horusLineJustTriggered = true;
    }
    if (skipTriggered || next.shotElapsedSec >= FINALE_SHOT_DURATIONS.horus_rise) {
      next.shot = 'witness';
      next.shotElapsedSec = 0;
      next.holdSkipProgress = 0;
      next.horusRiseFraction = 1;
      enteredShot = 'witness';
    }
  }
  // SHOT 3: Close beside wing, pure silence + wind, Witness Falcon appears, speaks, melts (5s)
  else if (next.shot === 'witness') {
    if (!next.witnessSpoken && next.shotElapsedSec >= 0.45) {
      next.witnessSpoken = true;
      witnessLineJustTriggered = true;
    }
    // Melt/dissolve into sand drift over final 1.8s
    next.witnessDissolve =
      next.shotElapsedSec > 3.0 ? Math.min(1, (next.shotElapsedSec - 3.0) / 1.8) : 0;

    if (skipTriggered || next.shotElapsedSec >= FINALE_SHOT_DURATIONS.witness) {
      next.shot = 'testimony';
      next.shotElapsedSec = 0;
      next.holdSkipProgress = 0;
      next.witnessDissolve = 1;
      enteredShot = 'testimony';
    }
  }
  // SHOT 4: Interactive flight — inspect both Clay Wing Imprint & Starry Nile Trace -> warm flash -> Shot 5
  else if (next.shot === 'testimony') {
    if (next.inspectedClayImprint && next.inspectedStarryNile) {
      next.inspectTargetInRange = null;
      next.inspectDwellSec = 0;
      next.testimonyFinalizeDelay += dt;
      if (next.testimonyFinalizeDelay >= 1.65) {
        next.shot = 'return_shelf';
        next.shotElapsedSec = 0;
        next.holdSkipProgress = 0;
        enteredShot = 'return_shelf';
      }
    } else {
      const clayDist = !next.inspectedClayImprint
        ? dist3(inputs.playerPos, FINALE_CLAY_INSPECT_POS)
        : Infinity;
      const starDist = !next.inspectedStarryNile
        ? dist3(inputs.playerPos, FINALE_STAR_INSPECT_POS)
        : Infinity;

      const candidate: 'clay' | 'stars' | null =
        clayDist <= FINALE_INSPECT_RADIUS && clayDist <= starDist
          ? 'clay'
          : starDist <= FINALE_INSPECT_RADIUS
            ? 'stars'
            : null;

      if (candidate) {
        next.inspectTargetInRange = candidate;
        next.inspectDwellSec += dt;
        // Brief natural fly-in/hover (0.55s) triggers soft camera push + warm memory flash
        if (next.inspectDwellSec >= 0.55) {
          if (candidate === 'clay') {
            next.inspectedClayImprint = true;
          } else {
            next.inspectedStarryNile = true;
          }
          next.memoryFlashKind = candidate;
          next.memoryFlashTimer = 1.4;
          memoryFlashJustTriggered = candidate;
          next.inspectTargetInRange = null;
          next.inspectDwellSec = 0;
        }
      } else {
        next.inspectTargetInRange = null;
        next.inspectDwellSec = 0;
      }
    }
  }
  // SHOT 5: Twilight flight back through Nile portal -> workshop shelf landing -> title card -> Next button
  else if (next.shot === 'return_shelf') {
    if (skipTriggered && next.shotElapsedSec < FINALE_RETURN_FLIGHT_SEC) {
      // Skip directly to shelf landing moment so the chord & title still conclude cleanly
      next.shotElapsedSec = FINALE_RETURN_FLIGHT_SEC;
      next.holdSkipProgress = 0;
    }

    next.returnFlightProgress = Math.min(1, next.shotElapsedSec / FINALE_RETURN_FLIGHT_SEC);

    if (!next.shelfLanded && next.shotElapsedSec >= FINALE_RETURN_FLIGHT_SEC) {
      next.shelfLanded = true;
      shelfLandedJustNow = true;
    }

    if (!next.titleVisible && next.shotElapsedSec >= FINALE_RETURN_FLIGHT_SEC + 1.0) {
      next.titleVisible = true;
      titleBecameVisibleJustNow = true;
    }

    if (!next.canAdvanceVisible && next.shotElapsedSec >= FINALE_RETURN_FLIGHT_SEC + 2.6) {
      next.canAdvanceVisible = true;
      canAdvanceJustUnlocked = true;
    }
  }

  return {
    state: next,
    enteredShot,
    horusLineJustTriggered,
    witnessLineJustTriggered,
    memoryFlashJustTriggered,
    shelfLandedJustNow,
    titleBecameVisibleJustNow,
    canAdvanceJustUnlocked,
  };
}
