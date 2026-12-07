import test from "node:test";
import assert from "node:assert/strict";
import { validateChapterOverview } from "../lib/chapter-overview-validation.mjs";

const validOverview = {
  overview: "A concise chapter summary.",
  concepts: ["Concept one", "Concept two", "Concept three"],
  formulas: [{ name: "Identity", expression: "a^2-b^2=(a-b)(a+b)" }],
  keyPoints: ["Point one", "Point two", "Point three"],
};

test("validates and normalizes generated chapter overview content", () => {
  assert.deepEqual(validateChapterOverview({
    ...validOverview,
    overview: "  A concise chapter summary.  ",
  }), validOverview);
});

test("rejects incomplete generated overview content", () => {
  assert.throws(() => validateChapterOverview({
    ...validOverview,
    formulas: [{ name: "Identity", expression: "" }],
  }), /formula needs a name and expression/);
  assert.throws(() => validateChapterOverview({
    ...validOverview,
    concepts: ["Only one concept"],
  }), /concepts must contain 3 to 10/);
});
