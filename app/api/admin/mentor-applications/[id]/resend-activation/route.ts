import { adminRoute } from "@/lib/admin";
import { HttpError } from "@/lib/api-user";
import { getDb, sql } from "@/lib/db";
import { sendMail } from "@/lib/mailer";
import { createMentorActivationEmail } from "@/lib/mentor-activation";
import { createPasswordSetupToken, generateActivationLink } from "@/lib/password-reset";

export const POST = adminRoute(async ({ params }) => {
  const id = Number(params?.id);
  if (!id || Number.isNaN(id)) throw new HttpError(400, "Invalid application ID.");
  if (!process.env.SMTP_HOST) {
    throw new HttpError(503, "SMTP_HOST is not configured in the runtime environment.");
  }

  const pool = await getDb();
  const applicationResult = await pool.request()
    .input("id", sql.Int, id)
    .query(`
      SELECT TOP (1) Id, FullName, Email, ApplicationId, Status
      FROM dbo.MentorApplications
      WHERE Id = @id
    `);
  const application = applicationResult.recordset[0];
  if (!application) throw new HttpError(404, "Application not found.");
  if (application.Status !== "Accepted") {
    throw new HttpError(409, "Only accepted mentor applications can receive an activation email.");
  }

  const normalizedEmail = application.Email.trim().toLowerCase();
  const userResult = await pool.request()
    .input("email", sql.NVarChar(320), normalizedEmail)
    .query("SELECT TOP (1) Id FROM dbo.Users WHERE Email = @email AND Role = 'mentor'");
  const user = userResult.recordset[0];
  if (!user) throw new HttpError(409, "No mentor account exists for this application.");

  const { token } = await createPasswordSetupToken(user.Id, 72 * 60);
  const activationUrl = generateActivationLink(token, process.env.APP_URL);
  const appUrl = (process.env.APP_URL || "http://localhost:3000").replace(/\/$/, "");

  try {
    const sent = await sendMail(createMentorActivationEmail({
      email: application.Email,
      fullName: application.FullName,
      applicationId: application.ApplicationId,
      activationUrl,
      loginUrl: `${appUrl}/login`,
    }));
    if (!sent) throw new HttpError(503, "SMTP did not send the activation email.");
  } catch (error) {
    if (error instanceof HttpError) throw error;
    console.error("Mentor activation resend failed:", error);
    throw new HttpError(502, "SMTP could not send the activation email. Check SMTP settings and server logs.");
  }

  return { ok: true, emailSent: true };
});