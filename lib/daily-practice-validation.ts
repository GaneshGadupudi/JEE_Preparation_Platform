import { normalizeQuestionHint } from "@/lib/question-hints.mjs";

export function validDailyPracticeQuestion(question) {
  const errors = [];
  if (!Number.isInteger(Number(question.topicId)) || Number(question.topicId) < 1) errors.push("Select a topic.");
  if (typeof question.text !== "string" || question.text.trim().length < 15) errors.push("Question text is too short.");
  if (typeof question.explanation !== "string" || question.explanation.trim().length < 5) errors.push("Add a detailed correct-answer explanation.");
  try {
    normalizeQuestionHint(question.hint);
  } catch (error) {
    errors.push(error.message);
  }
  if (String(question.subtopic || "").trim().length > 150) errors.push("Subtopic must be 150 characters or fewer.");
  if (![1, 2, 3].includes(Number(question.difficulty))) errors.push("Select a difficulty.");
  if (question.targetExam && !["JEE Main", "JEE Advanced"].includes(question.targetExam)) errors.push("Select a valid target exam.");
  if (!Array.isArray(question.options) || question.options.length !== 4) errors.push("Provide exactly four options.");
  else {
    if (question.options.some((option) => !option || typeof option.text !== "string" || !option.text.trim())) errors.push("All four options need text.");
    if (new Set(question.options.map((option) => String(option?.text || "").trim().toLowerCase())).size !== 4) errors.push("Options must be distinct.");
    if (question.options.filter((option) => option?.isCorrect === true).length !== 1) errors.push("Select exactly one correct option.");
    if (question.options.some((option) => option?.explanation != null && typeof option.explanation !== "string")) errors.push("Option explanations must be text.");
  }
  return errors;
}
