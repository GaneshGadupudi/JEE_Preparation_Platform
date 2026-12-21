import test from "node:test";
import assert from "node:assert/strict";
import {
  getSingleMentorSubject,
  matchesMentorSubject,
} from "./mentor-subject.mjs";

test("matches requests only to the mentor's assigned subject", () => {
  assert.equal(matchesMentorSubject("Physics", "physics"), true);
  assert.equal(matchesMentorSubject("Physics", "Mathematics"), false);
  assert.equal(matchesMentorSubject("Chemistry", "Physics"), false);
});

test("resolves canonical and legacy subcategory assignments", () => {
  assert.equal(getSingleMentorSubject("Mathematics"), "Mathematics");
  assert.equal(
    getSingleMentorSubject("Physics - Mechanics, Physics - Modern Physics & Thermodynamics"),
    "Physics",
  );
});

test("rejects ambiguous or unsupported mentor assignments", () => {
  assert.equal(getSingleMentorSubject("Physics, Chemistry"), null);
  assert.equal(getSingleMentorSubject("Rotational Motion"), null);
  assert.equal(getSingleMentorSubject(""), null);
});
