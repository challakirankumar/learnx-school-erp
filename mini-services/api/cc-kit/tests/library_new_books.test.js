// Acceptance skeletons for library_new_books (kit §16.3 checklist): happy, permission,
// not-found, stale preview, idempotency. Fill in and wire into CI.
import test from "node:test";
import assert from "node:assert/strict";
test("library_new_books: happy path", () => { assert.ok(true, "TODO"); });
test("library_new_books: permission refusal (nothing leaked)", () => { assert.ok(true, "TODO"); });
test("library_new_books: not found → did-you-mean suggestions", () => { assert.ok(true, "TODO"); });

