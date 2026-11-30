// Unit tests for sale targeting (pure logic). Run: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { bestSale, covers, discounted, expandWith, ruleFilters, type SaleRule } from "./sale-match";

// Categories: 1 player-version > 11 barcelona, 12 real; 2 fan-version > 21 barcelona.
const CATS = [
  { id: 1, parentId: null },
  { id: 11, parentId: 1 },
  { id: 12, parentId: 1 },
  { id: 2, parentId: null },
  { id: 21, parentId: 2 },
];
// Collections: 100 = season 24/25 → products 1, 2, 3; 200 = World Cup 2026 → products 3, 4.
const MEMBERS = new Map([
  [100, [1, 2, 3]],
  [200, [3, 4]],
]);
const LONG = 56; // long-sleeve attribute value id
const SHORT = 55;

function rule(f: { categoryIds?: number[]; collectionIds?: number[]; productIds?: number[]; sleeve?: "short" | "long"; excluded?: number[]; value?: number; id?: number }): SaleRule {
  return {
    id: f.id ?? 1,
    nameAr: "تخفيض",
    nameEn: "Sale",
    type: "percent",
    value: f.value ?? 20,
    badgeAr: null,
    badgeEn: null,
    startsAt: 0,
    endsAt: null,
    ...ruleFilters(
      { categoryIds: f.categoryIds ?? [], collectionIds: f.collectionIds ?? [], productIds: f.productIds ?? [] },
      (ids) => expandWith(ids, CATS),
      (ids) => ids.flatMap((c) => MEMBERS.get(c) ?? []),
    ),
    sleeve: f.sleeve ?? null,
    longSleeveIds: [LONG],
    excludedProductIds: f.excluded ?? [],
  };
}
// Products: id → category. 1 barça player, 2 real player, 3 barça fan, 4 real player, 5 barça fan.
const P = (productId: number, categoryId: number | null, valueIds?: number[]) => ({ productId, categoryId, valueIds });

test("no filter = whole store", () => {
  const r = rule({});
  assert.equal(covers(r, P(1, 11)), true);
  assert.equal(covers(r, P(9, null)), true);
});

test("categories include sub-categories", () => {
  const r = rule({ categoryIds: [1] });
  assert.equal(covers(r, P(1, 11)), true);
  assert.equal(covers(r, P(2, 12)), true);
  assert.equal(covers(r, P(3, 21)), false);
  assert.equal(covers(r, P(9, null)), false);
});

test("OR inside one filter", () => {
  const cols = rule({ collectionIds: [100, 200] });
  for (const id of [1, 2, 3, 4]) assert.equal(covers(cols, P(id, 11)), true, `product ${id}`);
  assert.equal(covers(cols, P(5, 21)), false);
  const cats = rule({ categoryIds: [11, 21] });
  assert.equal(covers(cats, P(1, 11)), true);
  assert.equal(covers(cats, P(3, 21)), true);
  assert.equal(covers(cats, P(2, 12)), false);
});

test("collection only → every product in it", () => {
  const r = rule({ collectionIds: [100] });
  assert.deepEqual([1, 2, 3, 4, 5].filter((id) => covers(r, P(id, 11))), [1, 2, 3]);
});

test("AND between filters: World Cup + player version → only World Cup player shirts", () => {
  const r = rule({ collectionIds: [200], categoryIds: [1] });
  assert.equal(covers(r, P(4, 12)), true); // World Cup, player
  assert.equal(covers(r, P(3, 21)), false); // World Cup, fan
  assert.equal(covers(r, P(1, 11)), false); // player, not World Cup
});

test("AND across all three filters", () => {
  const r = rule({ collectionIds: [100], categoryIds: [1], productIds: [2, 3] });
  assert.equal(covers(r, P(2, 12)), true);
  assert.equal(covers(r, P(1, 11)), false); // not in the product list
  assert.equal(covers(r, P(3, 21)), false); // fan version
});

test("a used filter that matches nothing covers nothing", () => {
  const r = rule({ collectionIds: [999] });
  assert.equal(covers(r, P(1, 11)), false);
});

test("excluded products never match", () => {
  assert.equal(covers(rule({ excluded: [1] }), P(1, 11)), false);
  assert.equal(covers(rule({ collectionIds: [100], excluded: [2] }), P(2, 12)), false);
  assert.equal(covers(rule({ collectionIds: [100], excluded: [2] }), P(1, 11)), true);
});

test("sleeve: per variant; no sleeve value = short", () => {
  const long = rule({ sleeve: "long" });
  const short = rule({ sleeve: "short" });
  const both = rule({});
  assert.equal(covers(long, P(1, 11, [7, LONG])), true);
  assert.equal(covers(long, P(1, 11, [7, SHORT])), false);
  assert.equal(covers(long, P(1, 11, [7])), false); // untagged = short
  assert.equal(covers(long, P(1, 11)), false); // product price = short sleeve
  assert.equal(covers(short, P(1, 11, [7])), true);
  assert.equal(covers(short, P(1, 11, [7, SHORT])), true);
  assert.equal(covers(short, P(1, 11, [7, LONG])), false);
  assert.equal(covers(short, P(1, 11)), true);
  assert.equal(covers(both, P(1, 11, [LONG])), true);
  // combined with other filters
  assert.equal(covers(rule({ collectionIds: [200], sleeve: "long" }), P(4, 12, [LONG])), true);
  assert.equal(covers(rule({ collectionIds: [200], sleeve: "long" }), P(1, 11, [LONG])), false);
});

test("biggest discount wins, never stacked", () => {
  const rules = [rule({ id: 1, value: 10 }), rule({ id: 2, value: 30, collectionIds: [100] }), rule({ id: 3, value: 50, sleeve: "long" })];
  assert.deepEqual(bestSale(rules, 1, 11, 100), { price: 70, sale: { id: 2, nameAr: "تخفيض", nameEn: "Sale", type: "percent", value: 30, badgeAr: null, badgeEn: null } });
  assert.equal(bestSale(rules, 5, 21, 100)?.price, 90); // only the store-wide 10%
  assert.equal(bestSale(rules, 1, 11, 100, [LONG])?.price, 50); // long sleeve: 50%
  assert.equal(bestSale([], 1, 11, 100), null);
});

test("discounted: whole shekels, never below 0", () => {
  assert.equal(discounted(120, { type: "percent", value: 15 }), 102);
  assert.equal(discounted(99, { type: "percent", value: 25 }), 74); // 74.25
  assert.equal(discounted(10, { type: "fixed", value: 15 }), 0);
});
