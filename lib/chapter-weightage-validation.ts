export function parseExpectedQuestions(value, name) {
  if (value === null || (typeof value === "string" && value.trim() === "")) return null;
  if (typeof value !== "number" && typeof value !== "string") {
    throw new Error(`${name} must be a number or left blank.`);
  }
  const parsed = Number(typeof value === "string" ? value.trim() : value);
  if (!Number.isInteger(parsed) || parsed < 0 || parsed > 100) {
    throw new Error(`${name} must be a whole number between 0 and 100.`);
  }
  return parsed;
}
