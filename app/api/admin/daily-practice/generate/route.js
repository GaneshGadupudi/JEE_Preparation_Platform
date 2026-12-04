import { GoogleGenAI } from "@google/genai";
import { NextResponse } from "next/server";
import { getAdmin } from "@/lib/admin";
import { createGeneratedQuestions } from "@/lib/daily-practice-db";
import { getTaxonomy } from "@/lib/pyq-db";
import { validateMathContent } from "@/lib/question-math.mjs";

const MODEL = process.env.GEMINI_MODEL || "gemini-3.6-flash";
const PROMPT_VERSION = "daily-practice-v1";
const MAX_GENERATION_COUNT = 10;

function findTopic(taxonomy, topicId) {
  for (const subject of taxonomy) {
    for (const chapter of subject.chapters) {
      const topic = chapter.topics.find((entry) => entry.id === topicId);
      if (topic) return { subject, chapter, topic };
    }
  }
  return null;
}

function validateGeneratedQuestions(value, count) {
  if (!Array.isArray(value) || value.length !== count) {
    throw new Error(`The AI returned an unexpected number of questions (expected ${count}).`);
  }
  const seen = new Set();
  return value.map((question, index) => {
    const text = String(question?.text || "").trim();
    const explanation = String(question?.explanation || "").trim();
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
  try {
    if (!(await getAdmin())) return NextResponse.json({ error: "Admin access required." }, { status: 403 });
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey || apiKey === "your_google_ai_studio_key_here") {
      return NextResponse.json({ error: "AI generation is unavailable: GEMINI_API_KEY is not configured on the server." }, { status: 503 });
    }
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
    const topicContext = findTopic(await getTaxonomy(), topicId);
    if (!topicContext) return NextResponse.json({ error: "The selected topic was not found." }, { status: 400 });

    const difficultyRequest = [1, 2, 3].includes(Number(body.difficulty))
      ? `Use difficulty ${Number(body.difficulty)} for every question (1=Easy, 2=Medium, 3=Hard).`
      : "Choose a sensible difficulty from 1=Easy, 2=Medium, 3=Hard for each question.";
    const client = new GoogleGenAI({ apiKey });
    const response = await client.models.generateContent({
      model: MODEL,
      contents: [{
        role: "user",
        parts: [{ text: `Create exactly ${count} original JEE practice questions in valid JSON.
Curriculum: ${topicContext.subject.name} > ${topicContext.chapter.name} > ${topicContext.topic.name}${subtopic ? ` > ${subtopic}` : ""}.
Target exam: ${["JEE Main", "JEE Advanced"].includes(body.targetExam) ? body.targetExam : "JEE Main"}.
${difficultyRequest}
Each question must have a single unambiguous correct answer, exactly four distinct options, and an accurate step-by-step explanation. Avoid copying known exam/publisher question wording. Provide a short explanation for each option (why the correct choice is right and why each distractor is wrong).
Return a JSON object with a "questions" array. Each item must have: text, options (array of exactly four objects with text, isCorrect boolean, explanation), explanation, difficulty (1, 2, or 3), targetExam ("JEE Main" or "JEE Advanced"), learningObjective, tags (string array). Do not include markdown or extra fields.` }],
      }],
      config: {
        responseMimeType: "application/json",
        temperature: 0.7,
      },
    });
    const raw = response.text?.trim();
    if (!raw) return NextResponse.json({ error: "The AI returned an empty response. Please retry." }, { status: 502 });
    let parsed;
    try {
      parsed = JSON.parse(raw);
    } catch {
      console.error("Daily Practice AI returned invalid JSON.");
      return NextResponse.json({ error: "The AI response could not be validated. Please retry generation." }, { status: 502 });
    }
    const questions = validateGeneratedQuestions(parsed.questions, count);
    const generationBatchId = crypto.randomUUID();
    const ids = await createGeneratedQuestions({
      questions,
      topicId,
      subtopic,
      generationBatchId,
      aiModel: MODEL,
      promptVersion: PROMPT_VERSION,
    });
    return NextResponse.json({ generated: ids.length, ids, generationBatchId });
  } catch (error) {
    console.error("Daily Practice question generation failed:", {
      status: error?.status,
      code: error?.code,
      message: error?.message,
    });
    return NextResponse.json({ error: error?.message || "Unable to generate questions." }, { status: 502 });
  }
}
