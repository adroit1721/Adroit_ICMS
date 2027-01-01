import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calcConvertedMark,
  formatCleanMark,
  isConversionActivePercent,
  roundTo2Decimals,
} from '../lib/academic-helpers.ts';

test('roundTo2Decimals removes IEEE-754 floating-point noise and normalizes -0', () => {
  assert.equal(roundTo2Decimals(56.00000000000001), 56);
  assert.equal(roundTo2Decimals(42.345), 42.35);
  assert.equal(roundTo2Decimals(0.1 + 0.2), 0.3);
  assert.equal(Object.is(roundTo2Decimals(-0), 0), true);
  assert.equal(roundTo2Decimals(Number.NaN), 0);
});

test('formatCleanMark trims trailing zeros and keeps max 2 decimals', () => {
  assert.equal(formatCleanMark(56), '56');
  assert.equal(formatCleanMark(56.0), '56');
  assert.equal(formatCleanMark(56.00000000000001), '56');
  assert.equal(formatCleanMark(56.5), '56.5');
  assert.equal(formatCleanMark(56.75), '56.75');
  assert.equal(formatCleanMark(56.754), '56.75');
  assert.equal(formatCleanMark(56.756), '56.76');
  assert.equal(formatCleanMark(null), '—');
  assert.equal(formatCleanMark(undefined), '—');
  assert.equal(formatCleanMark(''), '—');
});

test('calcConvertedMark rounds cleanly for 70%, 80%, and 100% conversion', () => {
  assert.equal(calcConvertedMark(70, 80), 56);
  assert.equal(calcConvertedMark(80, 70), 56);
  assert.equal(calcConvertedMark(57, 70), 39.9);
  assert.equal(calcConvertedMark(63, 75), 47.25);
  assert.equal(calcConvertedMark(77, 70), 53.9);
  assert.equal(calcConvertedMark(55.555, 100), 55.56);
});

test('isConversionActivePercent returns true only when strictly below 100%', () => {
  assert.equal(isConversionActivePercent(100), false);
  assert.equal(isConversionActivePercent(undefined), false);
  assert.equal(isConversionActivePercent(80), true);
  assert.equal(isConversionActivePercent(70), true);
  assert.equal(isConversionActivePercent(99), true);
});
