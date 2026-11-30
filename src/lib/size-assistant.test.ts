// Unit tests for the size assistant (pure logic). Run: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import type { SizeChart } from "@/db/schema";
import { adviseSize, adviceText, type SizeAdvice } from "./size-assistant";

const chart = (rows: [string, number | null, number | null, number | null, number | null][]): SizeChart => ({
  columns: [],
  rows: rows.map(([size, heightMin, heightMax, weightMin, weightMax]) => ({ size, values: {}, heightMin, heightMax, weightMin, weightMax })),
});

// Example charts (the OFFSIDE ones from prompt 7).
const PLAYER = chart([
  ["S", 165, 170, 55, 63],
  ["M", 170, 175, 63, 71],
  ["L", 175, 180, 71, 79],
  ["XL", 180, 185, 79, 87],
  ["XXL", 185, 190, 87, 95],
  ["3XL", 190, 195, 95, 105],
]);
const FAN = chart([
  ["S", 160, 170, 52, 63],
  ["M", 168, 176, 62, 72],
  ["L", 174, 182, 71, 82],
  ["XL", 180, 188, 81, 92],
  ["XXL", 185, 193, 91, 102],
  ["3XL", 188, 198, 101, 115],
]);
const KIDS_CN = chart([
  ["16", 95, 105, null, null],
  ["18", 105, 115, null, null],
  ["20", 115, 125, null, null],
  ["22", 125, 135, null, null],
  ["24", 135, 145, null, null],
  ["26", 145, 155, null, null],
  ["28", 155, 165, null, null],
]);
const KIDS_EG = chart([
  ["8", 122, 130, null, null],
  ["10", 130, 140, null, null],
  ["12", 140, 150, null, null],
  ["14", 150, 158, null, null],
  ["16", 158, 165, null, null],
  ["18", 165, 172, null, null],
]);

const ok = (a: SizeAdvice | null) => {
  assert.ok(a && a.status === "ok", `expected a size, got ${JSON.stringify(a)}`);
  return a as Extract<SizeAdvice, { status: "ok" }>;
};
const t = (_ar: string, en: string) => en;

test("spot checks from the owner", () => {
  assert.equal(ok(adviseSize(PLAYER, { height: 178, weight: 75, fit: "regular" })).size, "L");
  assert.equal(ok(adviseSize(FAN, { height: 178, weight: 75, fit: "regular" })).size, "L");
  assert.equal(ok(adviseSize(PLAYER, { height: 172, weight: 68, fit: "tight" })).size, "M");
  assert.equal(ok(adviseSize(KIDS_CN, { height: 140 })).size, "24");
  assert.equal(ok(adviseSize(KIDS_EG, { height: 140 })).size, "12");
});

test("each fit preference inside one size", () => {
  const p = { height: 178, weight: 75 };
  const tight = ok(adviseSize(PLAYER, { ...p, fit: "tight" }));
  const regular = ok(adviseSize(PLAYER, { ...p, fit: "regular" }));
  const loose = ok(adviseSize(PLAYER, { ...p, fit: "loose" }));
  assert.deepEqual([tight.size, regular.size, loose.size], ["L", "L", "XL"]);
  assert.deepEqual(regular.alternative, { size: "XL", direction: "looser", inStock: true });
  assert.deepEqual(loose.alternative, { size: "L", direction: "tighter", inStock: true });
  assert.equal(adviceText(regular, t).lines.at(-1), "For a looser fit, take XL");
});

test("between two sizes: fit picks the side", () => {
  // 175 cm / 71.5 kg fits both M and L of the fan chart (overlapping ranges).
  const p = { height: 175, weight: 71.5 };
  const regular = ok(adviseSize(FAN, { ...p, fit: "regular" }));
  assert.deepEqual(regular.between, ["M", "L"]);
  assert.equal(ok(adviseSize(FAN, { ...p, fit: "tight" })).size, "M");
  assert.equal(ok(adviseSize(FAN, { ...p, fit: "loose" })).size, "L");
  assert.match(adviceText(regular, t).lines.join(" "), /between M and L/);
  // On a shared edge (Egypt kids, 140 = top of 10 and bottom of 12): the larger, with a hint.
  const kid = ok(adviseSize(KIDS_EG, { height: 140 }));
  assert.deepEqual([kid.size, kid.between], ["12", ["10", "12"]]);
});

test("kids charts are height-only", () => {
  const need = adviseSize(KIDS_CN, {});
  assert.deepEqual(need, { status: "need-input", needs: ["height"] });
  assert.equal(ok(adviseSize(KIDS_CN, { height: 100, weight: 999 })).size, "16"); // weight ignored
  assert.deepEqual(adviseSize(PLAYER, { height: 178 }), { status: "need-input", needs: ["weight"] });
});

test("out of range", () => {
  assert.deepEqual(adviseSize(PLAYER, { height: 150, weight: 45 }), { status: "out-of-range", direction: "below" });
  assert.deepEqual(adviseSize(PLAYER, { height: 205, weight: 130 }), { status: "out-of-range", direction: "above" });
  assert.deepEqual(adviseSize(KIDS_CN, { height: 180 }), { status: "out-of-range", direction: "above" });
  // Just outside the chart still gets the nearest size.
  assert.equal(ok(adviseSize(PLAYER, { height: 197, weight: 108 })).size, "3XL");
  assert.match(adviceText({ status: "out-of-range", direction: "above" }, t).lines[0], /WhatsApp/);
});

test("recommended size out of stock → say so, offer the alternative if in stock", () => {
  const a = ok(adviseSize(PLAYER, { height: 178, weight: 75 }, [], ["M", "XL"]));
  assert.equal(a.size, "L");
  assert.equal(a.inStock, false);
  assert.deepEqual(a.alternative, { size: "XL", direction: "looser", inStock: true });
  assert.match(adviceText(a, t).lines.at(-1)!, /L is sold out .* XL is in stock/);
  const none = ok(adviseSize(PLAYER, { height: 178, weight: 75 }, [], ["S"]));
  assert.match(adviceText(none, t).lines.at(-1)!, /sold out for this choice right now/);
});

test("best size not offered by the product → nearest offered", () => {
  // Player-China5/6 shirts only come in M–XXL.
  const offered = ["M", "L", "XL", "XXL"];
  const small = ok(adviseSize(PLAYER, { height: 166, weight: 58 }, offered));
  assert.deepEqual([small.chartSize, small.size, small.notOffered], ["S", "M", true]);
  assert.match(adviceText(small, t).lines[0], /doesn't come in it — the nearest is M/);
  const big = ok(adviseSize(PLAYER, { height: 192, weight: 100 }, offered));
  assert.deepEqual([big.chartSize, big.size], ["3XL", "XXL"]);
  // "2XL" in a chart matches the store's "XXL".
  const twoXl = chart([["2XL", 185, 190, 87, 95]]);
  assert.equal(ok(adviseSize(twoXl, { height: 187, weight: 90 }, ["XXL"])).size, "2XL");
});

test("no chart ranges → no advice (the assistant stays hidden)", () => {
  assert.equal(adviseSize(null, { height: 170, weight: 70 }), null);
  assert.equal(adviseSize({ columns: [], rows: [{ size: "M", values: { chest: 100 } }] }, { height: 170 }), null);
});
