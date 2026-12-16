import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth-server";
import { getDailyPracticeQuestion } from "@/lib/daily-practice-db";
import { getSolutionImageBuffer } from "@/lib/solutions-storage";

export async function GET(_request, { params }) {
  try {
    const session = await getSession();
    if (!session) return NextResponse.json({ error: "You must be logged in." }, { status: 401 });

    const id = Number((await params).id);
    if (!Number.isSafeInteger(id) || id < 1) return NextResponse.json({ error: "Invalid question." }, { status: 400 });
    const question = await getDailyPracticeQuestion(id, { publishedOnly: session.role !== "admin" });
    if (!question?.solutionImageFileName) return NextResponse.json({ error: "Solution image not found." }, { status: 404 });

    const image = await getSolutionImageBuffer(question.solutionImageFileName);
    if (!image) return NextResponse.json({ error: "Solution image file is missing." }, { status: 404 });

    return new Response(image.buffer, {
      headers: {
        "Content-Type": question.solutionImageMimeType || "image/jpeg",
        "Content-Length": String(image.buffer.length),
        "Cache-Control": "private, no-store",
        "Content-Disposition": 'inline; filename="solution-image"',
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    console.error("Daily Practice solution image failed:", error);
    return NextResponse.json({ error: "Unable to retrieve solution image." }, { status: 500 });
  }
}
