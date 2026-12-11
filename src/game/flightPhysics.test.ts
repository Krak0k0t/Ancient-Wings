import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createChapterLayout,
  createInitialKinematics,
  FlightInput,
  stepFlightPhysics,
} from './flightPhysics';

const NEUTRAL_INPUT: FlightInput = {
  pitchUp: false,
  pitchDown: false,
  turnLeft: false,
  turnRight: false,
  wingSurge: false,
  brakeHold: false,
};

test('Glider survives first 3 seconds without input (stable glide)', () => {
  const layout = createChapterLayout('1_3');
  let k = createInitialKinematics('1_3');
  let crashed = false;

  for (let i = 0; i < 90; i++) {
    const res = stepFlightPhysics(k, NEUTRAL_INPUT, layout, 'adept', 1 / 30);
    k = res.kinematics;
    if (res.crashedToCheckpoint) crashed = true;
  }

  assert.equal(crashed, false);
  assert.ok(k.pos.z < layout.spawnPos.z, 'Glider should move forward toward North (-Z)');
  assert.ok(k.pos.y > layout.minAltitude + 4, 'Glider should remain safely airborne');
});

test('Rudder left/right deflects vertical fin and changes yaw', () => {
  const layout = createChapterLayout('1_4');
  let k = createInitialKinematics('1_4');
  const startYaw = k.yaw;

  for (let i = 0; i < 30; i++) {
    k = stepFlightPhysics(k, { ...NEUTRAL_INPUT, turnLeft: true }, layout, 'adept', 1 / 30).kinematics;
  }
  assert.ok(k.rudderAngle > 0.1, 'Vertical tail fin should deflect');
  assert.ok(k.yaw > startYaw + 0.2, 'Glider yaw should turn left');
});

test('Hitting ground returns glider to last checkpoint without permadeath', () => {
  const layout = createChapterLayout('1_3');
  let k = createInitialKinematics('1_3');
  k.checkpointPos = { x: -18, y: 30, z: 0 };
  k.pos = { x: -10, y: 2.4, z: -20 };

  const res = stepFlightPhysics(k, { ...NEUTRAL_INPUT, pitchDown: true }, layout, 'adept', 1 / 30);
  assert.equal(res.crashedToCheckpoint, true);
  assert.deepEqual(res.kinematics.pos, { x: -18, y: 30, z: 0 });
});

test('Wing Surge (Right-Click / Space) provides lift and speed burst', () => {
  const layout = createChapterLayout('1_7');
  let k = createInitialKinematics('1_7');
  const startY = k.pos.y;

  const res = stepFlightPhysics(k, { ...NEUTRAL_INPUT, wingSurge: true }, layout, 'adept', 1 / 30);
  assert.ok(res.kinematics.surgeTimer > 0);
  assert.ok(res.kinematics.pos.y > startY);
});

test('Cursor Aim mode steers glider pitch and yaw smoothly toward raycast target direction', () => {
  const layout = createChapterLayout('1_4');
  let k = createInitialKinematics('1_4');
  // Aim toward upper-left (-X, +Y, -Z normalized)
  const len = Math.hypot(-0.55, 0.35, -0.76);
  const aimDir = { x: -0.55 / len, y: 0.35 / len, z: -0.76 / len };

  for (let i = 0; i < 30; i++) {
    k = stepFlightPhysics(
      k,
      { ...NEUTRAL_INPUT, cursorAimActive: true, aimTargetDir: aimDir },
      layout,
      'adept',
      1 / 30
    ).kinematics;
  }

  assert.ok(k.yaw > 0.2, 'Glider should yaw left toward cursor aim direction');
  assert.ok(k.pitch > 0.15, 'Glider should pitch up toward cursor aim direction');
  assert.ok(k.roll > 0.1, 'Glider should bank smoothly into the cursor turn');
});

test('Disabling Cursor Aim preserves velocity and levels roll smoothly without abrupt jumps', () => {
  const layout = createChapterLayout('1_4');
  let k = createInitialKinematics('1_4');
  k.roll = 0.42;
  k.pitch = 0.18;
  k.speed = 31;

  const step1 = stepFlightPhysics(k, { ...NEUTRAL_INPUT, cursorAimActive: false }, layout, 'adept', 1 / 30).kinematics;
  assert.ok(Math.abs(step1.roll - 0.42) < 0.08, 'Roll should level gradually without snapping');
  assert.ok(step1.roll < 0.42 && step1.roll > 0.3, 'Roll should decrease smoothly over one frame');
  assert.ok(Math.abs(step1.speed - 31) < 1.0, 'Speed should preserve momentum smoothly');
  assert.ok(Math.abs(step1.pitch - 0.18) < 0.03, 'Pitch should not snap abruptly on F release');
});

test('Chapter 1_7 storm arena wind turns glider smoothly within R=2800m cylinder over 60 seconds', () => {
  const layout = createChapterLayout('1_7');
  let k = createInitialKinematics('1_7');
  let crashed = false;

  for (let i = 0; i < 60 * 30; i++) {
    const res = stepFlightPhysics(k, NEUTRAL_INPUT, layout, 'adept', 1 / 30, { bossPhase: 1 });
    k = res.kinematics;
    if (res.crashedToCheckpoint) crashed = true;
  }

  assert.equal(crashed, false, 'Storm arena containment should never trigger out-of-bounds checkpoint reset');
  const distFromCenter = Math.hypot(k.pos.x, k.pos.z + 320);
  assert.ok(distFromCenter <= 2810, `Glider should remain bounded in R=2800m storm arena (got ${distFromCenter})`);
});

test('Chapter 1_7 Foot Catapults and central updraft launch glider steeply toward 260m+ shoulders & crown', () => {
  const layout = createChapterLayout('1_7');
  let k = createInitialKinematics('1_7');
  k.pos = { x: -225, y: 45, z: -510 };
  k.pitch = 0.08;
  let launchedInCatapult = false;
  let peakSpeed = 0;

  for (let i = 0; i < 3 * 30; i++) {
    const res = stepFlightPhysics(k, NEUTRAL_INPUT, layout, 'adept', 1 / 30, {
      bossPhase: 2,
      bossPillarActive: true,
    });
    k = res.kinematics;
    if (res.inCatapult) {
      launchedInCatapult = true;
      peakSpeed = Math.max(peakSpeed, k.speed);
    }
  }

  assert.equal(launchedInCatapult, true, 'Foot catapult pad should engage catapult mode');
  assert.ok(k.pos.y >= 240, `Foot catapult should launch glider steeply upward (got ${k.pos.y})`);
  assert.ok(peakSpeed >= 175, `Catapult burst should accelerate climb airspeed (got ${peakSpeed})`);
});

test('Chapter 1_7 Phase 3A Crown Breach preserves high speed while Phase 3B stillness locks at ~2.2 m/s near 320m', () => {
  const layout = createChapterLayout('1_7');
  // Phase 3A: Crown still active -> full high-speed flight
  let k3a = createInitialKinematics('1_7');
  k3a.pos = { x: 0, y: 340, z: -400 };
  for (let i = 0; i < 45; i++) {
    k3a = stepFlightPhysics(k3a, NEUTRAL_INPUT, layout, 'adept', 1 / 30, {
      bossPhase: 3,
      setCrownActive: true,
    }).kinematics;
  }
  assert.ok(k3a.speed >= 130, `Phase 3A Crown Breach must keep high-speed combat flight (got ${k3a.speed})`);

  // Phase 3B: Crown broken -> Horus stillness suspension at ~320m
  let k3b = createInitialKinematics('1_7');
  k3b.pos = { x: 0, y: 315, z: -260 };
  k3b.pitch = 0.01;
  k3b.speed = 2.2;
  let crashed = false;

  for (let i = 0; i < 6 * 30; i++) {
    const res = stepFlightPhysics(k3b, NEUTRAL_INPUT, layout, 'adept', 1 / 30, {
      bossPhase: 3,
      setCrownActive: false,
    });
    k3b = res.kinematics;
    if (res.crashedToCheckpoint) crashed = true;
  }

  assert.equal(crashed, false);
  assert.ok(k3b.speed < 5, `Phase 3B stillness should slow glider near zero (got ${k3b.speed})`);
  assert.ok(k3b.pos.y >= 305 && k3b.pos.y <= 335, `Phase 3B suspension should hold ~320m altitude (got ${k3b.pos.y})`);
});

test('Chapter 1_7 High-Speed Mesa Skim boosts speed/lift without stalling and near-miss refreshes Surge cooldown', () => {
  const layout = createChapterLayout('1_7');
  let k = createInitialKinematics('1_7');
  k.pos = { x: 360, y: 48, z: -480 };
  k.speed = 152;
  k.surgeCooldown = 1.2;

  const startY = k.pos.y;
  for (let i = 0; i < 30; i++) {
    k = stepFlightPhysics(k, NEUTRAL_INPUT, layout, 'adept', 1 / 30, {
      bossPhase: 1,
      inMesaSkim: true,
      refreshSurgeCooldown: i === 0,
    }).kinematics;
  }
  assert.equal(k.surgeCooldown, 0, 'Near-miss should refresh Wing Surge cooldown immediately');
  assert.ok(k.speed >= 165, `High-speed mesa skim must accelerate rather than stall (got ${k.speed})`);
  assert.ok(k.pos.y > startY + 8, `Mesa ramp slipstream must lift glider above crest (got ${k.pos.y})`);
});

test('Non-finite or spiked dt stays finite and 1_7 storm boundary clamps beyond R=2800m', () => {
  const layout14 = createChapterLayout('1_4');
  const k0 = createInitialKinematics('1_4');

  const nanStep = stepFlightPhysics(k0, NEUTRAL_INPUT, layout14, 'adept', Number.NaN);
  assert.equal(Number.isFinite(nanStep.kinematics.pos.x), true);
  assert.equal(Number.isFinite(nanStep.kinematics.pos.y), true);
  assert.equal(Number.isFinite(nanStep.kinematics.speed), true);

  const spikeStep = stepFlightPhysics(k0, NEUTRAL_INPUT, layout14, 'adept', 12.0);
  const normalMaxStep = stepFlightPhysics(k0, NEUTRAL_INPUT, layout14, 'adept', 0.05);
  assert.deepEqual(spikeStep.kinematics.pos, normalMaxStep.kinematics.pos);

  const layout17 = createChapterLayout('1_7');
  const kEdge = createInitialKinematics('1_7');
  kEdge.pos = { x: 2880, y: 120, z: -320 };
  kEdge.yaw = -Math.PI * 0.5;
  const edgeRes = stepFlightPhysics(kEdge, NEUTRAL_INPUT, layout17, 'adept', 0.05, { bossPhase: 1 });
  const edgeRad = Math.hypot(edgeRes.kinematics.pos.x, edgeRes.kinematics.pos.z + 320);
  assert.ok(edgeRad <= 2810.001, `Storm perimeter should clamp position inside arena (got ${edgeRad})`);
});

