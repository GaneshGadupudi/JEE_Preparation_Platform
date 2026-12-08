import assert from "node:assert/strict";
import test from "node:test";
import katex from "katex";
import { normalizeMathExpression, splitMathSegments, validateMathContent } from "./question-math.mjs";

function assertRenders(math) {
  assert.doesNotThrow(() => katex.renderToString(math, { throwOnError: true, trust: false }));
}

test("formats unwrapped equations with grouped powers and conditions", () => {
  const segments = splitMathSegments("If y = (x + 1)^(ln(x + 1)) for x > -1, find the derivative.");
  assert.equal(segments[1].math, "y = (x + 1)^{\\ln(x + 1)}");
  assert.equal(segments[3].math, "x > -1");
  assertRenders(segments[1].math);
  assertRenders(segments[3].math);
});

test("formats chemical subscripts and charged ions", () => {
  const segments = splitMathSegments("Water is H2O and sulfate is SO4^2-.");
  assert.equal(segments[1].math, "H_{2}O");
  assert.equal(segments[3].math, "SO_{4}^{2-}");
  assertRenders(segments[1].math);
  assertRenders(segments[3].math);
});

test("repairs adjacent atom subscripts in generated chemical notation", () => {
  const malformedFormula = "(C_{2H}_{5})_{3AI}";
  assert.equal(normalizeMathExpression(malformedFormula), "(C_{2}H_{5})_{3AI}");
  assert.doesNotThrow(() => validateMathContent(`The formula is $${malformedFormula}$.`));
});

test("formats unwrapped roots and fractions and preserves delimited TeX", () => {
  const segments = splitMathSegments("sqrt(x + 1), dy/dx, and $\\frac{a}{b}$.");
  assert.equal(segments[0].math, "\\sqrt{x + 1}");
  assert.equal(segments[2].math, "\\frac{dy}{dx}");
  assert.equal(segments[4].math, "\\frac{a}{b}");
  for (const segment of segments.filter((part) => part.math !== undefined)) assertRenders(segment.math);
});

test("formats standalone nested powers, raw TeX, and Unicode chemistry notation", () => {
  const power = splitMathSegments("Evaluate x^(ln(x + 1)) now.").find((segment) => segment.math !== undefined);
  const fraction = splitMathSegments("The value is \\frac{1}{2} of the total.").find((segment) => segment.math !== undefined);
  const chemistry = splitMathSegments("$H₂O + Fe³⁺ + SO₄²⁻$")[0];
  assert.equal(power.math, "x^{\\ln(x + 1)}");
  assert.equal(fraction.math, "\\frac{1}{2}");
  assert.equal(chemistry.math, "H_{2}O + Fe^{3+} + SO_{4}^{2-}");
  for (const segment of [power, fraction, chemistry]) assertRenders(segment.math);
});

test("keeps fractions and function names unchanged inside text-mode units and labels", () => {
  const segments = splitMathSegments(
    "Car speed is $30\\text{ km/h}$. The minimum is $D_{\\text{min}} = 4\\text{ km}$.",
  ).filter((segment) => segment.math !== undefined);
  assert.equal(segments[0].math, "30\\text{ km/h}");
  assert.equal(segments[1].math, "D_{\\text{min}} = 4\\text{ km}");
  for (const segment of segments) assertRenders(segment.math);
});

test("rejects malformed math before generated questions are saved", () => {
  assert.doesNotThrow(() => validateMathContent("Speed is $30\\text{ km/h}$ and $D_{\\text{min}} = 4\\text{ km}$."));
  assert.throws(() => validateMathContent("The answer is $\\notacommand{x}$. "), /KaTeX parse error/);
});
