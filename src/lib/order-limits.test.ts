// Unit tests for website order limits (pure logic). Run: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { checkCartLimits, MAX_PIECES_PER_ORDER, MAX_QTY_PER_LINE } from "./order-limits";

test("normal cart passes", () => {
  assert.equal(checkCartLimits([{ variantId: 1, qty: 2 }, { variantId: 2, qty: 1 }]), null);
});

test("exactly at the limits passes", () => {
  assert.equal(checkCartLimits([{ variantId: 1, qty: MAX_QTY_PER_LINE }, { variantId: 2, qty: MAX_PIECES_PER_ORDER - MAX_QTY_PER_LINE }]), null);
});

test("more than 10 of one variant is refused", () => {
  assert.equal(checkCartLimits([{ variantId: 1, qty: MAX_QTY_PER_LINE + 1 }]), "line");
});

test("the same variant split over two lines still counts as one (attack: 99 lines of 1)", () => {
  assert.equal(checkCartLimits([{ variantId: 1, qty: 6 }, { variantId: 1, qty: 6 }]), "line");
});

test("more than 20 pieces in total is refused", () => {
  const lines = Array.from({ length: 3 }, (_, i) => ({ variantId: i + 1, qty: 8 }));
  assert.equal(checkCartLimits(lines), "total");
});

test("the old attack (100 lines x 99) is refused", () => {
  const lines = Array.from({ length: 100 }, (_, i) => ({ variantId: i + 1, qty: 99 }));
  assert.notEqual(checkCartLimits(lines), null);
});
