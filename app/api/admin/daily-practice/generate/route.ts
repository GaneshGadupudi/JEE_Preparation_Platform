import { getAdmin } from "@/lib/admin";
import { handleDailyPracticeGeneration } from "@/lib/daily-practice-generation-handler";

export async function POST(request) {
  return handleDailyPracticeGeneration(
    request,
    async () => {
      const admin = await getAdmin();
      return admin ? { id: admin.id } : null;
    },
    "Admin",
  );
}
