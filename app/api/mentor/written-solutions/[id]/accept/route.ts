import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth-server";
import { acceptWrittenSolutionRequest } from "@/lib/written-solutions-db";
import { getMentorSubjectName } from "@/lib/mentor-question-access";

export async function PATCH(request, context) {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ error: "You must be logged in." }, { status: 401 });
    }
    if (session.role !== "mentor" && session.role !== "admin") {
      return NextResponse.json({ error: "Mentor account required." }, { status: 403 });
    }

    const { id } = await context.params;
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

    const updated = await acceptWrittenSolutionRequest(id, mentorId, subjectName);

    if (!updated) {
      return NextResponse.json(
        { error: "Request not found or already assigned to another mentor." },
        { status: 404 }
      );
    }

    return NextResponse.json({
      success: true,
      message: "Request accepted. You can now prepare and upload the handwritten solution.",
      request: updated,
    });
  } catch (error) {
    console.error("Failed to accept written solution request:", error);
    return NextResponse.json(
      { error: "Unable to accept request." },
      { status: 500 }
    );
  }
}

