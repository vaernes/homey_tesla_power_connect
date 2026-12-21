import assert from 'node:assert/strict';
import test from 'node:test';
import { TWCVitals } from '../lib/vitals';

test('reads both relay voltages from the current vitals API and keeps the legacy alias', () => {
  const vitals = new TWCVitals({ relay_k1_v: 11.8, relay_k2_v: 0 });

  assert.equal(vitals.getRelayK1V(), 11.8);
  assert.equal(vitals.getRelayK2V(), 0);
  assert.equal(vitals.getRelayCoilV(), 11.8);
});

test('falls back to the legacy relay coil field when relay K1 is unavailable', () => {
  const vitals = new TWCVitals({ relay_coil_v: 12.1 });

  assert.equal(vitals.getRelayCoilV(), 12.1);
  assert.equal(vitals.getRelayK1V(), 0);
  assert.equal(vitals.getRelayK2V(), 0);
});
