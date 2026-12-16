import { NextResponse } from "next/server";
import { getMentorQuestionAccess } from "@/lib/mentor-question-access";
import {
  getDailyPracticeCounts,
  getDailyPracticeSubtopics,
  listDailyPracticeQuestions,
  publishAllApprovedDailyPracticeQuestions,
} from "@/lib/daily-practice-db";
import { getTaxonomy } from "@/lib/pyq-db";
import { getDatabaseErrorDetails } from "@/lib/db-errors.mjs";

const STATUSES = ["PendingReview", "Approved", "Published", "Rejected"];

function databaseErrorResponse(error) {
  const details = getDatabaseErrorDetails(error);
  if (!details) return null;
  const { status, ...body } = details;
  return NextResponse.json(body, { status });
}

async function getAccessResponse() {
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

export async function GET(request) {
  try {
    const { access, response } = await getAccessResponse();
    if (response) return response;
    const params = new URL(request.url).searchParams;
    const status = params.get("status") || "PendingReview";
    if (!STATUSES.includes(status)) return NextResponse.json({ error: "Unknown question status." }, { status: 400 });
    const page = Math.max(1, Number(params.get("page")) || 1);
    const [listed, counts, taxonomy, subtopics] = await Promise.all([
      listDailyPracticeQuestions({ status, subjectId: access.subjectId, page, pageSize: 50 }),
      getDailyPracticeCounts(access.subjectId),
      getTaxonomy({ includeStats: false, includeWeightages: false }),
      getDailyPracticeSubtopics(access.subjectId),
    ]);
    return NextResponse.json({
      ...listed,
      counts,
      taxonomy: taxonomy.filter((subject) => subject.id === access.subjectId),
      subtopics,
      subject: access.subjectName,
    });
  } catch (error) {
    console.error("Mentor Daily Practice list failed:", error);
    return databaseErrorResponse(error) ||
      NextResponse.json({ error: "Unable to load questions for your assigned subject." }, { status: 500 });
  }
}

export async function POST(request) {
  try {
    const { access, response } = await getAccessResponse();
    if (response) return response;
    let body;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: "The request body must be valid JSON." }, { status: 400 });
    }
    if (body?.action !== "publish-approved") {
      return NextResponse.json({ error: "Unknown action." }, { status: 400 });
    }
    const result = await publishAllApprovedDailyPracticeQuestions(access.mentorId, access.subjectId);
    if (result.missingHintCount) {
      return NextResponse.json({
        error: "Add a valid pre-generated hint to each approved question before publishing.",
        missingHintCount: result.missingHintCount,
      }, { status: 422 });
    }
    return NextResponse.json({ ok: true, publishedCount: result.publishedCount });
  } catch (error) {
    console.error("Mentor Daily Practice publish failed:", error);
    return databaseErrorResponse(error) ||
      NextResponse.json({ error: error?.message || "Unable to publish approved questions." }, { status: 500 });
  }
}
