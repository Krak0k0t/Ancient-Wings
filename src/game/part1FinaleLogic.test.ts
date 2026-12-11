import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createInitialPart1FinaleState,
  FINALE_CLAY_INSPECT_POS,
  FINALE_RETURN_FLIGHT_SEC,
  FINALE_SHOT_DURATIONS,
  FINALE_STAR_INSPECT_POS,
  isFinaleShotSkippable,
  stepPart1Finale,
} from './part1FinaleLogic';

test('Part 1 Finale executes all 5 canonical shots in order with antijuk hold-skip rules', () => {
  let s = createInitialPart1FinaleState('settle');
  assert.equal(s.shot, 'settle');
  assert.equal(isFinaleShotSkippable(s), false, 'Shot 1 (settle) must not be skippable');

  // Holding skip during Shot 1 does NOT skip before 25s
  for (let i = 0; i < 20; i++) {
    const out = stepPart1Finale(s, {
      dt: 0.25,
      playerPos: { x: 0, y: 200, z: -200 },
      holdSkipKey: true,
    });
    s = out.state;
  }
  assert.equal(s.shot, 'settle');

  // Advance rest of Shot 1 (20s) -> transitions to Shot 2 (horus_rise)
  let enteredHorus = false;
  for (let i = 0; i < 90; i++) {
    const out = stepPart1Finale(s, {
      dt: 0.25,
      playerPos: { x: 0, y: 180, z: -300 },
      holdSkipKey: false,
    });
    s = out.state;
    if (out.enteredShot === 'horus_rise') {
      enteredHorus = true;
      break;
    }
  }
  assert.equal(enteredHorus, true);
  assert.equal(s.shot, 'horus_rise');
  assert.equal(s.setSettleFraction, 1);
  assert.equal(isFinaleShotSkippable(s), true, 'Shot 2 (horus_rise) must be skippable');

  // Step Shot 2 until Horus speaks (~3.2s) and then finishes (15s) -> Shot 3 (witness)
  let horusSpoke = false;
  let enteredWitness = false;
  for (let i = 0; i < 72; i++) {
    const out = stepPart1Finale(s, {
      dt: 0.25,
      playerPos: { x: 0, y: 170, z: -400 },
      holdSkipKey: false,
    });
    s = out.state;
    if (out.horusLineJustTriggered) horusSpoke = true;
    if (out.enteredShot === 'witness') {
      enteredWitness = true;
      break;
    }
  }
  assert.equal(horusSpoke, true);
  assert.equal(enteredWitness, true);
  assert.equal(s.shot, 'witness');
  assert.equal(isFinaleShotSkippable(s), true, 'Shot 3 (witness) must be skippable');

  // Step Shot 3 (5s): Witness speaks & dissolves -> Shot 4 (testimony)
  let witnessSpoke = false;
  let enteredTestimony = false;
  for (let i = 0; i < 30; i++) {
    const out = stepPart1Finale(s, {
      dt: 0.25,
      playerPos: { x: 0, y: 170, z: -400 },
      holdSkipKey: false,
    });
    s = out.state;
    if (out.witnessLineJustTriggered) witnessSpoke = true;
    if (out.enteredShot === 'testimony') {
      enteredTestimony = true;
      break;
    }
  }
  assert.equal(witnessSpoke, true);
  assert.equal(enteredTestimony, true);
  assert.equal(s.shot, 'testimony');
  assert.equal(isFinaleShotSkippable(s), false, 'Shot 4 (testimony) must not be skippable');

  // Shot 4 requires inspecting BOTH Clay wing imprint AND Starry Nile trace
  // Inspect Clay point first
  let clayFlash = false;
  for (let i = 0; i < 10; i++) {
    const out = stepPart1Finale(s, {
      dt: 0.2,
      playerPos: FINALE_CLAY_INSPECT_POS,
      holdSkipKey: true,
    });
    s = out.state;
    if (out.memoryFlashJustTriggered === 'clay') clayFlash = true;
  }
  assert.equal(clayFlash, true);
  assert.equal(s.inspectedClayImprint, true);
  assert.equal(s.inspectedStarryNile, false);
  assert.equal(s.shot, 'testimony', 'Must not advance to Shot 5 before inspecting Starry Nile trace');

  // Inspect Starry Nile trace -> warm flash -> transitions to Shot 5 (return_shelf)
  let starFlash = false;
  let enteredReturn = false;
  for (let i = 0; i < 20; i++) {
    const out = stepPart1Finale(s, {
      dt: 0.25,
      playerPos: FINALE_STAR_INSPECT_POS,
      holdSkipKey: false,
    });
    s = out.state;
    if (out.memoryFlashJustTriggered === 'stars') starFlash = true;
    if (out.enteredShot === 'return_shelf') {
      enteredReturn = true;
      break;
    }
  }
  assert.equal(starFlash, true);
  assert.equal(enteredReturn, true);
  assert.equal(s.shot, 'return_shelf');
  assert.equal(s.shelfLanded, false);
  assert.equal(s.titleVisible, false);
  assert.equal(s.canAdvanceVisible, false);

  // Shot 5: Shelf chord lands at 25s, Title card appears after landing, Next button appears ONLY AFTER Title card!
  let shelfLanded = false;
  let titleFirst = false;
  let ctaAfterTitle = false;
  for (let i = 0; i < 140; i++) {
    const out = stepPart1Finale(s, {
      dt: 0.25,
      playerPos: { x: 0, y: 30, z: 0 },
      holdSkipKey: false,
    });
    s = out.state;
    if (out.shelfLandedJustNow) {
      shelfLanded = true;
      assert.equal(s.titleVisible, false);
      assert.equal(s.canAdvanceVisible, false);
    }
    if (out.titleBecameVisibleJustNow) {
      titleFirst = true;
      assert.equal(s.shelfLanded, true);
      assert.equal(s.canAdvanceVisible, false, 'Next CTA must remain hidden until after title appears');
    }
    if (out.canAdvanceJustUnlocked) {
      ctaAfterTitle = true;
      assert.equal(s.titleVisible, true);
      break;
    }
  }
  assert.equal(shelfLanded, true);
  assert.equal(titleFirst, true);
  assert.equal(ctaAfterTitle, true);
  assert.equal(s.canAdvanceVisible, true);
});

test('Holding skip fast-forwards Shot 2 -> Shot 3 and Shot 5 return flight straight to shelf landing', () => {
  let s = createInitialPart1FinaleState('horus_rise');
  for (let i = 0; i < 10; i++) {
    const out = stepPart1Finale(s, {
      dt: 0.2,
      playerPos: { x: 0, y: 100, z: 0 },
      holdSkipKey: true,
    });
    s = out.state;
    if (out.enteredShot === 'witness') break;
  }
  assert.equal(s.shot, 'witness');

  let r = createInitialPart1FinaleState('return_shelf');
  assert.ok(FINALE_SHOT_DURATIONS.return_shelf > FINALE_RETURN_FLIGHT_SEC);
  for (let i = 0; i < 10; i++) {
    const out = stepPart1Finale(r, {
      dt: 0.2,
      playerPos: { x: 0, y: 30, z: 0 },
      holdSkipKey: true,
    });
    r = out.state;
    if (out.shelfLandedJustNow) break;
  }
  assert.equal(r.shelfLanded, true);
});
