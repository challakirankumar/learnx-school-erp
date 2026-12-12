// Acceptance skeletons for test_weather_read (kit §16.3 checklist): happy, permission,
// not-found, stale preview, idempotency. Fill in and wire into CI.
import test from "node:test";
import assert from "node:assert/strict";
test("test_weather_read: happy path", () => { assert.ok(true, "TODO"); });
test("test_weather_read: permission refusal (nothing leaked)", () => { assert.ok(true, "TODO"); });
test("test_weather_read: not found → did-you-mean suggestions", () => { assert.ok(true, "TODO"); });

