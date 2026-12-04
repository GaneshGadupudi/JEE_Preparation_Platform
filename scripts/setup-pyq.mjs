// Usage: node --env-file=.env.local scripts/setup-pyq.mjs
// Creates the PYQ schema and synchronizes its taxonomy from lib/curriculum.mjs.
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { CURRICULUM } from "../lib/curriculum.mjs";

const sql = createRequire(import.meta.url)("mssql/msnodesqlv8");
const pool = await sql.connect({
  server: process.env.MSSQL_SERVER || "localhost",
  database: process.env.MSSQL_DATABASE || "JEE_Preparation_Platform",
  driver: process.env.MSSQL_ODBC_DRIVER || "ODBC Driver 18 for SQL Server",
  options: { trustedConnection: true, encrypt: false, instanceName: process.env.MSSQL_INSTANCE || "SQLEXPRESS" },
});

async function findOrCreateSubject(subject) {
  const request = pool.request()
    .input("slug", sql.VarChar(60), subject.slug)
    .input("name", sql.NVarChar(100), subject.name);
  const result = await request.query("SELECT Id FROM dbo.PyqSubjects WHERE Slug=@slug");
  if (result.recordset[0]) {
    await pool.request().input("id", sql.Int, result.recordset[0].Id).input("name", sql.NVarChar(100), subject.name)
      .query("UPDATE dbo.PyqSubjects SET Name=@name WHERE Id=@id");
    return Number(result.recordset[0].Id);
  }
  const inserted = await pool.request().input("slug", sql.VarChar(60), subject.slug).input("name", sql.NVarChar(100), subject.name)
    .query("INSERT INTO dbo.PyqSubjects (Slug, Name) OUTPUT INSERTED.Id VALUES (@slug, @name)");
  return Number(inserted.recordset[0].Id);
}

async function findOrCreateChapter(subjectId, category, categorySort, chapter, sortOrder) {
  const slugs = [...new Set([chapter.slug, ...(chapter.legacySlugs || [])])];
  const request = pool.request().input("subjectId", sql.Int, subjectId);
  const placeholders = slugs.map((slug, index) => {
    request.input(`slug${index}`, sql.VarChar(80), slug);
    return `@slug${index}`;
  });
  const result = await request.query(
    `SELECT Id, Slug FROM dbo.PyqChapters WHERE SubjectId=@subjectId AND Slug IN (${placeholders.join(",")}) ORDER BY CASE WHEN Slug=@slug0 THEN 0 ELSE 1 END, Id`,
  );
  const id = result.recordset[0]?.Id;

  if (id) {
    for (const duplicate of result.recordset.slice(1)) await mergeChapter(Number(duplicate.Id), Number(id));
    await pool.request()
      .input("id", sql.Int, id)
      .input("slug", sql.VarChar(80), chapter.slug)
      .input("name", sql.NVarChar(150), chapter.name)
      .input("category", sql.NVarChar(120), category)
      .input("categorySort", sql.SmallInt, categorySort)
      .input("sortOrder", sql.SmallInt, sortOrder)
      .query(`UPDATE dbo.PyqChapters
        SET Slug=@slug, Name=@name, CategoryName=@category, CategorySort=@categorySort, SortOrder=@sortOrder
        WHERE Id=@id`);
    return Number(id);
  }

  const inserted = await pool.request()
    .input("subjectId", sql.Int, subjectId)
    .input("slug", sql.VarChar(80), chapter.slug)
    .input("name", sql.NVarChar(150), chapter.name)
    .input("category", sql.NVarChar(120), category)
    .input("categorySort", sql.SmallInt, categorySort)
    .input("sortOrder", sql.SmallInt, sortOrder)
    .query(`INSERT INTO dbo.PyqChapters (SubjectId, Slug, Name, CategoryName, CategorySort, SortOrder)
      OUTPUT INSERTED.Id VALUES (@subjectId, @slug, @name, @category, @categorySort, @sortOrder)`);
  return Number(inserted.recordset[0].Id);
}

async function moveTopic(sourceChapterId, targetChapterId, slug) {
  if (!sourceChapterId || !targetChapterId || sourceChapterId === targetChapterId) return;
  const source = await pool.request().input("chapterId", sql.Int, sourceChapterId).input("slug", sql.VarChar(80), slug)
    .query("SELECT Id FROM dbo.PyqTopics WHERE ChapterId=@chapterId AND Slug=@slug");
  if (!source.recordset[0]) return;
  const sourceId = Number(source.recordset[0].Id);
  const target = await pool.request().input("chapterId", sql.Int, targetChapterId).input("slug", sql.VarChar(80), slug)
    .query("SELECT Id FROM dbo.PyqTopics WHERE ChapterId=@chapterId AND Slug=@slug");
  if (target.recordset[0]) {
    const targetId = Number(target.recordset[0].Id);
    await pool.request().input("sourceId", sql.Int, sourceId).input("targetId", sql.Int, targetId)
      .query(`UPDATE dbo.PyqQuestions SET TopicId=@targetId WHERE TopicId=@sourceId;
        UPDATE dbo.DailyPracticeQuestions SET TopicId=@targetId WHERE TopicId=@sourceId;
        DELETE FROM dbo.PyqTopics WHERE Id=@sourceId`);
  } else {
    await pool.request().input("sourceId", sql.Int, sourceId).input("targetId", sql.Int, targetChapterId)
      .query("UPDATE dbo.PyqTopics SET ChapterId=@targetId WHERE Id=@sourceId");
  }
}

async function mergeChapter(sourceChapterId, targetChapterId) {
  const topics = await pool.request().input("chapterId", sql.Int, sourceChapterId)
    .query("SELECT Slug FROM dbo.PyqTopics WHERE ChapterId=@chapterId");
  for (const topic of topics.recordset) await moveTopic(sourceChapterId, targetChapterId, topic.Slug);
  await pool.request().input("id", sql.Int, sourceChapterId)
    .query("DELETE FROM dbo.PyqChapters WHERE Id=@id");
}

async function ensureGeneralTopic(chapterId) {
  const exists = await pool.request().input("chapterId", sql.Int, chapterId)
    .query("SELECT Id FROM dbo.PyqTopics WHERE ChapterId=@chapterId AND Slug='general'");
  if (exists.recordset[0]) return;
  await pool.request().input("chapterId", sql.Int, chapterId)
    .query("INSERT INTO dbo.PyqTopics (ChapterId, Slug, Name) VALUES (@chapterId, 'general', N'General')");
}

try {
  await pool.request().batch(await readFile(new URL("../database/PYQ.sql", import.meta.url), "utf8"));
  const chapterIds = new Map();
  for (const subject of CURRICULUM) {
    const subjectId = await findOrCreateSubject(subject);
    for (const [categoryIndex, category] of subject.categories.entries()) {
      for (const [chapterIndex, chapter] of category.chapters.entries()) {
        const chapterId = await findOrCreateChapter(subjectId, category.name, categoryIndex + 1, chapter, chapterIndex + 1);
        chapterIds.set(`${subject.slug}:${chapter.slug}`, chapterId);
        await ensureGeneralTopic(chapterId);
      }
    }
  }

  const limitsId = chapterIds.get("mathematics:limits-continuity-and-differentiability");
  const differentiationId = chapterIds.get("mathematics:differentiation");
  if (limitsId && differentiationId) await moveTopic(limitsId, differentiationId, "differentiation");

  console.log(`PYQ taxonomy synchronized: ${CURRICULUM.reduce((count, subject) => count + subject.categories.reduce((categoryCount, category) => categoryCount + category.chapters.length, 0), 0)} chapters.`);
} finally {
  await pool.close();
}
