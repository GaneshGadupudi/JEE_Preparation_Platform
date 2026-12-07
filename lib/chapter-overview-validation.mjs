function stringList(value, field, minimum, maximum) {
  if (!Array.isArray(value)) throw new Error(`Overview ${field} must be an array.`);
  const items = value.map((item) => (typeof item === "string" ? item.trim() : ""));
  if (items.length < minimum || items.length > maximum || items.some((item) => !item)) {
    throw new Error(`Overview ${field} must contain ${minimum} to ${maximum} non-empty strings.`);
  }
  return items;
}

export function validateChapterOverview(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("Overview content must be a JSON object.");
  }

  const overview = typeof value.overview === "string" ? value.overview.trim() : "";
  if (!overview) throw new Error("Overview summary must be a non-empty string.");

  if (!Array.isArray(value.formulas) || value.formulas.length > 10) {
    throw new Error("Overview formulas must be an array of at most 10 entries.");
  }
  const formulas = value.formulas.map((formula) => ({
    name: typeof formula?.name === "string" ? formula.name.trim() : "",
    expression: typeof formula?.expression === "string" ? formula.expression.trim() : "",
  }));
  if (formulas.some((formula) => !formula.name || !formula.expression)) {
    throw new Error("Each overview formula needs a name and expression.");
  }

  return {
    overview,
    concepts: stringList(value.concepts, "concepts", 3, 10),
    formulas,
    keyPoints: stringList(value.keyPoints, "key points", 3, 10),
  };
}
