import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth-server";
import { listPublishedDailyPracticeQuestions } from "@/lib/daily-practice-db";
import { getDatabaseErrorDetails } from "@/lib/db-errors.mjs";

export async function GET() {
  try {
    if (!(await getSession())) return NextResponse.json({ error: "You must be logged in." }, { status: 401 });
    return NextResponse.json(await listPublishedDailyPracticeQuestions(9));
  } catch (error) {
    console.error("Daily Practice questions failed:", error);
    const databaseError = getDatabaseErrorDetails(error);
    if (databaseError) {
      const { status, ...body } = databaseError;
      return NextResponse.json(body, { status });
    }
    return NextResponse.json({ error: "Unable to load Daily Practice questions." }, { status: 500 });
  }
}
