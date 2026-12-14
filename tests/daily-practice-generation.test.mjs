import assert from "node:assert/strict";
import test from "node:test";
import {
  GeneratedQuestionValidationError,
  QuestionGenerationValidationError,
  generateValidatedQuestionBatch,
  validateGeneratedQuestions,
} from "../lib/daily-practice-generation.mjs";

function validQuestion() {
  return {
    text: "Which principle explains this electrical circuit?",
    explanation: "Apply the conservation of charge at the junction.",
    hint: "Start by considering charge at the junction.",
    difficulty: 2,
    targetExam: "JEE Main",
    learningObjective: "Apply conservation of charge.",
    tags: ["circuits"],
    options: [
      { text: "Kirchhoff's current law", isCorrect: true, explanation: "Charge is conserved." },
      { text: "Ohm's law", isCorrect: false, explanation: "This relates voltage and current." },
      { text: "Faraday's law", isCorrect: false, explanation: "This describes induction." },
      { text: "Coulomb's law", isCorrect: false, explanation: "This describes electrostatic force." },
    ],
  };
}

test("validates and normalizes a complete generated question", () => {
  const [question] = validateGeneratedQuestions([validQuestion()], 1);

  assert.equal(question.text, "Which principle explains this electrical circuit?");
  assert.equal(question.options.filter((option) => option.isCorrect).length, 1);
  assert.equal(question.metadata.questionType, "MCQ");
  assert.deepEqual(question.metadata.tags, ["circuits"]);
});

test("rejects duplicate choices and a missing or ambiguous correct answer", () => {
  const duplicateOptions = validQuestion();
  duplicateOptions.options[3].text = "  ohm's   law ";
  assert.throws(
    () => validateGeneratedQuestions([duplicateOptions], 1),
    (error) => error instanceof GeneratedQuestionValidationError && /four distinct options/.test(error.message),
  );

  for (const correctCount of [0, 2]) {
    const invalidAnswer = validQuestion();
    invalidAnswer.options.forEach((option, index) => { option.isCorrect = index < correctCount; });
    assert.throws(
      () => validateGeneratedQuestions([invalidAnswer], 1),
      (error) => error instanceof GeneratedQuestionValidationError && /exactly one correct answer/.test(error.message),
    );
  }
});

test("rejects questions that duplicate existing topic content after normalization", () => {
  const duplicate = validQuestion();
  duplicate.text = "  WHICH PRINCIPLE explains this electrical   circuit? ";

  assert.throws(
    () => validateGeneratedQuestions([duplicate], 1, [validQuestion().text]),
    (error) => error instanceof GeneratedQuestionValidationError && /already exists/.test(error.message),
  );
});

test("retries malformed model content with validation feedback and returns only a valid batch", async () => {
  const calls = [];
  const invalid = validQuestion();
  invalid.options[3].text = "Kirchhoff's current law";

  const result = await generateValidatedQuestionBatch({
    count: 1,
    generate: async ({ attempt, feedback }) => {
      calls.push({ attempt, feedback });
      return { questions: attempt === 1 ? [invalid] : [validQuestion()], model: "test-model" };
    },
  });

  assert.equal(result.attempts, 2);
  assert.equal(result.model, "test-model");
  assert.equal(result.questions.length, 1);
  assert.equal(calls[0].feedback, "");
  assert.match(calls[1].feedback, /four distinct options/);
});

test("retries a question that duplicates existing topic content", async () => {
  let calls = 0;
  const result = await generateValidatedQuestionBatch({
    count: 1,
    existingQuestions: [validQuestion().text],
    generate: async ({ feedback }) => {
      calls += 1;
      if (calls === 2) assert.match(feedback, /already exists/);
      const question = validQuestion();
      if (calls === 2) question.text = "Which law relates electrical resistance to voltage and current?";
      return { questions: [question], model: "test-model" };
    },
  });

  assert.equal(calls, 2);
  assert.equal(result.questions.length, 1);
});

test("reports a useful validation failure after bounded retries when content remains invalid", async () => {
  const calls = [];
  const invalid = validQuestion();
  invalid.options[3].text = "Kirchhoff's current law";

  await assert.rejects(generateValidatedQuestionBatch({
    count: 1,
    generate: async () => {
      calls.push("generated");
      return { questions: [invalid], model: "test-model" };
    },
    maxAttempts: 2,
  }), (error) => {
    assert.ok(error instanceof QuestionGenerationValidationError);
    assert.match(error.message, /No questions were saved/);
    assert.match(error.technicalExplanation, /four distinct options/);
    assert.equal(error.attempts, 2);
    return true;
  });
  assert.equal(calls.length, 2);
});

test("retries malformed response parsing but does not retry provider failures", async () => {
  let calls = 0;
  const result = await generateValidatedQuestionBatch({
    count: 1,
    generate: async () => {
      calls += 1;
      if (calls === 1) throw new GeneratedQuestionValidationError("The AI returned malformed JSON.");
      return { questions: [validQuestion()], model: "test-model" };
    },
  });
  assert.equal(result.attempts, 2);

  calls = 0;
  await assert.rejects(generateValidatedQuestionBatch({
    count: 1,
    generate: async () => {
      calls += 1;
      throw new Error("Gemini is unavailable.");
    },
  }), /Gemini is unavailable/);
  assert.equal(calls, 1);
});
