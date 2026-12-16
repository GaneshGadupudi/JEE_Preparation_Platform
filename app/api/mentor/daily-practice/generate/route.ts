import { getMentorQuestionAccess } from "@/lib/mentor-question-access";
import { handleDailyPracticeGeneration } from "@/lib/daily-practice-generation-handler";

export async function POST(request) {
  return handleDailyPracticeGeneration(request, getMentorQuestionAccess, "Mentor");
}
