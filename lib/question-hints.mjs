export const MAX_QUESTION_HINT_LENGTH = 1200;

export function normalizeQuestionHint(value) {
  const hint = typeof value === "string" ? value.trim() : "";
  if (hint.length < 10) throw new Error("A question hint must contain at least 10 characters.");
  if (hint.length > MAX_QUESTION_HINT_LENGTH) {
    throw new Error(`A question hint must be ${MAX_QUESTION_HINT_LENGTH} characters or fewer.`);
  }
  return hint;
}
