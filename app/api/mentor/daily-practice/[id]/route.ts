import { NextResponse } from "next/server";
import { getMentorQuestionAccess } from "@/lib/mentor-question-access";
import {
  getDailyPracticeQuestion,
  saveDailyPracticeQuestion,
  setDailyPracticeStatus,
} from "@/lib/daily-practice-db";
import { getTopicContext } from "@/lib/pyq-db";
import { validDailyPracticeQuestion } from "@/lib/daily-practice-validation";
import { getDatabaseErrorDetails } from "@/lib/db-errors.mjs";
import {
  ALLOWED_IMAGE_MIME_TYPES,
  MAX_IMAGE_SIZE_BYTES,
  deleteSolutionImage,
  saveSolutionImage,
} from "@/lib/solutions-storage";

async function getMentorAccess() {
  const access = await getMentorQuestionAccess();
  if (!access) return { response: NextResponse.json({ error: "Mentor access required." }, { status: 403 }) };
  if (!access.subjectId) {
    return {
      response: NextResponse.json(
        { error: "Your approved mentor profile must have exactly one supported subject assigned." },
        { status: 403 },
      ),
    };
  }
  return { access };
}

function databaseErrorResponse(error) {
  const databaseError = getDatabaseErrorDetails(error);
  if (!databaseError) return null;
  const { status, ...body } = databaseError;
  return NextResponse.json(body, { status });
}

export async function PUT(request, { params }) {
  let savedImage = null;
  let questionSaved = false;
  try {
    const { access, response } = await getMentorAccess();
    if (response) return response;
    const id = Number((await params).id);
    if (!Number.isSafeInteger(id) || id < 1) return NextResponse.json({ error: "Invalid question." }, { status: 400 });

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

    if (!Number.isSafeInteger(id) || !question || typeof question !== "object") {
      return NextResponse.json({ error: "Invalid question." }, { status: 400 });
    }
    const errors = validDailyPracticeQuestion(question);
    if (errors.length) return NextResponse.json({ error: "Fix the following before saving.", problems: errors }, { status: 422 });

    const existing = await getDailyPracticeQuestion(id, { subjectId: access.subjectId });
    if (!existing) return NextResponse.json({ error: "Question not found for your assigned subject." }, { status: 404 });
    const targetTopic = await getTopicContext(Number(question.topicId));
    if (!targetTopic) return NextResponse.json({ error: "Selected topic is not in the curriculum." }, { status: 400 });
    if (targetTopic.subject.id !== access.subjectId) {
      return NextResponse.json({ error: "You can only move questions within your assigned subject." }, { status: 403 });
    }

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
      {
        solutionImage: savedImage,
        clearSolutionImage: clearSolutionImage && !savedImage,
        subjectId: access.subjectId,
      },
    );
    questionSaved = true;
    if (existing.solutionImageFileName && (savedImage || clearSolutionImage)) {
      await deleteSolutionImage(existing.solutionImageFileName);
    }
    return NextResponse.json({ ok: true, status: "PendingReview" });
  } catch (error) {
    if (savedImage && !questionSaved) await deleteSolutionImage(savedImage.fileName);
    console.error("Mentor Daily Practice save failed:", error);
    return databaseErrorResponse(error) ||
      NextResponse.json({ error: error?.message || "Unable to save question." }, { status: 500 });
  }
}

export async function POST(request, { params }) {
  try {
    const { access, response } = await getMentorAccess();
    if (response) return response;
    const id = Number((await params).id);
    if (!Number.isSafeInteger(id) || id < 1) return NextResponse.json({ error: "Invalid question." }, { status: 400 });
    let body;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: "The request body must be valid JSON." }, { status: 400 });
    }
    const { action, rejectionReason } = body || {};
    const question = await getDailyPracticeQuestion(id, { subjectId: access.subjectId });
    if (!question) return NextResponse.json({ error: "Question not found for your assigned subject." }, { status: 404 });
    if (action === "approve") {
      if (question.status !== "PendingReview") return NextResponse.json({ error: "Only pending questions can be approved." }, { status: 409 });
      const problems = validDailyPracticeQuestion(question);
      if (problems.length) return NextResponse.json({ error: "Fix these problems before approval.", problems }, { status: 422 });
      const updated = await setDailyPracticeStatus(id, "Approved", access.mentorId, null, access.subjectId);
      if (!updated) return NextResponse.json({ error: "Question not found for your assigned subject." }, { status: 404 });
    } else if (action === "publish") {
      if (question.status !== "Approved") return NextResponse.json({ error: "Approve the question before publishing." }, { status: 409 });
      const problems = validDailyPracticeQuestion(question);
      if (problems.length) return NextResponse.json({ error: "Fix these problems before publishing.", problems }, { status: 422 });
      const updated = await setDailyPracticeStatus(id, "Published", access.mentorId, null, access.subjectId);
      if (!updated) return NextResponse.json({ error: "Question not found for your assigned subject." }, { status: 404 });
    } else if (action === "reject") {
      if (!["PendingReview", "Approved"].includes(question.status)) {
        return NextResponse.json({ error: "Only unpublished questions can be rejected." }, { status: 409 });
      }
      const updated = await setDailyPracticeStatus(
        id,
        "Rejected",
        access.mentorId,
        String(rejectionReason || "").trim().slice(0, 500) || null,
        access.subjectId,
      );
      if (!updated) return NextResponse.json({ error: "Question not found for your assigned subject." }, { status: 404 });
    } else {
      return NextResponse.json({ error: "Unknown action." }, { status: 400 });
    }
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("Mentor Daily Practice action failed:", error);
    return databaseErrorResponse(error) ||
      NextResponse.json({ error: error?.message || "Unable to update question." }, { status: 500 });
  }
}
