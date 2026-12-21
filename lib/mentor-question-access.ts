import { getSession } from "@/lib/auth-server";
import { getDb, sql } from "@/lib/db";
import { getTaxonomy } from "@/lib/pyq-db";
import { getSingleMentorSubject } from "@/lib/mentor-subject.mjs";

export async function getMentorSubjectName(mentorId: number) {
  if (!Number.isSafeInteger(mentorId) || mentorId < 1) return null;

  const pool = await getDb();
  const result = await pool.request()
    .input("mentorId", sql.Int, mentorId)
    .query(`
      SELECT TOP (1) m.Subjects
      FROM dbo.Users u
      JOIN dbo.MentorApplications m
        ON LOWER(LTRIM(RTRIM(m.Email))) = LOWER(LTRIM(RTRIM(u.Email)))
      WHERE u.Id = @mentorId
        AND u.Role = 'mentor'
        AND m.Status = 'Accepted'
      ORDER BY m.UpdatedAt DESC, m.Id DESC
    `);
  return getSingleMentorSubject(result.recordset[0]?.Subjects);
}

export async function getMentorQuestionAccess() {
  const session = await getSession();
  if (!session || session.role !== "mentor") return null;

  const mentorId = Number(session.sub);
  if (!Number.isSafeInteger(mentorId) || mentorId < 1) return null;

  const subjectName = await getMentorSubjectName(mentorId);
  if (!subjectName) {
    return { mentorId, subjectName: null, subjectId: null };
  }

  const taxonomy = await getTaxonomy({ includeStats: false, includeWeightages: false });
  const subject = taxonomy.find((entry) => entry.name === subjectName);
  return {
    mentorId,
    subjectName,
    subjectId: subject ? Number(subject.id) : null,
  };
}
