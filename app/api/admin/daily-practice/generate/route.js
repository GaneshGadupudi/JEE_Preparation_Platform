import { NextResponse } from "next/server";
import { getAdmin } from "@/lib/admin";
import { createGeneratedQuestions } from "@/lib/daily-practice-db";
import { generateWithGeminiFallback, hasGeminiApiKey } from "@/lib/gemini-fallback.mjs";
import { getTopicContext } from "@/lib/pyq-db";
import { validateMathContent } from "@/lib/question-math.mjs";
import { normalizeQuestionHint } from "@/lib/question-hints.mjs";
import { getDatabaseErrorDetails } from "@/lib/db-errors.mjs";

const PROMPT_VERSION = "daily-practice-v1";
const MAX_GENERATION_COUNT = 10;

function validateGeneratedQuestions(value, count) {
  if (!Array.isArray(value) || value.length !== count) {
    throw new Error(`The AI returned an unexpected number of questions (expected ${count}).`);
  }
  const seen = new Set();
  return value.map((question, index) => {
    const text = String(question?.text || "").trim();
    const explanation = String(question?.explanation || "").trim();
    const hint = normalizeQuestionHint(question?.hint);
    if (text.length < 15 || text.length > 10000 || !explanation || explanation.length > 20000) {
      throw new Error(`Generated question ${index + 1} has missing or invalid text/explanation.`);
    }
    const key = text.toLowerCase().replace(/\s+/g, " ");
    if (seen.has(key)) throw new Error("The AI returned duplicate questions. Please retry generation.");
    seen.add(key);
    if (!Array.isArray(question.options) || question.options.length !== 4) {
      throw new Error(`Generated question ${index + 1} must have exactly four options.`);
    }
    const options = question.options.map((option) => ({
      text: String(option?.text || "").trim(),
      isCorrect: option?.isCorrect === true,
      explanation: String(option?.explanation || "").trim(),
    }));
    if (options.some((option) => !option.text || option.text.length > 5000) ||
      new Set(options.map((option) => option.text.toLowerCase())).size !== 4 ||
      options.filter((option) => option.isCorrect).length !== 1) {
      throw new Error(`Generated question ${index + 1} must have four distinct options and exactly one correct answer.`);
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
        throw new Error(`Generated question ${index + 1} has invalid math in its ${field}: ${error.message}`);
      }
    }
    const difficulty = Number(question.difficulty);
    if (![1, 2, 3].includes(difficulty)) {
      throw new Error(`Generated question ${index + 1} has an invalid difficulty.`);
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

export async function POST(request) {
  const startedAt = Date.now();
  let phase = "admin authorization";
  try {
    if (!(await getAdmin())) return NextResponse.json({ error: "Admin access required." }, { status: 403 });
    if (!hasGeminiApiKey()) {
      return NextResponse.json({ error: "AI generation is unavailable: GEMINI_API_KEY is not configured on the server." }, { status: 503 });
    }
    phase = "request validation";
    const body = await request.json();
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

    const difficultyRequest = [1, 2, 3].includes(Number(body.difficulty))
      ? `Use difficulty ${Number(body.difficulty)} for every question (1=Easy, 2=Medium, 3=Hard).`
      : "Choose a sensible difficulty from 1=Easy, 2=Medium, 3=Hard for each question.";
    phase = "AI generation";
    const generationStartedAt = Date.now();
    const { response, model } = await generateWithGeminiFallback({
      operation: "Daily Practice question generation",
      request: {
        contents: [{
          role: "user",
          parts: [{ text: `Create exactly ${count} original JEE practice questions in valid JSON.
Curriculum: ${topicContext.subject.name} > ${topicContext.chapter.name} > ${topicContext.topic.name}${subtopic ? ` > ${subtopic}` : ""}.
Target exam: ${["JEE Main", "JEE Advanced"].includes(body.targetExam) ? body.targetExam : "JEE Main"}.
${difficultyRequest}
Each question must have a single unambiguous correct answer, exactly four distinct options, a concise worked explanation of at most four steps, and a relevant hint of 1-2 sentences. A hint should guide the student's first reasoning step without revealing the answer, naming the correct option, or repeating the explanation. For chemistry, use valid atom-by-atom formula notation with one subscript per atom (for example C_{2}H_{5}); never combine multiple atoms in one subscript (C_{2H}_{5}), and preserve element capitalization (Al, not AI). Avoid copying known exam/publisher question wording. Give each option a one-sentence explanation.
Return a JSON object with a "questions" array. Each item must have: text, options (array of exactly four objects with text, isCorrect boolean, explanation), explanation, hint, difficulty (1, 2, or 3), targetExam ("JEE Main" or "JEE Advanced"), learningObjective, tags (string array). Do not include markdown or extra fields.` }],
        }],
        config: {
          responseMimeType: "application/json",
          temperature: 0.7,
          maxOutputTokens: count * 2200,
          thinkingConfig: { thinkingLevel: "low" },
          responseJsonSchema: {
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
          },
        },
      },
    });
    const generationMs = Date.now() - generationStartedAt;
    const raw = response.text?.trim();
    const finishReason = response.candidates?.[0]?.finishReason;
    if (!raw) {
      console.error("Daily Practice AI returned an empty response.", { model, finishReason });
      return NextResponse.json({
        error: finishReason === "MAX_TOKENS"
          ? "The AI response was cut off before all questions were complete. Try generating fewer questions."
          : "The AI returned an empty response. Please retry generation.",
      }, { status: 502 });
    }
    let parsed;
    phase = "AI response validation";
    try {
      parsed = JSON.parse(raw);
    } catch (error) {
      console.error("Daily Practice AI returned invalid JSON.", {
        model,
        finishReason,
        responseLength: raw.length,
        parseError: error.message,
      });
      return NextResponse.json({
        error: finishReason === "MAX_TOKENS"
          ? "The AI response was cut off before all questions were complete. Try generating fewer questions."
          : "The AI returned malformed JSON and the questions could not be saved. Please retry generation.",
      }, { status: 502 });
    }
    const questions = validateGeneratedQuestions(parsed.questions, count);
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
