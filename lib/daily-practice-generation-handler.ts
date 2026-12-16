import { NextResponse } from "next/server";
import { createGeneratedQuestions, getDailyPracticeQuestionTexts } from "@/lib/daily-practice-db";
import { generateWithGeminiFallback, hasGeminiApiKey } from "@/lib/gemini-fallback.mjs";
import { getTopicContext } from "@/lib/pyq-db";
import { getDatabaseErrorDetails } from "@/lib/db-errors.mjs";
import {
  GeneratedQuestionValidationError,
  QuestionGenerationValidationError,
  generateValidatedQuestionBatch,
} from "@/lib/daily-practice-generation.mjs";

const PROMPT_VERSION = "daily-practice-v1";
const MAX_GENERATION_COUNT = 10;

export async function handleDailyPracticeGeneration(request, getActor, actorName) {
  const startedAt = Date.now();
  let phase = `${actorName.toLowerCase()} authorization`;
  try {
    const actor = await getActor();
    if (!actor) return NextResponse.json({ error: `${actorName} access required.` }, { status: 403 });
    if (actorName === "Mentor" && !actor.subjectId) {
      return NextResponse.json({ error: "Your approved mentor profile must have exactly one supported subject assigned." }, { status: 403 });
    }
    if (!hasGeminiApiKey()) {
      return NextResponse.json({ error: "AI generation is unavailable: GEMINI_API_KEY is not configured on the server." }, { status: 503 });
    }
    phase = "request validation";
    let body;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: "The request body must be valid JSON." }, { status: 400 });
    }
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return NextResponse.json({ error: "The request body must be a JSON object." }, { status: 400 });
    }
    const topicId = Number(body.topicId);
    const count = typeof body.count === "number"
      ? body.count
      : typeof body.count === "string" && /^\d+$/.test(body.count) ? Number(body.count) : NaN;
    const subtopic = String(body.subtopic || "").trim();
    if (!Number.isInteger(topicId) || topicId < 1) return NextResponse.json({ error: "Select a valid topic." }, { status: 400 });
    if (!Number.isSafeInteger(count) || count < 1 || count > MAX_GENERATION_COUNT) {
      return NextResponse.json({ error: `Enter a positive whole number between 1 and ${MAX_GENERATION_COUNT}.` }, { status: 400 });
    }
    if (subtopic.length > 150) return NextResponse.json({ error: "Subtopic must be 150 characters or fewer." }, { status: 400 });
    phase = "topic lookup";
    const topicLookupStartedAt = Date.now();
    const topicContext = await getTopicContext(topicId);
    const topicLookupMs = Date.now() - topicLookupStartedAt;
    if (!topicContext) return NextResponse.json({ error: "The selected topic was not found." }, { status: 400 });
    if (actor.subjectId && topicContext.subject.id !== actor.subjectId) {
      return NextResponse.json({ error: "You can only generate questions for your assigned subject." }, { status: 403 });
    }
    phase = "existing question lookup";
    const existingQuestions = await getDailyPracticeQuestionTexts(topicId);

    const difficultyRequest = [1, 2, 3].includes(Number(body.difficulty))
      ? `Use difficulty ${Number(body.difficulty)} for every question (1=Easy, 2=Medium, 3=Hard).`
      : "Choose a sensible difficulty from 1=Easy, 2=Medium, 3=Hard for each question.";
    phase = "AI generation";
    const generationStartedAt = Date.now();
    const responseJsonSchema = {
      type: "object",
      properties: {
        questions: {
          type: "array",
          minItems: count,
          maxItems: count,
          items: {
            type: "object",
            properties: {
              text: { type: "string" },
              options: {
                type: "array",
                minItems: 4,
                maxItems: 4,
                items: {
                  type: "object",
                  properties: {
                    text: { type: "string" },
                    isCorrect: { type: "boolean" },
                    explanation: { type: "string" },
                  },
                  required: ["text", "isCorrect", "explanation"],
                  additionalProperties: false,
                },
              },
              explanation: { type: "string" },
              hint: { type: "string" },
              difficulty: { type: "integer", enum: [1, 2, 3] },
              targetExam: { type: "string", enum: ["JEE Main", "JEE Advanced"] },
              learningObjective: { type: "string" },
              tags: { type: "array", items: { type: "string" } },
            },
            required: ["text", "options", "explanation", "hint", "difficulty", "targetExam", "learningObjective", "tags"],
            additionalProperties: false,
          },
        },
      },
      required: ["questions"],
      additionalProperties: false,
    };
    const generatedBatch = await generateValidatedQuestionBatch({
      count,
      existingQuestions,
      generate: async ({ attempt, feedback }) => {
        phase = "AI generation";
        const { response, model } = await generateWithGeminiFallback({
          operation: "Daily Practice question generation",
          request: {
            contents: [{
              role: "user",
              parts: [{ text: `Create exactly ${count} original JEE practice questions in valid JSON. Questions must be distinct from each other and must not repeat questions already generated for this topic.
Curriculum: ${topicContext.subject.name} > ${topicContext.chapter.name} > ${topicContext.topic.name}${subtopic ? ` > ${subtopic}` : ""}.
Target exam: ${["JEE Main", "JEE Advanced"].includes(body.targetExam) ? body.targetExam : "JEE Main"}.
${difficultyRequest}
Each question must have a single unambiguous correct answer, exactly four distinct options, a concise worked explanation of at most four steps, and a relevant hint of 1-2 sentences. Before returning, verify that each question has four non-empty option texts that remain distinct after trimming and case normalization, and exactly one option with isCorrect set to the boolean true. A hint should guide the student's first reasoning step without revealing the answer, naming the correct option, or repeating the explanation. For chemistry, use valid atom-by-atom formula notation with one subscript per atom (for example C_{2}H_{5}); never combine multiple atoms in one subscript (C_{2H}_{5}), and preserve element capitalization (Al, not AI). Avoid copying known exam/publisher question wording. Give each option a one-sentence explanation.
${feedback ? `A previous attempt failed validation: ${feedback}. Correct the issue and verify every question before returning a complete replacement set.` : ""}
Return a JSON object with a "questions" array. Each item must have: text, options (array of exactly four objects with text, isCorrect boolean, explanation), explanation, hint, difficulty (1, 2, or 3), targetExam ("JEE Main" or "JEE Advanced"), learningObjective, tags (string array). Do not include markdown or extra fields.` }],
            }],
            config: {
              responseMimeType: "application/json",
              temperature: 0.7,
              maxOutputTokens: count * 2200,
              thinkingConfig: { thinkingLevel: "low" },
              responseJsonSchema,
            },
          },
        });
        const raw = response.text?.trim();
        const finishReason = response.candidates?.[0]?.finishReason;
        phase = "AI response validation";
        if (!raw) {
          console.error("Daily Practice AI returned an empty response.", { model, finishReason, attempt });
          throw new GeneratedQuestionValidationError(
            finishReason === "MAX_TOKENS"
              ? "The AI response was cut off before all questions were complete. Try generating fewer questions."
              : "The AI returned an empty response.",
            { retryable: finishReason !== "MAX_TOKENS" },
          );
        }
        try {
          const parsed = JSON.parse(raw);
          return { questions: parsed?.questions, model };
        } catch (error) {
          console.error("Daily Practice AI returned invalid JSON.", {
            model,
            finishReason,
            responseLength: raw.length,
            parseError: error.message,
            attempt,
          });
          throw new GeneratedQuestionValidationError(
            finishReason === "MAX_TOKENS"
              ? "The AI response was cut off before all questions were complete. Try generating fewer questions."
              : "The AI returned malformed JSON.",
            { retryable: finishReason !== "MAX_TOKENS" },
          );
        }
      },
      onValidationError: ({ attempt, error }) => {
        console.warn("Daily Practice AI response failed validation.", { attempt, count, message: error.message });
      },
    });
    const { questions, model, attempts } = generatedBatch;
    const generationMs = Date.now() - generationStartedAt;
    const generationBatchId = crypto.randomUUID();
    phase = "database persistence";
    const persistenceStartedAt = Date.now();
    const ids = await createGeneratedQuestions({
      questions,
      topicId,
      subtopic,
      generationBatchId,
      aiModel: model,
      promptVersion: PROMPT_VERSION,
    });
    console.info("Daily Practice generation completed.", {
      count: ids.length,
      model,
      generationAttempts: attempts,
      topicLookupMs,
      generationMs,
      persistenceMs: Date.now() - persistenceStartedAt,
      totalMs: Date.now() - startedAt,
    });
    return NextResponse.json({ generated: ids.length, ids, generationBatchId });
  } catch (error) {
    console.error("Daily Practice question generation failed:", {
      status: error?.status,
      code: error?.code,
      message: error?.message,
      phase,
      attemptedModels: error?.attemptedModels,
    });
    if (error instanceof QuestionGenerationValidationError) {
      return NextResponse.json({
        error: error.message,
        technicalExplanation: error.technicalExplanation,
      }, { status: 502 });
    }
    if (error?.code === "DAILY_PRACTICE_DUPLICATE_QUESTION") {
      return NextResponse.json({ error: error.message }, { status: 409 });
    }
    const databaseError = getDatabaseErrorDetails(error);
    if (databaseError) {
      const { status, ...body } = databaseError;
      body.technicalExplanation = `${body.technicalExplanation} The failure occurred during the "${phase}" phase of question generation.`;
      if (error?.dailyPracticeOperation) {
        body.technicalExplanation += ` Database operation: ${error.dailyPracticeOperation}.`;
      }
      return NextResponse.json(body, { status });
    }
    const status = [429, 503].includes(Number(error?.status)) ? Number(error.status) : 502;
    return NextResponse.json({ error: error?.message || "Unable to generate questions." }, { status });
  }
}
