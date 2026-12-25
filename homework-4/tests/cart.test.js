'use strict';
// Unit tests for the functions changed by the bug-001 fixes in src/cart.js:
// calculateTotal (D-1), applyDiscount (D-2, D-4), averageItemPrice (D-3).
const test = require('node:test');
const assert = require('node:assert/strict');
const { calculateTotal, applyDiscount, averageItemPrice } = require('../src/cart');

// ---- calculateTotal (fix D-1: loop started at index 1, skipping the first item)

test('calculateTotal counts the only item of a single-item cart (bug report 1)', () => {
  // Old code returned 0 here.
  assert.equal(calculateTotal([{ price: 10, quantity: 1 }]), 10);
});

test('calculateTotal sums every item, including the first, in a multi-item cart', () => {
  // Old code skipped the first item and returned 0.3.
  assert.equal(calculateTotal([{ price: 10, quantity: 2 }, { price: 0.1, quantity: 3 }]), 20.3);
});

test('calculateTotal treats a zero-quantity item as contributing nothing', () => {
  assert.equal(calculateTotal([{ price: 10, quantity: 0 }, { price: 5, quantity: 2 }]), 10);
});

test('calculateTotal returns 0 for a zero-price item (boundary)', () => {
  assert.equal(calculateTotal([{ price: 0, quantity: 4 }]), 0);
});

// ---- applyDiscount (fix D-2: percent treated as a fraction; D-4: rounded to 2 decimals)

test('applyDiscount takes 10% off 100 to give 90 (bug report 2)', () => {
  // Old code returned -900.
  assert.equal(applyDiscount(100, 10), 90);
});

test('applyDiscount treats percent as a percentage, not a fraction', () => {
  assert.equal(applyDiscount(50, 20), 40);
});

test('applyDiscount with 100% gives exactly 0 (boundary)', () => {
  assert.equal(applyDiscount(80, 100), 0);
});

test('applyDiscount of a zero total gives 0 (boundary)', () => {
  assert.equal(applyDiscount(0, 10), 0);
});

test('applyDiscount rounds the result to two decimals (bug report 4)', () => {
  // 59.97 - 10% = 53.973 before rounding; the fixed code returns 53.97.
  assert.equal(applyDiscount(59.97, 10), 53.97);
});

test('applyDiscount applies to a total produced by calculateTotal (interaction)', () => {
  const total = calculateTotal([{ price: 10, quantity: 1 }, { price: 5, quantity: 1 }]);
  assert.equal(applyDiscount(total, 10), 13.5);
});

// ---- averageItemPrice (fix D-3: guard against zero units, which gave NaN)

test('averageItemPrice returns 0 for an empty cart instead of NaN (bug report 3)', () => {
  assert.equal(averageItemPrice([]), 0);
});

test('averageItemPrice returns 0 when every quantity is zero', () => {
  // Old code returned NaN (0 / 0).
  assert.equal(averageItemPrice([{ price: 5, quantity: 0 }]), 0);
});

test('averageItemPrice of a single unit returns its price', () => {
  // Old code returned 0 because calculateTotal skipped the first item.
  assert.equal(averageItemPrice([{ price: 10, quantity: 1 }]), 10);
});

test('averageItemPrice divides the total by the number of units', () => {
  // (10*2 + 4*2) / 4 = 7
  assert.equal(averageItemPrice([{ price: 10, quantity: 2 }, { price: 4, quantity: 2 }]), 7);
});

test('averageItemPrice returns 0 when net units are negative (invalid input)', () => {
  assert.equal(averageItemPrice([{ price: 5, quantity: -1 }]), 0);
});

test('averageItemPrice returns 0 when a quantity is NaN (invalid input)', () => {
  assert.equal(averageItemPrice([{ price: 5, quantity: NaN }]), 0);
});
