// Usage: node --env-file=.env.local scripts/migrate-db.mjs
// Applies every SQL file in database/ in dependency order. Each file is idempotent, so this is safe to re-run.
import { readFile } from "node:fs/promises";
import sql from "mssql";
import { databaseConfig } from "./db-config.mjs";

// Same connection settings as lib/db.js (that file relies on Next's module resolution, so it can't be imported from plain Node).
const pool = await sql.connect(databaseConfig);

// Order matters: everything references dbo.Users.
const FILES = ["Users", "Auth", "MentorApplications", "MentorApplicationResumes", "UserPreferences", "StudyPlan", "Practice", "Tests", "Engagement", "PYQ", "ChapterExamWeightages", "DailyPractice", "StudyCircle", "ChapterOverviews", "AiTutorUsage"];

for (const name of FILES) {
  await pool.request().batch(await readFile(new URL(`../database/${name}.sql`, import.meta.url), "utf8"));
  console.log(`✓ ${name}.sql`);
}
await pool.close();
