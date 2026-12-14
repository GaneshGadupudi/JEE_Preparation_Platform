import { validateMathContent } from "./question-math.mjs";
import { normalizeQuestionHint } from "./question-hints.mjs";

export const MAX_DAILY_PRACTICE_GENERATION_ATTEMPTS = 2;

export class GeneratedQuestionValidationError extends Error {
  constructor(message, { retryable = true } = {}) {
    super(message);
    this.name = "GeneratedQuestionValidationError";
    this.retryable = retryable;
  }
}

export class QuestionGenerationValidationError extends Error {
  constructor(lastError, attempts) {
    super(`The AI could not produce a valid set of questions after ${attempts} attempts. No questions were saved. Please try again.`);
    this.name = "QuestionGenerationValidationError";
    this.technicalExplanation = lastError?.message || "The AI response did not match the required question format.";
    this.attempts = attempts;
    this.cause = lastError;
  }
}

export function normalizeGeneratedQuestionText(text) {
  return String(text ?? "").normalize("NFKC").toLowerCase().replace(/\s+/g, " ").trim();
}

export function validateGeneratedQuestions(value, count, existingQuestions = []) {
  if (!Array.isArray(value) || value.length !== count) {
    throw new GeneratedQuestionValidationError(`The AI returned an unexpected number of questions (expected ${count}).`);
  }

  const seenQuestions = new Set(existingQuestions.map(normalizeGeneratedQuestionText));
  return value.map((question, index) => {
    const text = String(question?.text || "").trim();
    const explanation = String(question?.explanation || "").trim();
    let hint;
    try {
      hint = normalizeQuestionHint(question?.hint);
    } catch (error) {
      throw new GeneratedQuestionValidationError(`Generated question ${index + 1} has an invalid hint: ${error.message}`);
    }

    if (text.length < 15 || text.length > 10000 || !explanation || explanation.length > 20000) {
      throw new GeneratedQuestionValidationError(`Generated question ${index + 1} has missing or invalid text/explanation.`);
    }

    const questionKey = normalizeGeneratedQuestionText(text);
    if (seenQuestions.has(questionKey)) {
      throw new GeneratedQuestionValidationError("The AI returned a question that already exists for this topic or is duplicated in this batch.");
    }
    seenQuestions.add(questionKey);

    if (!Array.isArray(question.options) || question.options.length !== 4) {
      throw new GeneratedQuestionValidationError(`Generated question ${index + 1} must have exactly four options.`);
    }

    const options = question.options.map((option) => ({
      text: String(option?.text || "").trim(),
      isCorrect: option?.isCorrect === true,
      explanation: String(option?.explanation || "").trim(),
    }));
    const distinctOptions = new Set(options.map((option) => option.text.toLowerCase().replace(/\s+/g, " ")));
    if (options.some((option) => !option.text || option.text.length > 5000) ||
      distinctOptions.size !== 4 ||
      options.filter((option) => option.isCorrect).length !== 1) {
      throw new GeneratedQuestionValidationError(`Generated question ${index + 1} must have four distinct options and exactly one correct answer.`);
    }

    const mathFields = [
      ["question", text],
      ["correct explanation", explanation],
      ["hint", hint],
      ...options.flatMap((option, optionIndex) => [
        [`option ${optionIndex + 1}`, option.text],
        [`option ${optionIndex + 1} explanation`, option.explanation],
      ]),
    ];
    for (const [field, content] of mathFields) {
      try {
        validateMathContent(content);
      } catch (error) {
        throw new GeneratedQuestionValidationError(`Generated question ${index + 1} has invalid math in its ${field}: ${error.message}`);
      }
    }

    const difficulty = Number(question.difficulty);
    if (![1, 2, 3].includes(difficulty)) {
      throw new GeneratedQuestionValidationError(`Generated question ${index + 1} has an invalid difficulty.`);
    }

    return {
      text,
      explanation,
      hint,
      options,
      difficulty,
      targetExam: ["JEE Main", "JEE Advanced"].includes(question.targetExam) ? question.targetExam : null,
      metadata: {
        questionType: "MCQ",
        learningObjective: String(question.learningObjective || "").slice(0, 500),
        tags: Array.isArray(question.tags) ? question.tags.map((tag) => String(tag).slice(0, 60)).slice(0, 10) : [],
      },
    };
  });
}

export async function generateValidatedQuestionBatch({
  count,
  generate,
  existingQuestions = [],
  maxAttempts = MAX_DAILY_PRACTICE_GENERATION_ATTEMPTS,
  onValidationError,
}) {
  let lastError;
  let attempts = 0;

  while (attempts < maxAttempts) {
    attempts += 1;
    try {
      const generated = await generate({ attempt: attempts, feedback: lastError?.message || "" });
      if (!generated || typeof generated !== "object") {
        throw new GeneratedQuestionValidationError("The AI returned an invalid response.");
      }
      const questions = validateGeneratedQuestions(generated.questions, count, existingQuestions);
      return { ...generated, questions, attempts };
    } catch (error) {
      if (!(error instanceof GeneratedQuestionValidationError)) throw error;
      lastError = error;
      onValidationError?.({ attempt: attempts, error });
      if (!error.retryable) break;
    }
  }

  throw new QuestionGenerationValidationError(lastError, attempts);
}
