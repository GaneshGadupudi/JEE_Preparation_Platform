import { HttpError, userRoute } from "@/lib/api-user";
import { recordDailyPracticeAttempt } from "@/lib/daily-practice-db";

export const POST = userRoute(async ({ userId, body }) => {
  const questionId = Number(body.questionId);
  const selectedOption = Number(body.selectedOption);
  const source = body.source || "daily";
  if (!Number.isSafeInteger(questionId) || questionId < 1) throw new HttpError(400, "Invalid question.");
  try {
    const result = await recordDailyPracticeAttempt(userId, questionId, selectedOption, source);
    if (!result) throw new HttpError(404, "Published question not found.");
    return result;
  } catch (error) {
    if (error instanceof HttpError) throw error;
    if (["Select one of the four answer options.", "Selected option is unavailable.", "Invalid question source."].includes(error?.message)) {
      throw new HttpError(400, error.message);
    }
    throw error;
  }
});
