import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth-server";
import { getMentorWrittenSolutions } from "@/lib/written-solutions-db";
import { getMentorSubjectName } from "@/lib/mentor-question-access";

export async function GET() {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ error: "You must be logged in." }, { status: 401 });
    }
    if (session.role !== "mentor" && session.role !== "admin") {
      return NextResponse.json({ error: "Mentor account required." }, { status: 403 });
    }

    const mentorId = Number(session.sub);
    const subjectName = session.role === "mentor"
      ? await getMentorSubjectName(mentorId)
      : null;
    if (session.role === "mentor" && !subjectName) {
      return NextResponse.json(
        { error: "Your mentor account does not have an assigned subject." },
        { status: 403 }
      );
    }

    const data = await getMentorWrittenSolutions(mentorId, subjectName);

    return NextResponse.json(data);
  } catch (error) {
    console.error("Failed to load mentor written solutions:", error);
    return NextResponse.json(
      { error: "Unable to load written solutions queue." },
      { status: 500 }
    );
  }
}

