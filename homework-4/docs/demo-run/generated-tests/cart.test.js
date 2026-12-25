'use strict';
// Tests for the functions changed by bug 001 (src/cart.js): calculateTotal, applyDiscount, averageItemPrice.
// Covers defects D-1 (first item skipped), D-2/D-5 (discount unit and rounding), D-3 (zero units), D-7 (validation).
const test = require('node:test');
const assert = require('node:assert/strict');
const { calculateTotal, applyDiscount, averageItemPrice } = require('../src/cart');

// ---- calculateTotal ----

test('calculateTotal counts the first item of a single-item cart (D-1 regression, bug report 1)', () => {
  assert.equal(calculateTotal([{ price: 5, quantity: 1 }]), 5);
});

test('calculateTotal includes the first item in a multi-item cart (D-1)', () => {
  assert.equal(calculateTotal([{ price: 5, quantity: 1 }, { price: 10, quantity: 2 }]), 25);
});

test('calculateTotal multiplies the first item by its quantity (D-1 happy path)', () => {
  assert.equal(calculateTotal([{ price: 5, quantity: 2 }]), 10);
});

test('calculateTotal returns 0 for an empty array (boundary)', () => {
  assert.equal(calculateTotal([]), 0);
});

test('calculateTotal accepts a zero price (boundary)', () => {
  assert.equal(calculateTotal([{ price: 0, quantity: 3 }]), 0);
});

test('calculateTotal accepts a zero quantity (boundary)', () => {
  assert.equal(calculateTotal([{ price: 5, quantity: 0 }]), 0);
});

test('calculateTotal returns a 2-decimal total without float noise (D-5)', () => {
  assert.equal(calculateTotal([{ price: 19.99, quantity: 3 }]), 59.97);
  assert.equal(calculateTotal([{ price: 0.1, quantity: 3 }]), 0.3);
});

test('calculateTotal throws TypeError when items is not an array (D-7 invalid input)', () => {
  assert.throws(() => calculateTotal(null), { name: 'TypeError', message: 'items must be an array' });
  assert.throws(() => calculateTotal('abc'), { name: 'TypeError', message: 'items must be an array' });
  assert.throws(() => calculateTotal({ price: 5, quantity: 1 }), { name: 'TypeError' });
});

test('calculateTotal rejects a negative price (D-7)', () => {
  assert.throws(() => calculateTotal([{ price: 1, quantity: 1 }, { price: -50, quantity: 1 }]),
    { name: 'RangeError', message: 'invalid price' });
});

test('calculateTotal rejects a non-number price such as a string (D-7)', () => {
  assert.throws(() => calculateTotal([{ price: '5', quantity: 1 }]),
    { name: 'RangeError', message: 'invalid price' });
});

test('calculateTotal rejects NaN and missing prices (D-7)', () => {
  assert.throws(() => calculateTotal([{ price: NaN, quantity: 1 }]), { name: 'RangeError', message: 'invalid price' });
  assert.throws(() => calculateTotal([{ quantity: 1 }]), { name: 'RangeError', message: 'invalid price' });
  assert.throws(() => calculateTotal([null]), { name: 'RangeError', message: 'invalid price' });
});

test('calculateTotal rejects a fractional quantity (D-7)', () => {
  assert.throws(() => calculateTotal([{ price: 5, quantity: 1.5 }]),
    { name: 'RangeError', message: 'invalid quantity' });
});

test('calculateTotal rejects a negative quantity (D-7)', () => {
  assert.throws(() => calculateTotal([{ price: 5, quantity: -1 }]),
    { name: 'RangeError', message: 'invalid quantity' });
});

// ---- applyDiscount ----

test('applyDiscount takes 10 percent off 100 as 90, not -900 (D-2 regression)', () => {
  assert.equal(applyDiscount(100, 10), 90);
});

test('applyDiscount rounds to 2 decimals and does not return 53.973 (D-5 regression, bug report 4)', () => {
  assert.equal(applyDiscount(59.97, 10), 53.97);
});

test('applyDiscount rounds a fractional-cent result to whole cents (D-5)', () => {
  assert.equal(applyDiscount(9.99, 10), 8.99);
});

test('applyDiscount with 0 percent leaves the total unchanged (boundary)', () => {
  assert.equal(applyDiscount(42.5, 0), 42.5);
});

test('applyDiscount with 100 percent gives 0 (boundary)', () => {
  assert.equal(applyDiscount(100, 100), 0);
});

test('applyDiscount of a zero total is 0 (boundary)', () => {
  assert.equal(applyDiscount(0, 10), 0);
});

test('applyDiscount returns a number, not a string (D-5 contract)', () => {
  assert.equal(typeof applyDiscount(59.97, 10), 'number');
});

test('applyDiscount rejects percent below 0 (D-7)', () => {
  assert.throws(() => applyDiscount(100, -1), { name: 'RangeError', message: 'percent must be between 0 and 100' });
});

test('applyDiscount rejects percent above 100 (D-7)', () => {
  assert.throws(() => applyDiscount(100, 101), { name: 'RangeError', message: 'percent must be between 0 and 100' });
});

test('applyDiscount rejects NaN, Infinity and a numeric string percent (D-7)', () => {
  assert.throws(() => applyDiscount(100, NaN), RangeError);
  assert.throws(() => applyDiscount(100, Infinity), RangeError);
  assert.throws(() => applyDiscount(100, '10'), RangeError);
});

test('applyDiscount rejects a missing percent (D-7)', () => {
  assert.throws(() => applyDiscount(100), RangeError);
});

// ---- averageItemPrice ----

test('averageItemPrice of an empty cart is 0, not NaN (D-3 regression)', () => {
  assert.equal(averageItemPrice([]), 0);
});

test('averageItemPrice when every quantity is 0 is 0, not NaN (D-3 regression)', () => {
  assert.equal(averageItemPrice([{ price: 5, quantity: 0 }]), 0);
  assert.equal(averageItemPrice([{ price: 5, quantity: 0 }, { price: 10, quantity: 0 }]), 0);
});

test('averageItemPrice of a single item is its unit price (happy path)', () => {
  assert.equal(averageItemPrice([{ price: 5, quantity: 2 }]), 5);
});

test('averageItemPrice divides the total by all units, including the first item (D-1 and D-3)', () => {
  const avg = averageItemPrice([{ price: 5, quantity: 1 }, { price: 10, quantity: 2 }]);
  assert.ok(Math.abs(avg - 25 / 3) < 1e-9, `expected about 8.3333, got ${avg}`);
});

test('averageItemPrice propagates the validation error from calculateTotal (D-7 interaction)', () => {
  assert.throws(() => averageItemPrice([{ price: -1, quantity: 1 }]), { name: 'RangeError', message: 'invalid price' });
});
