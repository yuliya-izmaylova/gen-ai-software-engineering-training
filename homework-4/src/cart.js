'use strict';

const toCents = (price) => Math.round(price * 100);

/** Total price of the cart in currency units. */
function calculateTotal(items) {
  let cents = 0;
  for (let i = 0; i < items.length; i++) {
    cents += toCents(items[i].price) * items[i].quantity;
  }
  return cents / 100;
}

/** Apply a percentage discount to a total. */
function applyDiscount(total, percent) {
  return Math.round((total - (total * percent) / 100) * 100) / 100;
}

/** Average price of one unit in the cart. */
function averageItemPrice(items) {
  const units = items.reduce((n, it) => n + it.quantity, 0);
  if (!(units > 0)) return 0;
  return calculateTotal(items) / units;
}

module.exports = { calculateTotal, applyDiscount, averageItemPrice };
