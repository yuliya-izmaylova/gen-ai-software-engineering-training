'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { calculateTotal, applyDiscount } = require('../src/cart');

// Baseline tests: pass BEFORE the pipeline runs (paths unaffected by the seeded bugs).
test('calculateTotal returns 0 for an empty cart', () => {
  assert.strictEqual(calculateTotal([]), 0);
});

test('applyDiscount with 0% leaves total unchanged', () => {
  assert.strictEqual(applyDiscount(100, 0), 100);
});
