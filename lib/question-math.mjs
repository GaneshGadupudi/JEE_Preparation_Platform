import katex from "katex";

const EXPLICIT_MATH = /(\$\$[\s\S]+?\$\$|\\\[[\s\S]+?\\\]|\\\([\s\S]+?\\\)|\$[^$\n]+?\$)/g;
const STOP_WORDS = new Set([
  "about", "and", "are", "as", "at", "be", "because", "by", "calculate",
  "compute", "determine", "evaluate", "find", "for", "from", "given", "gives",
  "has", "have", "if", "in", "is", "of", "on", "show", "so", "than", "the",
  "then", "this", "to", "value", "when", "where", "which", "while", "with",
]);
const ELEMENTS = new Set([
  "H", "He", "Li", "Be", "B", "C", "N", "O", "F", "Ne", "Na", "Mg", "Al", "Si", "P", "S", "Cl", "Ar",
  "K", "Ca", "Sc", "Ti", "V", "Cr", "Mn", "Fe", "Co", "Ni", "Cu", "Zn", "Ga", "Ge", "As", "Se", "Br", "Kr",
  "Rb", "Sr", "Y", "Zr", "Nb", "Mo", "Tc", "Ru", "Rh", "Pd", "Ag", "Cd", "In", "Sn", "Sb", "Te", "I", "Xe",
  "Cs", "Ba", "La", "Ce", "Pr", "Nd", "Pm", "Sm", "Eu", "Gd", "Tb", "Dy", "Ho", "Er", "Tm", "Yb", "Lu",
  "Hf", "Ta", "W", "Re", "Os", "Ir", "Pt", "Au", "Hg", "Tl", "Pb", "Bi", "Po", "At", "Rn", "Fr", "Ra",
  "Ac", "Th", "Pa", "U", "Np", "Pu", "Am", "Cm", "Bk", "Cf", "Es", "Fm", "Md", "No", "Lr", "Rf", "Db",
  "Sg", "Bh", "Hs", "Mt", "Ds", "Rg", "Cn", "Nh", "Fl", "Mc", "Lv", "Ts", "Og",
]);

function matchingClose(text, start, opening, closing) {
  let depth = 0;
  for (let index = start; index < text.length; index += 1) {
    if (text[index] === opening) depth += 1;
    if (text[index] === closing && --depth === 0) return index;
  }
  return -1;
}

function matchingOpen(text, start, opening, closing) {
  let depth = 0;
  for (let index = start; index >= 0; index -= 1) {
    if (text[index] === closing) depth += 1;
    if (text[index] === opening && --depth === 0) return index;
  }
  return -1;
}

function chemicalFormulaToTex(formula) {
  let body = formula;
  let charge = "";
  const explicitCharge = body.match(/\^(\{?)(\d*[+-])\}?$/);
  if (explicitCharge) {
    charge = explicitCharge[2];
    body = body.slice(0, explicitCharge.index);
  } else if (/[+-]$/.test(body)) {
    charge = body.slice(-1);
    body = body.slice(0, -1);
  }

  const singleIon = body.match(/^([A-Z][a-z]?)(\d+)$/);
  if (charge && singleIon && ELEMENTS.has(singleIon[1])) {
    return `${singleIon[1]}^{${singleIon[2]}${charge}}`;
  }

  let output = "";
  let atomCount = 0;
  let hasCount = false;
  for (let index = 0; index < body.length;) {
    const character = body[index];
    if (character === "(" || character === "[" || character === ")" || character === "]") {
      output += character;
      index += 1;
      continue;
    }
    if (/[A-Z]/.test(character)) {
      const symbol = character + (body[index + 1] && /[a-z]/.test(body[index + 1]) ? body[index + 1] : "");
      if (!ELEMENTS.has(symbol)) return null;
      output += symbol;
      atomCount += 1;
      index += symbol.length;
      const count = body.slice(index).match(/^\d+/);
      if (count) {
        output += `_{${count[0]}}`;
        hasCount = true;
        index += count[0].length;
      }
      continue;
    }
    if (/\d/.test(character) && /[)\]]/.test(body[index - 1] || "")) {
      const count = body.slice(index).match(/^\d+/)[0];
      output += `_{${count}}`;
      hasCount = true;
      index += count.length;
      continue;
    }
    return null;
  }

  if (!atomCount || (!hasCount && !charge && !/[()[\]]/.test(body))) return null;
  return `${output}${charge ? `^{${charge}}` : ""}`;
}

function formatChemicalFormulas(text) {
  return text.replace(
    /(^|[^A-Za-z0-9])((?:[A-Z][a-z]?\d*|\([A-Z][A-Za-z0-9()[\]]*\)\d*|\[[A-Z][A-Za-z0-9()[\]]*\]\d*)+(?:\^\{?\d*[+-]\}?|[+-])?)(?=$|[^A-Za-z0-9])/g,
    (match, prefix, formula) => {
      const parsed = chemicalFormulaToTex(formula);
      return parsed ? `${prefix}${parsed}` : match;
    },
  );
}

function normalizeScriptGroups(expression) {
  let output = "";
  for (let index = 0; index < expression.length; index += 1) {
    const marker = expression[index];
    if ((marker !== "^" && marker !== "_") || !expression[index + 1]) {
      output += marker;
      continue;
    }
    const next = expression[index + 1];
    if (next === "{") {
      output += marker;
      continue;
    }
    if (next === "(") {
      const end = matchingClose(expression, index + 1, "(", ")");
      if (end !== -1) {
        output += `${marker}{${expression.slice(index + 2, end)}}`;
        index = end;
        continue;
      }
    }
    const token = expression.slice(index + 1).match(/^[A-Za-z0-9]+/);
    if (token) {
      let suffix = "";
      const afterToken = index + 1 + token[0].length;
      if (marker === "^" && /^[+-]$/.test(expression[afterToken] || "") && !/[A-Za-z0-9]/.test(expression[afterToken + 1] || "")) {
        suffix = expression[afterToken];
      }
      output += `${marker}{${token[0]}${suffix}}`;
      index += token[0].length + suffix.length;
      continue;
    }
    output += marker;
  }
  return output;
}

function repairSplitChemicalSubscripts(expression) {
  return expression.replace(
    /(^|[^A-Za-z])([A-Z][a-z]?)_\{(\d+)([A-Z][a-z]?)\}_\{(\d+)\}/g,
    (match, prefix, firstElement, firstCount, secondElement, secondCount) => {
      if (!ELEMENTS.has(firstElement) || !ELEMENTS.has(secondElement)) return match;
      return `${prefix}${firstElement}_{${firstCount}}${secondElement}_{${secondCount}}`;
    },
  );
}

function normalizeRoots(expression) {
  let output = "";
  for (let index = 0; index < expression.length;) {
    const match = expression.slice(index).match(/^(\\?sqrt)\s*\(/);
    if (!match) {
      output += expression[index];
      index += 1;
      continue;
    }
    const opening = index + match[0].lastIndexOf("(");
    const closing = matchingClose(expression, opening, "(", ")");
    if (closing === -1) {
      output += match[0];
      index += match[0].length;
      continue;
    }
    output += `\\sqrt{${expression.slice(opening + 1, closing)}}`;
    index = closing + 1;
  }
  return output;
}

function protectTextCommands(expression) {
  const protectedGroups = [];
  const command = /\\(?:text|mathrm|mbox)\{/g;
  let output = "";
  let cursor = 0;
  for (const match of expression.matchAll(command)) {
    if (match.index < cursor) continue;
    const opening = match.index + match[0].length - 1;
    const closing = matchingClose(expression, opening, "{", "}");
    if (closing === -1) continue;
    const marker = `\u0000${protectedGroups.length}\u0000`;
    output += expression.slice(cursor, match.index) + marker;
    protectedGroups.push(expression.slice(match.index, closing + 1));
    cursor = closing + 1;
  }
  if (!protectedGroups.length) return { expression, restore: (value) => value };
  output += expression.slice(cursor);
  return {
    expression: output,
    restore: (value) => value.replace(/\u0000(\d+)\u0000/g, (marker, index) => protectedGroups[Number(index)] || marker),
  };
}

export function normalizeMathExpression(expression) {
  const protectedText = protectTextCommands(repairSplitChemicalSubscripts(String(expression || "")));
  let value = protectedText.expression
    .replace(/([A-Za-z0-9)\]])([₀₁₂₃₄₅₆₇₈₉]+)/g, (match, base, digits) => `${base}_{${[...digits].map((digit) => "₀₁₂₃₄₅₆₇₈₉".indexOf(digit)).join("")}}`)
    .replace(/([A-Za-z0-9)\]}₀₁₂₃₄₅₆₇₈₉])([⁰¹²³⁴⁵⁶⁷⁸⁹]+[⁺⁻]?)/g, (match, base, power) => {
      const converted = [...power].map((digit) => {
        const index = "⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻".indexOf(digit);
        return index < 10 ? String(index) : index === 10 ? "+" : "-";
      }).join("");
      return `${base}^{${converted}}`;
    });
  value = value
    .replace(/\\ce\{([^{}]+)\}/g, (match, formula) => chemicalFormulaToTex(formula) || match);
  value = formatChemicalFormulas(value)
    .replace(/[×·]/g, "\\times ")
    .replace(/÷/g, "\\div ")
    .replace(/≤/g, "\\leq ")
    .replace(/≥/g, "\\geq ")
    .replace(/≠/g, "\\neq ")
    .replace(/±/g, "\\pm ")
    .replace(/∞/g, "\\infty ")
    .replace(/∫/g, "\\int ")
    .replace(/∑/g, "\\sum ")
    .replace(/∏/g, "\\prod ")
    .replace(/∂/g, "\\partial ")
    .replace(/π/g, "\\pi ")
    .replace(/θ/g, "\\theta ")
    .replace(/α/g, "\\alpha ")
    .replace(/β/g, "\\beta ")
    .replace(/γ/g, "\\gamma ")
    .replace(/Δ/g, "\\Delta ")
    .replace(/√/g, "\\sqrt ")
    .replace(/<=/g, "\\leq ")
    .replace(/>=/g, "\\geq ")
    .replace(/!=/g, "\\neq ");
  value = normalizeRoots(value);
  value = normalizeScriptGroups(value);
  value = value.replace(
    /(^|[^\\A-Za-z0-9_^{}])(\([^()]+\)|[A-Za-z]+|\d+)\s*\/\s*(\([^()]+\)|[A-Za-z]+|\d+)(?![A-Za-z0-9_^{}])/g,
    (match, prefix, numerator, denominator) => `${prefix}\\frac{${numerator.trim()}}{${denominator.trim()}}`,
  );
  value = value.replace(/(^|[^\\])\b(arcsin|arccos|arctan|sin|cos|tan|cot|sec|csc|ln|log|lim|max|min|exp)\b/g, (match, prefix, name) => `${prefix}\\${name}`);
  return protectedText.restore(value);
}

function findExpressionEnd(text, start) {
  let round = 0;
  let square = 0;
  let curly = 0;
  for (let index = start; index < text.length; index += 1) {
    const character = text[index];
    if (character === "(") round += 1;
    else if (character === ")") round = Math.max(0, round - 1);
    else if (character === "[") square += 1;
    else if (character === "]") square = Math.max(0, square - 1);
    else if (character === "{") curly += 1;
    else if (character === "}") curly = Math.max(0, curly - 1);
    if (round || square || curly) continue;
    if (",;!?".includes(character)) return index;
    if (character === "." && !(/\d/.test(text[index - 1] || "") && /\d/.test(text[index + 1] || ""))) return index;
    if (/\s/.test(character)) {
      const word = text.slice(index).match(/^\s+([A-Za-z]+)/);
      if (word && STOP_WORDS.has(word[1].toLowerCase())) return index;
    }
  }
  return text.length;
}

function implicitMathSpans(text) {
  const spans = [];
  const add = (start, end) => {
    while (start < end && /\s/.test(text[start])) start += 1;
    while (end > start && /\s/.test(text[end - 1])) end -= 1;
    if (end > start) spans.push({ start, end });
  };

  const equations = /\b[A-Za-z][A-Za-z0-9]*(?:_\{[^}]+\}|_[A-Za-z0-9]+)?(?:\s*\([^()]*\))?\s*=(?!=)\s*/g;
  for (const match of text.matchAll(equations)) {
    const end = findExpressionEnd(text, match.index + match[0].length);
    add(match.index, end);
  }

  const inequalities = /\b[A-Za-z][A-Za-z0-9]*(?:_\{[^}]+\}|_[A-Za-z0-9]+)?\s*(?:<=|>=|!=|<|>|≤|≥)\s*[+-]?(?:\d+(?:\.\d+)?|[A-Za-z][A-Za-z0-9]*)\b/g;
  for (const match of text.matchAll(inequalities)) add(match.index, match.index + match[0].length);

  const rawTex = /\\(?:frac|dfrac|tfrac|sqrt|int|iint|iiint|sum|prod|lim|alpha|beta|gamma|theta|pi|infty|partial|cdot|times|text|mathrm|overline|vec|begin|left|right)\b/g;
  for (const match of text.matchAll(rawTex)) {
    const end = findExpressionEnd(text, match.index);
    add(match.index, end);
  }

  const roots = /\\?sqrt\s*\(/g;
  for (const match of text.matchAll(roots)) {
    const opening = match.index + match[0].lastIndexOf("(");
    const closing = matchingClose(text, opening, "(", ")");
    if (closing !== -1) add(match.index, closing + 1);
  }

  const symbolicOperators = /[√∫∑∏][^,;!?]*/g;
  for (const match of text.matchAll(symbolicOperators)) {
    const end = findExpressionEnd(text, match.index);
    add(match.index, end);
  }

  for (let index = 0; index < text.length; index += 1) {
    if (text[index] !== "^" && text[index] !== "_") continue;
    let start = index - 1;
    if (start < 0) continue;
    if (text[start] === ")" || text[start] === "]") {
      const opening = text[start] === ")" ? "(" : "[";
      const left = matchingOpen(text, start, opening, text[start]);
      if (left !== -1) start = left;
    } else {
      while (start >= 0 && /[A-Za-z0-9]/.test(text[start])) start -= 1;
      start += 1;
    }

    let end = index + 1;
    if (text[end] === "(" || text[end] === "{") {
      const opening = text[end];
      const closing = opening === "(" ? ")" : "}";
      const right = matchingClose(text, end, opening, closing);
      if (right !== -1) end = right + 1;
    } else {
      while (end < text.length && /[A-Za-z0-9]/.test(text[end])) end += 1;
      if (text[index] === "^" && /^[+-]$/.test(text[end] || "")) end += 1;
    }
    if (end > index + 1) add(start, end);
  }

  const fractions = /\b(?:\d+|[A-Za-z]+|\([^()]+\))\s*\/\s*(?:\d+|[A-Za-z]+|\([^()]+\))/g;
  for (const match of text.matchAll(fractions)) add(match.index, match.index + match[0].length);

  const formulaPattern = /(^|[^A-Za-z0-9])((?:[A-Z][a-z]?\d*|\([A-Z][A-Za-z0-9()[\]]*\)\d*|\[[A-Z][A-Za-z0-9()[\]]*\]\d*)+(?:\^\{?\d*[+-]\}?|[+-])?)(?=$|[^A-Za-z0-9])/g;
  for (const match of text.matchAll(formulaPattern)) {
    if (chemicalFormulaToTex(match[2])) add(match.index + match[1].length, match.index + match[0].length);
  }

  spans.sort((a, b) => a.start - b.start || b.end - a.end);
  const merged = [];
  for (const span of spans) {
    const previous = merged[merged.length - 1];
    if (!previous || span.start >= previous.end) merged.push(span);
    else if (span.end > previous.end) previous.end = span.end;
  }
  return merged;
}

function splitImplicitMath(text) {
  const spans = implicitMathSpans(text);
  if (!spans.length) return [{ text }];
  const segments = [];
  let cursor = 0;
  for (const span of spans) {
    if (span.start > cursor) segments.push({ text: text.slice(cursor, span.start) });
    segments.push({ math: normalizeMathExpression(text.slice(span.start, span.end)), display: false });
    cursor = span.end;
  }
  if (cursor < text.length) segments.push({ text: text.slice(cursor) });
  return segments;
}

export function splitMathSegments(text) {
  const source = String(text || "");
  const segments = [];
  let cursor = 0;
  for (const match of source.matchAll(EXPLICIT_MATH)) {
    if (match.index > cursor) segments.push(...splitImplicitMath(source.slice(cursor, match.index)));
    const delimiter = match[0];
    const display = delimiter.startsWith("$$") || delimiter.startsWith("\\[");
    const math = delimiter.startsWith("$$") ? delimiter.slice(2, -2)
      : delimiter.startsWith("\\[") ? delimiter.slice(2, -2)
        : delimiter.startsWith("\\(") ? delimiter.slice(2, -2)
          : delimiter.slice(1, -1);
    segments.push({ math: normalizeMathExpression(math), display });
    cursor = match.index + delimiter.length;
  }
  if (cursor < source.length) segments.push(...splitImplicitMath(source.slice(cursor)));
  return segments.length ? segments : [{ text: source }];
}

export function validateMathContent(text) {
  for (const segment of splitMathSegments(text)) {
    if (segment.math === undefined) continue;
    katex.renderToString(segment.math, {
      strict: "ignore",
      throwOnError: true,
      trust: false,
    });
  }
}
