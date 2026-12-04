// Audit log helpers (pure). Run: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { audit, maskContact } from "./audit";

test("phones are masked, keeping only the first and last 2 digits", () => {
  assert.equal(maskContact("0599123456"), "05******56");
});

test("emails keep only the first letter and the domain", () => {
  assert.equal(maskContact("ali.hassan@example.com"), "a***@example.com");
});

test("short or empty values are fully hidden", () => {
  assert.equal(maskContact("123"), "***");
  assert.equal(maskContact(null), "***");
});

test("audit writes one [audit] JSON line with the event and details", () => {
  const lines: string[] = [];
  const orig = console.warn;
  console.warn = (l: string) => lines.push(l);
  try {
    audit("admin.login.failed", { email: "a@b.c", ip: "1.2.3.4" }, "warn");
  } finally {
    console.warn = orig;
  }
  assert.equal(lines.length, 1);
  assert.match(lines[0], /^\[audit\] /);
  assert.deepEqual(JSON.parse(lines[0].slice(8)), { event: "admin.login.failed", email: "a@b.c", ip: "1.2.3.4" });
});
