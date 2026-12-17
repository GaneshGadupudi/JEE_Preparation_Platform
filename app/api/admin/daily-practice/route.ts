import { NextResponse } from "next/server";
import { getAdmin } from "@/lib/admin";
import {
  getDailyPracticeCounts,
  getDailyPracticeSubtopics,
  deletePublishedDailyPracticeQuestions,
  listDailyPracticeQuestions,
  publishAllApprovedDailyPracticeQuestions,
} from "@/lib/daily-practice-db";
import { getTaxonomy } from "@/lib/pyq-db";
import { getDatabaseErrorDetails } from "@/lib/db-errors.mjs";
import { deleteSolutionImage } from "@/lib/solutions-storage";

const STATUSES = ["PendingReview", "Approved", "Published", "Rejected"];

function isQuestionIdList(value: unknown): value is number[] {
  return Array.isArray(value) && value.length >= 1 && value.length <= 50 &&
    value.every((id: unknown) => typeof id === "number" && Number.isSafeInteger(id) && id > 0);
}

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
    const rawChapterId = params.get("chapterId");
    const chapterId = rawChapterId === null ? undefined : Number(rawChapterId);
    if (chapterId !== undefined && (!Number.isSafeInteger(chapterId) || chapterId < 1)) {
      return NextResponse.json({ error: "Invalid chapter." }, { status: 400 });
    }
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
        const contextualError = Object.assign(new Error(error?.message || "Daily Practice database query failed.", { cause: error }), { databaseOperation: operation });
        throw contextualError;
      } finally {
        console.info("Daily Practice admin query finished.", { operation, durationMs: Date.now() - startedAt });
      }
    };
    const [{ total, questions }, counts, taxonomy, subtopics] = await Promise.all([
      timed("questions", () => listDailyPracticeQuestions({
        status,
        chapterId: status === "Published" ? chapterId : undefined,
        page: Number(params.get("page")) || 1,
        pageSize: 50,
      })),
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

export async function DELETE(request) {
  try {
    if (!(await getAdmin())) return NextResponse.json({ error: "Admin access required." }, { status: 403 });
    let body;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: "The request body must be valid JSON." }, { status: 400 });
    }
    const requestedIds: unknown = body?.ids;
    if (!isQuestionIdList(requestedIds)) {
      return NextResponse.json({ error: "Select between 1 and 50 valid question IDs." }, { status: 400 });
    }
    const ids = [...new Set(requestedIds)];
    const result = await deletePublishedDailyPracticeQuestions(ids);
    if (result.missingIds.length) {
      return NextResponse.json({ error: "One or more selected questions no longer exist. Refresh the list and try again." }, { status: 404 });
    }
    if (result.notPublishedIds.length) {
      return NextResponse.json({ error: "Only published questions can be deleted. Refresh the list and try again." }, { status: 409 });
    }
    for (const fileName of result.solutionImageFileNames) await deleteSolutionImage(fileName);
    return NextResponse.json({ ok: true, deletedCount: ids.length });
  } catch (error) {
    console.error("Admin Daily Practice delete failed:", error);
    return databaseErrorResponse(error) ||
      NextResponse.json({ error: error?.message || "Unable to delete published questions." }, { status: 500 });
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
