import test from "node:test";
import assert from "node:assert/strict";
import { generateTemporaryPassword } from "./temporary-password.mjs";

test("generates high-entropy URL-safe temporary passwords", () => {
  const first = generateTemporaryPassword();
  const second = generateTemporaryPassword();

  assert.match(first, /^[A-Za-z0-9_-]{32}$/);
  assert.match(second, /^[A-Za-z0-9_-]{32}$/);
  assert.notEqual(first, second);
});
