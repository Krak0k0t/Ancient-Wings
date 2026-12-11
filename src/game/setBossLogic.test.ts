import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createInitialSetBossState,
  getRidgeLeewardFrame,
  isInsideMesaSkimZone,
  SET_COLOSSUS_HEIGHT,
  SET_MIN_ATTACK_SPEED,
  SET_PHASE3_EARNED_CALM_SEC,
  SET_ROCK_RIDGES,
  SET_TOTAL_MIN_DURATION_SEC,
  stepSetBossEncounter,
} from './setBossLogic';
import { resolvePlaybackTrack } from '../audio/soundEngine';

test('Full-body Set encounter geometry defines 480m colossus, 7 anatomical weak points, and 4 sandstone mesas', () => {
  assert.ok(SET_TOTAL_MIN_DURATION_SEC >= 260);
  assert.ok(SET_COLOSSUS_HEIGHT >= 450);

  const state = createInitialSetBossState();
  assert.equal(state.weakPoints.length, 7);
  assert.equal(state.weakPoints.filter((w) => w.phase === 1).length, 3);
  assert.equal(state.weakPoints.filter((w) => w.phase === 2).length, 3);
  assert.equal(state.weakPoints.filter((w) => w.phase === 3).length, 1);

  assert.equal(SET_ROCK_RIDGES.length, 4);
  const f0 = getRidgeLeewardFrame(SET_ROCK_RIDGES[0]);
  assert.equal(isInsideMesaSkimZone(f0.pocketCenter, SET_ROCK_RIDGES), true);
});

test('Hit-and-Run battle progression: slow strike rejected, Phase 1->2->3A Crown Breach->3B 4.5s calm->Horus', () => {
  let state = createInitialSetBossState();
  assert.equal(state.phase, 1);

  // Flying through leg_arch_core BELOW attack speed (<78) must NOT break it
  const wp0 = state.weakPoints[0];
  const slowOut = stepSetBossEncounter(state, {
    dt: 0.05,
    altitude: wp0.pos.y,
    posX: wp0.pos.x,
    posZ: wp0.pos.z,
    speed: SET_MIN_ATTACK_SPEED - 15,
    rudderAngle: 0,
    pitch: 0,
    roll: 0,
    wingSurge: false,
    difficulty: 'adept',
  });
  state = slowOut.state;
  assert.equal(slowOut.weakPointStruck, null);
  assert.equal(state.lastFailureKey, 'slow_approach');
  assert.equal(state.weakPoints[0].broken, false);

  // Break all 3 Phase 1 weak points at attack speed (>=78) -> enters breathing beat to Phase 2
  let enteredPhase2Beat = false;
  for (let i = 0; i < 3; i++) {
    const target = state.weakPoints.find((w) => w.phase === 1 && !w.broken)!;
    const hit = stepSetBossEncounter(state, {
      dt: 0.05,
      altitude: target.pos.y,
      posX: target.pos.x,
      posZ: target.pos.z,
      speed: 160,
      rudderAngle: 0,
      pitch: 0,
      roll: 0,
      wingSurge: false,
      difficulty: 'adept',
    });
    state = hit.state;
    assert.equal(hit.weakPointStruck?.id, target.id);
    if (hit.enteredBreathingToPhase === 2) enteredPhase2Beat = true;
  }
  assert.equal(enteredPhase2Beat, true);

  // Advance breathing beat until Phase 2 begins
  for (let i = 0; i < 30; i++) {
    const out = stepSetBossEncounter(state, {
      dt: 0.2,
      altitude: 110,
      posX: 0,
      posZ: 200,
      speed: 155,
      rudderAngle: 0,
      pitch: 0,
      roll: 0,
      wingSurge: false,
      difficulty: 'adept',
    });
    state = out.state;
    if (state.phase === 2) break;
  }
  assert.equal(state.phase, 2);

  // Break all 3 Phase 2 shoulder/sternum weak points -> enters breathing beat to Phase 3A
  let enteredPhase3Beat = false;
  for (let i = 0; i < 3; i++) {
    const target = state.weakPoints.find((w) => w.phase === 2 && !w.broken)!;
    const hit = stepSetBossEncounter(state, {
      dt: 0.05,
      altitude: target.pos.y,
      posX: target.pos.x,
      posZ: target.pos.z,
      speed: 170,
      rudderAngle: 0,
      pitch: 0,
      roll: 0,
      wingSurge: false,
      difficulty: 'adept',
    });
    state = hit.state;
    assert.equal(hit.weakPointStruck?.id, target.id);
    if (hit.enteredBreathingToPhase === 3) enteredPhase3Beat = true;
  }
  assert.equal(enteredPhase3Beat, true);

  // Advance breathing beat into Phase 3A (Crown Breach still active, crownBroken = false)
  for (let i = 0; i < 30; i++) {
    const out = stepSetBossEncounter(state, {
      dt: 0.2,
      altitude: 160,
      posX: 0,
      posZ: 120,
      speed: 160,
      rudderAngle: 0,
      pitch: 0,
      roll: 0,
      wingSurge: false,
      difficulty: 'adept',
    });
    state = out.state;
    if (state.phase === 3) break;
  }
  assert.equal(state.phase, 3);
  assert.equal(state.crownBroken, false);

  // Pierce Crown Slit -> shatters Crown & enters Phase 3B earned Horus calm
  const crown = state.weakPoints.find((w) => w.id === 'crown_slit')!;
  const crownHit = stepSetBossEncounter(state, {
    dt: 0.05,
    altitude: crown.pos.y,
    posX: crown.pos.x,
    posZ: crown.pos.z,
    speed: 185,
    rudderAngle: 0,
    pitch: 0,
    roll: 0,
    wingSurge: false,
    difficulty: 'adept',
  });
  state = crownHit.state;
  assert.equal(crownHit.crownShatteredJustNow, true);
  assert.equal(state.crownBroken, true);

  // Pressing Surge during Phase 3B resets stillness counter (keeping crownBroken = true)
  const jerkOut = stepSetBossEncounter(state, {
    dt: 0.2,
    altitude: 315,
    posX: 0,
    posZ: -260,
    speed: 2.2,
    rudderAngle: 0,
    pitch: 0,
    roll: 0,
    wingSurge: true,
    difficulty: 'adept',
  });
  assert.equal(jerkOut.triggeredStrikeReset, true);
  assert.equal(jerkOut.strikeReason, 'stillness_jerk');
  state = jerkOut.state;
  assert.equal(state.crownBroken, true);

  // Exceeding +-12 deg roll also breaks Phase 3B stillness
  let tiltBroke = false;
  let tiltState = { ...state };
  for (let i = 0; i < 6; i++) {
    const out = stepSetBossEncounter(tiltState, {
      dt: 0.2,
      altitude: 315,
      posX: 0,
      posZ: -260,
      speed: 2.2,
      rudderAngle: 0,
      pitch: 0,
      roll: (14 * Math.PI) / 180,
      wingSurge: false,
      difficulty: 'adept',
    });
    tiltState = out.state;
    if (out.strikeReason === 'stillness_jerk') {
      tiltBroke = true;
      break;
    }
  }
  assert.equal(tiltBroke, true);

  // Hold +-10 deg steady controls for 4.5s -> Horus raises wing prompt
  let promptAppeared = false;
  const maxSteps = Math.ceil((SET_PHASE3_EARNED_CALM_SEC + 1.0) / 0.25);
  for (let i = 0; i < maxSteps; i++) {
    const out = stepSetBossEncounter(state, {
      dt: 0.25,
      altitude: 315,
      posX: 0,
      posZ: -260,
      speed: 2.2,
      rudderAngle: 0.06,
      pitch: (8 * Math.PI) / 180,
      roll: (10 * Math.PI) / 180,
      wingSurge: false,
      difficulty: 'adept',
    });
    state = out.state;
    if (out.horusPromptJustAppeared) {
      promptAppeared = true;
      break;
    }
  }
  assert.equal(promptAppeared, true);
  assert.equal(state.horusWingPromptReady, true);

  // Accepting Horus wing sign unlocks the 5-shot Part I Finale
  const acceptOut = stepSetBossEncounter(state, {
    dt: 0.1,
    altitude: 315,
    posX: 0,
    posZ: -260,
    speed: 2.2,
    rudderAngle: 0,
    pitch: 0,
    roll: 0,
    wingSurge: false,
    horusSignAccepted: true,
    difficulty: 'adept',
  });
  assert.equal(acceptOut.horusJustUnlocked, true);
});

test('Arm sweep near-miss rewards player while direct arm impact, anti-stall, and low shockwave punish stalling', () => {
  // 1. Near-miss dodge vs direct hit on sweeping arm
  let sweepState = createInitialSetBossState();
  sweepState.leftArm.stage = 'sweep';
  sweepState.leftArm.timer = 0.3;
  sweepState.leftArm.duration = 1.35;

  // Step once far away to sync world handPos/elbowPos
  sweepState = stepSetBossEncounter(sweepState, {
    dt: 0.05,
    altitude: 120,
    posX: 500,
    posZ: 200,
    speed: 155,
    rudderAngle: 0,
    pitch: 0,
    roll: 0,
    wingSurge: false,
    difficulty: 'adept',
  }).state;

  const hand = sweepState.leftArm.handPos;
  const nearMissOut = stepSetBossEncounter(sweepState, {
    dt: 0.02,
    altitude: hand.y,
    posX: hand.x + sweepState.leftArm.hitRadius + 24,
    posZ: hand.z,
    speed: 165,
    rudderAngle: 0,
    pitch: 0,
    roll: 0,
    wingSurge: false,
    difficulty: 'adept',
  });
  assert.equal(nearMissOut.nearMissJustTriggered, true);
  assert.equal(nearMissOut.triggeredStrikeReset, false);

  const directHitOut = stepSetBossEncounter(sweepState, {
    dt: 0.02,
    altitude: hand.y,
    posX: hand.x,
    posZ: hand.z,
    speed: 155,
    rudderAngle: 0,
    pitch: 0,
    roll: 0,
    wingSurge: false,
    difficulty: 'adept',
  });
  assert.equal(directHitOut.triggeredStrikeReset, true);
  assert.equal(directHitOut.strikeReason, 'arm_swipe_hit');

  // 2. Anti-stall swat if circling slowly (< 78 m/s) near Set
  let stallState = createInitialSetBossState();
  let swatted = false;
  for (let i = 0; i < 20; i++) {
    const out = stepSetBossEncounter(stallState, {
      dt: 0.2,
      altitude: 95,
      posX: 0,
      posZ: -450,
      speed: 52,
      rudderAngle: 0,
      pitch: 0,
      roll: 0,
      wingSurge: false,
      difficulty: 'adept',
    });
    stallState = out.state;
    if (out.triggeredStrikeReset && out.strikeReason === 'anti_stall_swat') {
      swatted = true;
      break;
    }
  }
  assert.equal(swatted, true);

  // 3. Stride shockwave hits open low flight, misses high-speed Mesa Skim
  let waveState = createInitialSetBossState();
  waveState.shockwaveStage = 'expanding';
  waveState.mouthWaveRadius = 600;
  const openHit = stepSetBossEncounter(waveState, {
    dt: 0.05,
    altitude: 75,
    posX: 0,
    posZ: -760 + 610,
    speed: 155,
    rudderAngle: 0,
    pitch: 0,
    roll: 0,
    wingSurge: false,
    difficulty: 'adept',
  });
  assert.equal(openHit.strikeReason, 'mouth_fail');

  const mesaPocket = getRidgeLeewardFrame(SET_ROCK_RIDGES[0]).pocketCenter;
  const mesaDist = Math.hypot(mesaPocket.x, mesaPocket.z + 760);
  waveState.mouthWaveRadius = mesaDist;
  const mesaSafe = stepSetBossEncounter(waveState, {
    dt: 0.05,
    altitude: mesaPocket.y,
    posX: mesaPocket.x,
    posZ: mesaPocket.z,
    speed: 165,
    rudderAngle: 0,
    pitch: 0,
    roll: 0,
    wingSurge: false,
    difficulty: 'adept',
  });
  assert.equal(mesaSafe.triggeredStrikeReset, false);
  assert.equal(mesaSafe.state.shockwaveAvoidedThisCycle, true);
});

test('Music mini-player track resolver preserves auto/silence rules and manual overrides', () => {
  assert.equal(resolvePlaybackTrack('flight_dawn', 'auto'), 'necropolis');
  assert.equal(resolvePlaybackTrack('boss_set', 'auto'), 'seth');
  assert.equal(resolvePlaybackTrack('silence_horus', 'auto'), null);
  assert.equal(resolvePlaybackTrack('flight_dawn', 'seth'), 'seth');
  assert.equal(resolvePlaybackTrack('boss_set', 'necropolis'), 'necropolis');
});

test('Phase 2 Sand Spears launch toward player, strike on adept direct impact, and spare pilgrim mode', () => {
  const base = createInitialSetBossState();
  base.phase = 2;
  base.spearCooldownSec = 0.01;

  // Step to spawn a telegraphed spear while preserving prior state immutability
  const prevArmX = base.leftArm.handPos.x;
  const fired = stepSetBossEncounter(base, {
    dt: 0.05,
    altitude: 220,
    posX: 40,
    posZ: -450,
    speed: 155,
    rudderAngle: 0,
    pitch: 0,
    roll: 0,
    wingSurge: false,
    difficulty: 'adept',
  });
  assert.equal(fired.spearFiredJustNow, true);
  assert.equal(fired.state.sandSpears.length, 1);
  assert.equal(base.sandSpears.length, 0, 'Previous state sandSpears array must remain unmutated');
  assert.equal(base.leftArm.handPos.x, prevArmX, 'Previous state arm handPos must remain unmutated');

  // Advance spear past telegraph into flying, then place glider directly on spear position
  let spState = fired.state;
  for (let i = 0; i < 8; i++) {
    spState = stepSetBossEncounter(spState, {
      dt: 0.2,
      altitude: 220,
      posX: 40,
      posZ: -120,
      speed: 155,
      rudderAngle: 0,
      pitch: 0,
      roll: 0,
      wingSurge: false,
      difficulty: 'adept',
    }).state;
  }
  assert.equal(spState.sandSpears[0]?.stage, 'flying');
  const spPos = spState.sandSpears[0].pos;

  const pilgrimHit = stepSetBossEncounter(spState, {
    dt: 0.01,
    altitude: spPos.y,
    posX: spPos.x,
    posZ: spPos.z,
    speed: 155,
    rudderAngle: 0,
    pitch: 0,
    roll: 0,
    wingSurge: false,
    difficulty: 'pilgrim',
  });
  assert.equal(pilgrimHit.triggeredStrikeReset, false);

  const adeptHit = stepSetBossEncounter(spState, {
    dt: 0.01,
    altitude: spPos.y,
    posX: spPos.x,
    posZ: spPos.z,
    speed: 155,
    rudderAngle: 0,
    pitch: 0,
    roll: 0,
    wingSurge: false,
    difficulty: 'adept',
  });
  assert.equal(adeptHit.triggeredStrikeReset, true);
  assert.equal(adeptHit.strikeReason, 'sand_spear_hit');
});


