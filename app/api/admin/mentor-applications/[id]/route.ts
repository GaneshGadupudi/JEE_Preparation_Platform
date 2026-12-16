import bcrypt from "bcryptjs";
import { adminRoute } from "@/lib/admin";
import { getDb, sql } from "@/lib/db";
import { HttpError } from "@/lib/api-user";
import { sendMail } from "@/lib/mailer";
import { createPasswordSetupToken, generateActivationLink } from "@/lib/password-reset";
import {
  createMentorActivationEmail,
  createMentorTemporaryPasswordEmail,
} from "@/lib/mentor-activation";
import { generateTemporaryPassword } from "@/lib/temporary-password.mjs";

const VALID_STATUSES = ["Pending", "Under Review", "Interview Scheduled", "Accepted", "Declined"];

function formatApplication(r) {
  return {
    id: Number(r.Id),
    applicationId: r.ApplicationId,
    fullName: r.FullName,
    email: r.Email,
    phone: r.Phone,
    highestQualification: r.HighestQualification,
    institute: r.Institute,
    currentProfession: r.CurrentProfession,
    experienceYears: Number(r.ExperienceYears || 0),
    subjects: r.Subjects,
    bio: r.Bio,
    teachingExperience: r.TeachingExperience,
    preferredMode: r.PreferredMode,
    linkedInUrl: r.LinkedInUrl,
    targetExams: r.TargetExams,
    availabilityHours: Number(r.AvailabilityHours || 0),
    resume: {
      fileName: r.ResumeFileName,
      originalName: r.ResumeOriginalName,
      size: Number(r.ResumeFileSize || 0),
      mimeType: r.ResumeMimeType,
      downloadUrl: `/api/admin/mentor-applications/${r.Id}/resume`,
    },
    status: r.Status,
    interview: r.InterviewDate
      ? {
          date: r.InterviewDate,
          time: r.InterviewTime || "",
          mode: r.MeetingMode || "",
          link: r.MeetingLink || "",
        }
      : null,
    adminNotes: r.AdminNotes || "",
    reviewedAt: r.ReviewedAt,
    reviewedBy: r.ReviewedByAdminName,
    createdAt: r.CreatedAt,
    updatedAt: r.UpdatedAt,
  };
}

// GET - Single mentor application detail
export const GET = adminRoute(async ({ params }) => {
  const id = Number(params?.id);
  if (!id || Number.isNaN(id)) throw new HttpError(400, "Invalid application ID.");

  const pool = await getDb();
  const res = await pool.request()
    .input("id", sql.Int, id)
    .query(`
      SELECT m.*, u.Name AS ReviewedByAdminName
      FROM dbo.MentorApplications m
      LEFT JOIN dbo.Users u ON u.Id = m.ReviewedByAdminId
      WHERE m.Id = @id
    `);

  const r = res.recordset[0];
  if (!r) throw new HttpError(404, "Application not found.");

  return { application: formatApplication(r) };
});

// PATCH - Update application status, schedule interview, or update internal notes
export const PATCH = adminRoute(async ({ admin, params, body }) => {
  const id = Number(params?.id);
  if (!id || Number.isNaN(id)) throw new HttpError(400, "Invalid application ID.");

  const pool = await getDb();

  // Fetch current application state
  const currentRes = await pool.request()
    .input("id", sql.Int, id)
    .query("SELECT TOP (1) * FROM dbo.MentorApplications WHERE Id = @id");

  const current = currentRes.recordset[0];
  if (!current) throw new HttpError(404, "Application not found.");

  const nextStatus = body?.status ? String(body.status).trim() : current.Status;
  if (!VALID_STATUSES.includes(nextStatus)) {
    throw new HttpError(400, `Invalid status. Must be one of: ${VALID_STATUSES.join(", ")}`);
  }

  const adminNotes = body?.adminNotes !== undefined ? String(body.adminNotes).trim() : current.AdminNotes;

  // Interview scheduling fields
  let interviewDate = current.InterviewDate;
  let interviewTime = current.InterviewTime;
  let meetingMode = current.MeetingMode;
  let meetingLink = current.MeetingLink;

  if (body?.interviewDate !== undefined) {
    interviewDate = body.interviewDate ? new Date(body.interviewDate).toISOString() : null;
  }
  if (body?.interviewTime !== undefined) {
    interviewTime = String(body.interviewTime).trim() || null;
  }
  if (body?.meetingMode !== undefined) {
    meetingMode = String(body.meetingMode).trim() || null;
  }
  if (body?.meetingLink !== undefined) {
    meetingLink = String(body.meetingLink).trim() || null;
  }

  // Update in database
  await pool.request()
    .input("id", sql.Int, id)
    .input("status", sql.VarChar(30), nextStatus)
    .input("adminNotes", sql.NVarChar(sql.MAX), adminNotes || null)
    .input("interviewDate", sql.DateTime2, interviewDate)
    .input("interviewTime", sql.NVarChar(50), interviewTime)
    .input("meetingMode", sql.VarChar(30), meetingMode)
    .input("meetingLink", sql.NVarChar(500), meetingLink)
    .input("reviewedBy", sql.Int, admin.id)
    .query(`
      UPDATE dbo.MentorApplications
      SET Status = @status,
          AdminNotes = @adminNotes,
          InterviewDate = @interviewDate,
          InterviewTime = @interviewTime,
          MeetingMode = @meetingMode,
          MeetingLink = @meetingLink,
          ReviewedByAdminId = @reviewedBy,
          ReviewedAt = SYSUTCDATETIME(),
          UpdatedAt = SYSUTCDATETIME()
      WHERE Id = @id
    `);

  // Provision new mentor accounts only after approval.
  let userAccountCreated = false;
  let userRoleUpdated = false;
  let activationLink = null;
  let temporaryPassword = null;

  if (nextStatus === "Accepted") {
    const normalizedEmail = current.Email.trim().toLowerCase();

    // 1. Check if user already exists in dbo.Users
    const existingUserRes = await pool.request()
      .input("email", sql.NVarChar(320), normalizedEmail)
      .query("SELECT TOP (1) Id, Name, Email, Role, PasswordHash FROM dbo.Users WHERE Email = @email");

    let targetUserId = null;

    if (existingUserRes.recordset.length > 0) {
      const existingUser = existingUserRes.recordset[0];
      targetUserId = existingUser.Id;
      if (existingUser.Role !== "mentor") {
        await pool.request()
          .input("id", sql.Int, existingUser.Id)
          .query("UPDATE dbo.Users SET Role = 'mentor' WHERE Id = @id");
        userRoleUpdated = true;
      }
    } else {
      temporaryPassword = generateTemporaryPassword();
      const tempHash = await bcrypt.hash(temporaryPassword, 12);

      const createUserRes = await pool.request()
        .input("name", sql.NVarChar(200), current.FullName.trim())
        .input("email", sql.NVarChar(320), normalizedEmail)
        .input("passwordHash", sql.NVarChar(255), tempHash)
        .input("role", sql.VarChar(20), "mentor")
        .query(`
          INSERT INTO dbo.Users (Name, Email, PasswordHash, Role, MustChangePassword)
          OUTPUT INSERTED.Id, INSERTED.Name, INSERTED.Email, INSERTED.Role
          VALUES (@name, @email, @passwordHash, @role, 1)
        `);

      targetUserId = createUserRes.recordset[0].Id;
      userAccountCreated = true;
    }

    // Existing accounts keep their current password and use the established setup link.
    if (targetUserId && !temporaryPassword) {
      const { token } = await createPasswordSetupToken(targetUserId, 72 * 60);
      activationLink = generateActivationLink(token, process.env.APP_URL);
    }
  }

  // Send email notifications to the applicant (if status changed)
  const statusChanged = nextStatus !== current.Status;
  let emailSent = null;
  let emailWarning = null;
  if ((statusChanged && body?.notifyApplicant !== false) || temporaryPassword) {
    try {
      if (nextStatus === "Accepted") {
        const appUrl = (process.env.APP_URL || "http://localhost:3000").replace(/\/$/, "");
        const loginUrl = `${appUrl}/login`;
        if (temporaryPassword) {
          emailSent = await sendMail(createMentorTemporaryPasswordEmail({
            email: current.Email,
            fullName: current.FullName,
            applicationId: current.ApplicationId,
            temporaryPassword,
            loginUrl,
          }));
        } else {
          const actionUrl = activationLink || loginUrl;
          emailSent = await sendMail(createMentorActivationEmail({
            email: current.Email,
            fullName: current.FullName,
            applicationId: current.ApplicationId,
            activationUrl: actionUrl,
            loginUrl,
          }));
        }
      } else if (nextStatus === "Interview Scheduled" && interviewDate) {
        const formattedDate = new Date(interviewDate).toLocaleDateString("en-US", {
          weekday: "long",
          year: "numeric",
          month: "long",
          day: "numeric",
        });
        emailSent = await sendMail({
          to: current.Email,
          subject: `Interview Scheduled: JEE Mentor Application (${current.ApplicationId})`,
          text: `Dear ${current.FullName},\n\nWe would like to invite you for an interview for your mentor application (${current.ApplicationId}).\n\nDate: ${formattedDate}\nTime: ${interviewTime || "TBD"}\nMode: ${meetingMode || "Online"}\nLink/Location: ${meetingLink || "Will be shared prior to the call"}\n\nWe look forward to meeting you.\n\nBest regards,\nJEE Preparation Platform`,
          html: `
            <div style="font-family: sans-serif; color: #18223c; max-width: 600px; margin: 0 auto; line-height: 1.6;">
              <div style="background-color: #f7f5ff; padding: 24px; border-radius: 16px; border: 1px solid #dcd8fb;">
                <h2 style="color: #6353c6; margin-top: 0;">Interview Scheduled</h2>
                <p>Dear <strong>${current.FullName}</strong>,</p>
                <p>We would like to invite you for an interview regarding your application <strong>(${current.ApplicationId})</strong> to become a mentor.</p>
                <div style="background: white; border: 1px solid #dfe5ef; padding: 16px; border-radius: 12px; margin: 20px 0;">
                  <p style="margin: 4px 0;"><strong>Date:</strong> ${formattedDate}</p>
                  <p style="margin: 4px 0;"><strong>Time:</strong> ${interviewTime || "TBD"}</p>
                  <p style="margin: 4px 0;"><strong>Mode:</strong> ${meetingMode || "Online"}</p>
                  ${meetingLink ? `<p style="margin: 4px 0;"><strong>Meeting Link:</strong> <a href="${meetingLink}">${meetingLink}</a></p>` : ""}
                </div>
                <p>Please prepare to discuss your subject expertise and sample problem-solving approach.</p>
              </div>
            </div>
          `,
        });
      } else if (nextStatus === "Under Review") {
        emailSent = await sendMail({
          to: current.Email,
          subject: `Application Update: Under Review - ${current.ApplicationId}`,
          text: `Dear ${current.FullName},\n\nYour mentor application (${current.ApplicationId}) has moved to the Under Review stage. Our academic committee is reviewing your credentials.\n\nBest regards,\nJEE Preparation Platform`,
        });
      } else if (nextStatus === "Declined") {
        emailSent = await sendMail({
          to: current.Email,
          subject: `Update on your JEE Mentor Application (${current.ApplicationId})`,
          text: `Dear ${current.FullName},\n\nThank you for your interest in mentoring on the JEE Preparation Platform. After careful review, we regret to inform you that we cannot proceed with your application at this time.\n\nWe wish you all the best in your professional endeavors.\n\nBest regards,\nJEE Preparation Platform`,
        });
      }
    } catch (error) {
      emailSent = false;
      emailWarning = "Application status was updated, but the email could not be sent. Check SMTP settings and server logs.";
      console.error("Mentor application status email failed:", error);
    }

    if (emailSent === false && !emailWarning) {
      emailWarning = process.env.SMTP_HOST
        ? "Application status was updated, but the email could not be sent. Check SMTP settings and server logs."
        : "Application status was updated, but no email was sent because SMTP_HOST is not configured in the runtime environment.";
    }
  }

  // Fetch updated record to return
  const updatedRes = await pool.request()
    .input("id", sql.Int, id)
    .query(`
      SELECT m.*, u.Name AS ReviewedByAdminName
      FROM dbo.MentorApplications m
      LEFT JOIN dbo.Users u ON u.Id = m.ReviewedByAdminId
      WHERE m.Id = @id
    `);

  const updatedRow = updatedRes.recordset[0];

  return {
    ok: true,
    status: nextStatus,
    userRoleUpdated,
    userAccountCreated,
    activationLinkGenerated: Boolean(activationLink),
    emailSent,
    emailWarning,
    temporaryPasswordGenerated: Boolean(temporaryPassword),
    application: updatedRow ? formatApplication(updatedRow) : null,
    message: emailWarning || (userAccountCreated
      ? `Accepted! Created mentor account for ${current.FullName} and sent a temporary password. They must change it at first login.`
      : userRoleUpdated
      ? `Accepted! Role upgraded to Mentor for ${current.FullName} and activation link sent to ${current.Email}.`
      : `Application updated to '${nextStatus}'.`),
  };
});
