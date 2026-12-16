import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth-server";
import { listPublishedPracticeQuestions } from "@/lib/pyq-db";

export async function GET(request) {
  try {
    if (!(await getSession())) return NextResponse.json({ error: "You must be logged in." }, { status: 401 });
    const params = new URL(request.url).searchParams;
    const numberParam = (key) => {
      const value = Number(params.get(key));
      return Number.isSafeInteger(value) && value > 0 ? value : undefined;
    };
    const page = numberParam("page") || 1;
    const { total, questions } = await listPublishedPracticeQuestions({
      subjectId: numberParam("subject"),
      chapterId: numberParam("chapter"),
      topicId: numberParam("topic"),
      page,
      pageSize: 20,
    });
    return NextResponse.json({ total, questions });
  } catch (error) {
    console.error("Practice question list failed:", error);
    return NextResponse.json({ error: "Unable to load questions." }, { status: 500 });
  }
}
