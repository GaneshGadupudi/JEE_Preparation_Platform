import { NextResponse } from "next/server";
import { getAdmin } from "@/lib/admin";
import {
  getDailyPracticeQuestion,
  saveDailyPracticeQuestion,
  setDailyPracticeStatus,
} from "@/lib/daily-practice-db";
import { getTaxonomy } from "@/lib/pyq-db";
import { normalizeQuestionHint } from "@/lib/question-hints.mjs";
import { getDatabaseErrorDetails } from "@/lib/db-errors.mjs";
import {
  ALLOWED_IMAGE_MIME_TYPES,
  MAX_IMAGE_SIZE_BYTES,
  deleteSolutionImage,
  saveSolutionImage,
} from "@/lib/solutions-storage";

function validQuestion(question) {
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

export async function PUT(request, { params }) {
  try {
    if (!(await getAdmin())) return NextResponse.json({ error: "Admin access required." }, { status: 403 });
    const id = Number((await params).id);
    let question;
    let imageFile = null;
    let clearSolutionImage = false;
    if (request.headers.get("content-type")?.includes("multipart/form-data")) {
      const formData = await request.formData();
      const questionValue = formData.get("question");
      try {
        question = JSON.parse(typeof questionValue === "string" ? questionValue : "");
      } catch {
        return NextResponse.json({ error: "Invalid question data." }, { status: 400 });
      }
      const uploaded = formData.get("solutionImage");
      if (uploaded !== null) {
        if (typeof uploaded === "string" || uploaded.size < 1) {
          return NextResponse.json({ error: "Choose an image file to upload." }, { status: 400 });
        }
        if (!ALLOWED_IMAGE_MIME_TYPES.includes(uploaded.type)) {
          return NextResponse.json({ error: "Upload a JPG, PNG, WEBP, GIF, HEIC, or HEIF image." }, { status: 400 });
        }
        if (uploaded.size > MAX_IMAGE_SIZE_BYTES) {
          return NextResponse.json({ error: "Solution photo exceeds the 15MB size limit." }, { status: 400 });
        }
        imageFile = uploaded;
      }
      clearSolutionImage = formData.get("clearSolutionImage") === "true";
    } else {
      ({ question } = await request.json());
    }
    if (!Number.isSafeInteger(id) || id < 1 || !question || typeof question !== "object") {
      return NextResponse.json({ error: "Invalid question." }, { status: 400 });
    }
    const errors = validQuestion(question);
    if (errors.length) return NextResponse.json({ error: "Fix the following before saving.", problems: errors }, { status: 422 });
    const taxonomy = await getTaxonomy({ includeStats: false, includeWeightages: false });
    const topicExists = taxonomy.some((subject) => subject.chapters.some((chapter) =>
      chapter.topics.some((topic) => topic.id === Number(question.topicId))));
    if (!topicExists) return NextResponse.json({ error: "Selected topic is not in the curriculum." }, { status: 400 });
    const existing = await getDailyPracticeQuestion(id);
    if (!existing) return NextResponse.json({ error: "Question not found." }, { status: 404 });

    let savedImage = null;
    try {
      if (imageFile) {
        try {
          savedImage = await saveSolutionImage(imageFile, `daily-practice-${id}`);
        } catch (error) {
          if (error.message?.startsWith("Invalid image") || error.message?.includes("exceeds the 15MB size limit")) {
            return NextResponse.json({ error: error.message }, { status: 400 });
          }
          throw error;
        }
      }
      await saveDailyPracticeQuestion(
        id,
        { ...question, topicId: Number(question.topicId), difficulty: Number(question.difficulty) },
        { solutionImage: savedImage, clearSolutionImage: clearSolutionImage && !savedImage },
      );
    } catch (error) {
      if (savedImage) await deleteSolutionImage(savedImage.fileName);
      throw error;
    }
    if (existing.solutionImageFileName && (savedImage || clearSolutionImage)) {
      await deleteSolutionImage(existing.solutionImageFileName);
    }
    return NextResponse.json({ ok: true, status: "PendingReview" });
  } catch (error) {
    console.error("Admin Daily Practice save failed:", error);
    const databaseError = getDatabaseErrorDetails(error);
    if (databaseError) {
      const { status, ...body } = databaseError;
      return NextResponse.json(body, { status });
    }
    return NextResponse.json({ error: error?.message || "Unable to save question." }, { status: 500 });
  }
}

export async function POST(request, { params }) {
  try {
    const admin = await getAdmin();
    if (!admin) return NextResponse.json({ error: "Admin access required." }, { status: 403 });
    const id = Number((await params).id);
    if (!Number.isSafeInteger(id) || id < 1) return NextResponse.json({ error: "Invalid question." }, { status: 400 });
    const { action, rejectionReason } = await request.json();
    const question = await getDailyPracticeQuestion(id);
    if (!question) return NextResponse.json({ error: "Question not found." }, { status: 404 });
    if (action === "approve") {
      if (question.status !== "PendingReview") return NextResponse.json({ error: "Only pending questions can be approved." }, { status: 409 });
      const problems = validQuestion(question);
      if (problems.length) return NextResponse.json({ error: "Fix these problems before approval.", problems }, { status: 422 });
      await setDailyPracticeStatus(id, "Approved", admin.id);
    } else if (action === "publish") {
      if (question.status !== "Approved") return NextResponse.json({ error: "Approve the question before publishing." }, { status: 409 });
      const problems = validQuestion(question);
      if (problems.length) return NextResponse.json({ error: "Fix these problems before publishing.", problems }, { status: 422 });
      await setDailyPracticeStatus(id, "Published", admin.id);
    } else if (action === "reject") {
      if (!["PendingReview", "Approved"].includes(question.status)) return NextResponse.json({ error: "Only un-published questions can be rejected." }, { status: 409 });
      await setDailyPracticeStatus(id, "Rejected", admin.id, String(rejectionReason || "").trim().slice(0, 500) || null);
    } else {
      return NextResponse.json({ error: "Unknown action." }, { status: 400 });
    }
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("Admin Daily Practice action failed:", error);
    const databaseError = getDatabaseErrorDetails(error);
    if (databaseError) {
      const { status, ...body } = databaseError;
      return NextResponse.json(body, { status });
    }
    return NextResponse.json({ error: error?.message || "Unable to update question." }, { status: 500 });
  }
}
