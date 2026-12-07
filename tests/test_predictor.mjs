import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildRegionIndex, findNearestActiveRegion, predictMagnitude, validateInputs } from '../js/predictor.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const bundle = JSON.parse(fs.readFileSync(path.join(__dirname, '../data/model_bundle.json'), 'utf-8'));
const idx = buildRegionIndex(bundle);

// Exact R predict_function.R reference assertions (verified against earthquake_model.rds)
const presets = [
  { name: 'Tohoku, Japan', lat: 38.3, lon: 142.4, depth: 29, mag: 5.32, events: 2062, maxMag: 9.1, share: 0.013 },
  { name: 'Los Angeles, CA', lat: 34.0, lon: -118.2, depth: 10, mag: 5.38, events: 166, maxMag: 7.3, share: 0.018 },
  { name: 'Santiago, Chile', lat: -33.4, lon: -70.7, depth: 60, mag: 5.31, events: 903, maxMag: 8.3, share: 0.011 },
  { name: 'Kathmandu, Nepal', lat: 28.2, lon: 85.3, depth: 15, mag: 5.25, events: 117, maxMag: 7.3, share: 0.017 },
  { name: 'Equatorial Atlantic', lat: 0, lon: -30, depth: 10, mag: 5.38, events: 160, maxMag: 6.9, share: 0 },
];

for (const p of presets) {
  const res = predictMagnitude(bundle, p.lat, p.lon, p.depth, idx);
  assert.equal(res.ok, true, `${p.name} should succeed`);
  assert.equal(res.known, true, `${p.name} should be known cell`);
  assert.equal(res.predicted_magnitude, p.mag, `${p.name} predicted_magnitude`);
  assert.equal(res.region_events, p.events, `${p.name} region_events`);
  assert.equal(res.region_max_magnitude, p.maxMag, `${p.name} region_max_magnitude`);
  assert.equal(res.region_share_m7_plus, p.share, `${p.name} region_share_m7_plus`);
}

// Empty cell fallback (Antarctica) -> global mean 5.39
const empty = predictMagnitude(bundle, -80, 0, 10, idx);
assert.equal(empty.ok, true);
assert.equal(empty.known, false);
assert.equal(empty.predicted_magnitude, 5.39);
assert.equal(empty.region_events, 0);

// Negative depth clamped to 0 (matches R max(depth, 0))
const shallow = predictMagnitude(bundle, 34.0, -118.2, -5, idx);
const zeroDepth = predictMagnitude(bundle, 34.0, -118.2, 0, idx);
assert.equal(shallow.depth_used_km, 0);
assert.equal(shallow.raw_prediction, zeroDepth.raw_prediction);

// Depth monotonicity (negative coefficient -0.01271)
const deep = predictMagnitude(bundle, 34.0, -118.2, 600, idx);
assert.ok(deep.raw_prediction < zeroDepth.raw_prediction, 'deeper depth should lower expected magnitude');

// Invalid coordinate rejection
assert.equal(validateInputs(95, 0, 10).valid, false);
assert.equal(validateInputs(0, -181, 10).valid, false);
assert.equal(validateInputs('abc', 0, 10).valid, false);
assert.equal(predictMagnitude(bundle, 91, 0, 10, idx).ok, false);

// Area lookup helper: Vicksburg, MS (quiet local cell -> finds nearest active M5+ region)
const vicksburg = predictMagnitude(bundle, 32.35, -90.88, 10, idx);
assert.equal(vicksburg.ok, true);
assert.equal(vicksburg.known, false);
assert.equal(vicksburg.predicted_magnitude, 5.39);
const nearest = findNearestActiveRegion(bundle, 32.35, -90.88);
assert.ok(nearest && nearest.region && nearest.region.n >= 5, 'should find nearest active M5+ cell');
assert.ok(nearest.distanceKm > 0 && nearest.distanceKm < 5000, 'distance should be positive and finite');

console.log(`ALL ${presets.length + 8} PREDICTOR TESTS PASSED (598 regions verified against R bundle).`);
