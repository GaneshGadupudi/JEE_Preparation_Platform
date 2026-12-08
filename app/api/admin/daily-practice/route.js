import { NextResponse } from "next/server";
import { getAdmin } from "@/lib/admin";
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
  if (error?.databaseOperation) {
    body.technicalExplanation = `${body.technicalExplanation} Failed during the "${error.databaseOperation}" operation.`;
  }
  return NextResponse.json(body, { status });
}

export async function GET(request) {
  try {
    if (!(await getAdmin())) return NextResponse.json({ error: "Admin access required." }, { status: 403 });
    const params = new URL(request.url).searchParams;
    const status = params.get("status") || "PendingReview";
    if (!STATUSES.includes(status)) return NextResponse.json({ error: "Unknown question status." }, { status: 400 });
    const timed = async (operation, query) => {
      const startedAt = Date.now();
      try {
        return await query();
      } catch (error) {
        console.error("Daily Practice admin query failed.", {
          operation,
          durationMs: Date.now() - startedAt,
          code: error?.code,
          message: error?.message,
        });
        const contextualError = new Error(error?.message || "Daily Practice database query failed.", { cause: error });
        contextualError.databaseOperation = operation;
        throw contextualError;
      } finally {
        console.info("Daily Practice admin query finished.", { operation, durationMs: Date.now() - startedAt });
      }
    };
    const [{ total, questions }, counts, taxonomy, subtopics] = await Promise.all([
      timed("questions", () => listDailyPracticeQuestions({ status, page: Number(params.get("page")) || 1, pageSize: 50 })),
      timed("status counts", getDailyPracticeCounts),
      timed("taxonomy", () => getTaxonomy({ includeStats: false, includeWeightages: false })),
      timed("subtopics", getDailyPracticeSubtopics),
    ]);
    return NextResponse.json({ total, questions, counts, taxonomy, subtopics });
  } catch (error) {
    console.error("Admin Daily Practice list failed:", error);
    return databaseErrorResponse(error) ||
      NextResponse.json({ error: "Unable to load Daily Practice questions." }, { status: 500 });
  }
}

export async function POST(request) {
  try {
    const admin = await getAdmin();
    if (!admin) return NextResponse.json({ error: "Admin access required." }, { status: 403 });
    const { action } = await request.json();
    if (action !== "publish-approved") {
      return NextResponse.json({ error: "Unknown action." }, { status: 400 });
    }
    const result = await publishAllApprovedDailyPracticeQuestions(admin.id);
    if (result.missingHintCount) {
      return NextResponse.json({
        error: "Add a valid pre-generated hint to each approved question before publishing.",
        missingHintCount: result.missingHintCount,
      }, { status: 422 });
    }
    return NextResponse.json({ ok: true, publishedCount: result.publishedCount });
  } catch (error) {
    console.error("Admin bulk Daily Practice publish failed:", error);
    return databaseErrorResponse(error) ||
      NextResponse.json({ error: error?.message || "Unable to publish approved questions." }, { status: 500 });
  }
}
