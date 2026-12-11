import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildRibbonBatchIndices,
  createVerletRibbon,
  stepVerletRibbon,
  writeRibbonStrip,
} from './verletRibbon';

test('Verlet linen ribbon maintains finite constrained segment lengths under speed and lateral wind', () => {
  const ribbon = createVerletRibbon(8, 0.16, 0.34, 0.14, 0.12);
  const strip = new Float32Array(8 * 2 * 3);

  for (let i = 0; i < 60; i++) {
    stepVerletRibbon(ribbon, 1 / 60, 0.34, 0.14, 0.12, 8.5, 1.2, 165, i * (1 / 60), 0.7);
  }
  writeRibbonStrip(ribbon, strip, 0.032);

  // Anchor node remains pinned exactly (Float32 precision)
  assert.equal(ribbon.pos[0], Math.fround(0.34));
  assert.equal(ribbon.pos[1], Math.fround(0.14));
  assert.equal(ribbon.pos[2], Math.fround(0.12));

  // Segment lengths remain bounded near target length and free of NaNs
  for (let i = 0; i < ribbon.nodeCount - 1; i++) {
    const a = i * 3;
    const b = (i + 1) * 3;
    const dist = Math.hypot(
      ribbon.pos[b] - ribbon.pos[a],
      ribbon.pos[b + 1] - ribbon.pos[a + 1],
      ribbon.pos[b + 2] - ribbon.pos[a + 2]
    );
    assert.ok(Number.isFinite(dist), 'segment distance must be finite');
    assert.ok(Math.abs(dist - 0.16) < 0.035, `segment ${i} stretched too far: ${dist}`);
  }

  // Strip vertices trail behind anchor (+Z) and taper cleanly
  assert.ok(strip[strip.length - 1] > 0.12);
  const tipWidth = Math.abs(strip[strip.length - 3] - strip[strip.length - 6]);
  const rootWidth = Math.abs(strip[3] - strip[0]);
  assert.ok(tipWidth < rootWidth, 'ribbon must taper toward tip');
});

test('Verlet hanging courtyard banners stay bounded under dt spikes and pack cleanly into shared buffer', () => {
  const b1 = createVerletRibbon(8, 0.45, -5, 14, 3, '-y');
  const b2 = createVerletRibbon(8, 0.45, 5, 14, 3, '-y');
  const packed = new Float32Array(2 * 8 * 2 * 3);
  const stride = 8 * 2 * 3;

  for (let i = 0; i < 45; i++) {
    stepVerletRibbon(b1, 0.25, -5, 14, 3, 2.2, 0, 12, i * 0.05, {
      gravityY: -12.5,
      axialWindZ: 3.4,
      damping: 0.9,
      flutterScale: 0.75,
      phaseOffset: 0.3,
    });
    stepVerletRibbon(b2, 0.25, 5, 14, 3, 2.2, 0, 12, i * 0.05, {
      gravityY: -12.5,
      axialWindZ: 3.4,
      damping: 0.9,
      flutterScale: 0.75,
      phaseOffset: 1.9,
    });
  }

  writeRibbonStrip(b1, packed, 0.35, 0, 0.35);
  writeRibbonStrip(b2, packed, 0.35, stride, 0.35);

  const indices = buildRibbonBatchIndices(2, 8);
  assert.equal(indices.length, 2 * 7 * 6);
  // Tip hangs below anchor under gravity and billows gently forward (+Z)
  const tipY = b1.pos[(8 - 1) * 3 + 1];
  const tipZ = b1.pos[(8 - 1) * 3 + 2];
  assert.ok(tipY < 14 - 2.0 && Number.isFinite(tipY));
  assert.ok(tipZ > 3.0);
  // Second banner written into second half of packed buffer cleanly
  assert.ok(Math.abs(packed[stride] - (5 - 0.35)) < 1e-4);
});

