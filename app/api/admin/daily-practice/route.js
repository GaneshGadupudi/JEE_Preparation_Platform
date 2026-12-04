import { NextResponse } from "next/server";
import { getAdmin } from "@/lib/admin";
import {
  getDailyPracticeCounts,
  getDailyPracticeSubtopics,
  listDailyPracticeQuestions,
  publishAllApprovedDailyPracticeQuestions,
} from "@/lib/daily-practice-db";
import { getTaxonomy } from "@/lib/pyq-db";

const STATUSES = ["PendingReview", "Approved", "Published", "Rejected"];

export async function GET(request) {
  try {
    if (!(await getAdmin())) return NextResponse.json({ error: "Admin access required." }, { status: 403 });
    const params = new URL(request.url).searchParams;
    const status = params.get("status") || "PendingReview";
    if (!STATUSES.includes(status)) return NextResponse.json({ error: "Unknown question status." }, { status: 400 });
    const [{ total, questions }, counts, taxonomy, subtopics] = await Promise.all([
      listDailyPracticeQuestions({ status, page: Number(params.get("page")) || 1, pageSize: 50 }),
      getDailyPracticeCounts(),
      getTaxonomy(),
      getDailyPracticeSubtopics(),
    ]);
    return NextResponse.json({ total, questions, counts, taxonomy, subtopics });
  } catch (error) {
    console.error("Admin Daily Practice list failed:", error);
    return NextResponse.json({ error: "Unable to load Daily Practice questions." }, { status: 500 });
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
    const publishedCount = await publishAllApprovedDailyPracticeQuestions(admin.id);
    return NextResponse.json({ ok: true, publishedCount });
  } catch (error) {
    console.error("Admin bulk Daily Practice publish failed:", error);
    return NextResponse.json({ error: error?.message || "Unable to publish approved questions." }, { status: 500 });
  }
}
