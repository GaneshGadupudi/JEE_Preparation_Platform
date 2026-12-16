import { getDb, sql } from "@/lib/db";
import { CURRICULUM_CHAPTERS } from "@/lib/curriculum.mjs";
import { listChapterWeightages } from "@/lib/chapter-weightages";

const QUESTION_COLUMNS = `q.Id, q.TopicId, q.Exam, q.[Year] AS Year, q.Shift, q.SourceQuestionId, q.QuestionType, q.QuestionText, q.QuestionImageUrl,
  q.CorrectNumeric, q.Explanation, q.Hint, q.SourceFile, q.SourcePage, q.Status, q.ReviewedAt,
  t.Name AS TopicName, c.Name AS ChapterName, c.CategoryName, c.Slug AS ChapterSlug,
  s.Name AS SubjectName, s.Slug AS SubjectSlug, s.Id AS SubjectId, c.Id AS ChapterId`;
const QUESTION_JOINS = `FROM dbo.PyqQuestions q
  LEFT JOIN dbo.PyqTopics t ON t.Id = q.TopicId LEFT JOIN dbo.PyqChapters c ON c.Id = t.ChapterId LEFT JOIN dbo.PyqSubjects s ON s.Id = c.SubjectId`;

export type PyqQuestion = {
  id: number;
  exam: string;
  year: number;
  shift: string | null;
  sourceQuestionId: string | null;
  type: string;
  text: string;
  imageUrl: string | null;
  options: string[];
  hint: string;
  subject: string | null;
  category: string | null;
  chapter: string | null;
  topic: string | null;
  subjectSlug: string | null;
  chapterSlug: string | null;
  subjectId: number | null;
  chapterId: number | null;
  topicId: number | null;
  correct?: number[];
  numericAnswer?: number | null;
  explanation?: string | null;
  status?: string;
};

type QuestionFilters = {
  status?: string;
  topicId?: number;
  subjectId?: number;
  chapterId?: number;
  exam?: string;
  year?: number;
  includeAnswer?: boolean;
  page?: number;
  pageSize?: number;
};

export function toQuestion(row, options = [], { includeAnswer = true } = {}): PyqQuestion {
  const sorted = options.filter((o) => Number(o.QuestionId) === Number(row.Id)).sort((a, b) => a.OptionIndex - b.OptionIndex);
  const num = (v) => (v === null || v === undefined ? null : Number(v)); // the SQL driver can return INT columns as strings
  const question = {
    id: Number(row.Id), exam: row.Exam, year: Number(row.Year), shift: row.Shift, sourceQuestionId: row.SourceQuestionId, type: row.QuestionType,
    text: row.QuestionText, imageUrl: row.QuestionImageUrl, options: sorted.map((o) => o.OptionText),
    hint: row.Hint || "",
    subject: row.SubjectName, category: row.CategoryName, chapter: row.ChapterName, topic: row.TopicName,
    subjectSlug: row.SubjectSlug, chapterSlug: row.ChapterSlug,
    subjectId: num(row.SubjectId), chapterId: num(row.ChapterId), topicId: num(row.TopicId),
  };
  if (includeAnswer) Object.assign(question, {
    correct: sorted.filter((o) => o.IsCorrect).map((o) => Number(o.OptionIndex)),
    numericAnswer: row.CorrectNumeric === null ? null : Number(row.CorrectNumeric),
    explanation: row.Explanation, sourceFile: row.SourceFile, sourcePage: num(row.SourcePage), status: row.Status,
  });
  return question;
}

async function loadOptions(pool, ids) {
  if (!ids.length) return [];
  const result = await pool.request().query(`SELECT QuestionId, OptionIndex, OptionText, IsCorrect FROM dbo.PyqOptions WHERE QuestionId IN (${ids.map(Number).join(",")})`);
  return result.recordset;
}

export async function listQuestions({ status, topicId, subjectId, chapterId, exam, year, includeAnswer, page = 1, pageSize = 20 }: QuestionFilters) {
  const pool = await getDb();
  const request = pool.request();
  const where = [];
  if (status) { request.input("status", sql.VarChar(10), status); where.push("q.Status = @status"); }
  if (subjectId) { request.input("subjectId", sql.Int, subjectId); where.push("s.Id = @subjectId"); }
  if (chapterId) { request.input("chapterId", sql.Int, chapterId); where.push("c.Id = @chapterId"); }
  if (topicId) { request.input("topicId", sql.Int, topicId); where.push("q.TopicId = @topicId"); }
  if (exam) { request.input("exam", sql.NVarChar(30), exam); where.push("q.Exam = @exam"); }
  if (year) { request.input("year", sql.SmallInt, year); where.push("q.[Year] = @year"); }
  request.input("offset", sql.Int, (page - 1) * pageSize).input("size", sql.Int, pageSize);
  const clause = where.length ? `WHERE ${where.join(" AND ")}` : "";
  const result = await request.query(`SELECT ${QUESTION_COLUMNS}, COUNT(*) OVER() AS Total ${QUESTION_JOINS} ${clause} ORDER BY q.[Year] DESC, q.Id OFFSET @offset ROWS FETCH NEXT @size ROWS ONLY`);
  const options = await loadOptions(pool, result.recordset.map((r) => r.Id));
  return { total: Number(result.recordset[0]?.Total ?? 0), questions: result.recordset.map((r) => toQuestion(r, options, { includeAnswer })) };
}

export async function listPublishedPracticeQuestions({ topicId, subjectId, chapterId, page = 1, pageSize = 20 }) {
  const pool = await getDb();
  const request = pool.request()
    .input("offset", sql.Int, (page - 1) * pageSize)
    .input("size", sql.Int, pageSize);
  const filters = [];
  if (subjectId) { request.input("subjectId", sql.Int, subjectId); filters.push("SubjectId = @subjectId"); }
  if (chapterId) { request.input("chapterId", sql.Int, chapterId); filters.push("ChapterId = @chapterId"); }
  if (topicId) { request.input("topicId", sql.Int, topicId); filters.push("TopicId = @topicId"); }
  const where = filters.length ? `WHERE ${filters.join(" AND ")}` : "";
  const result = await request.query(`
    WITH PublishedQuestions AS (
      SELECT N'pyq' AS Source, q.Id, q.TopicId, q.Exam, q.[Year] AS Year, q.Shift, q.SourceQuestionId,
        q.QuestionType, q.QuestionText, q.QuestionImageUrl, q.CorrectNumeric, q.Explanation, q.Hint,
        q.SourceFile, q.SourcePage, q.Status, q.ReviewedAt, t.Name AS TopicName, c.Name AS ChapterName,
        c.CategoryName, c.Slug AS ChapterSlug, s.Name AS SubjectName, s.Slug AS SubjectSlug,
        s.Id AS SubjectId, c.Id AS ChapterId, q.CreatedAt
      FROM dbo.PyqQuestions q
      LEFT JOIN dbo.PyqTopics t ON t.Id = q.TopicId
      LEFT JOIN dbo.PyqChapters c ON c.Id = t.ChapterId
      LEFT JOIN dbo.PyqSubjects s ON s.Id = c.SubjectId
      WHERE q.Status = 'Published'
      UNION ALL
      SELECT N'daily', q.Id, q.TopicId, q.TargetExam, CAST(NULL AS SMALLINT), CAST(NULL AS NVARCHAR(60)),
        CAST(NULL AS NVARCHAR(40)), 'MCQ', q.QuestionText, CAST(NULL AS NVARCHAR(500)), CAST(NULL AS DECIMAL(18, 4)),
        q.CorrectExplanation, q.Hint, CAST(NULL AS NVARCHAR(260)), CAST(NULL AS INT), q.Status, q.ReviewedAt,
        t.Name, c.Name, c.CategoryName, c.Slug, s.Name, s.Slug, s.Id, c.Id, q.CreatedAt
      FROM dbo.DailyPracticeQuestions q
      JOIN dbo.PyqTopics t ON t.Id = q.TopicId
      JOIN dbo.PyqChapters c ON c.Id = t.ChapterId
      JOIN dbo.PyqSubjects s ON s.Id = c.SubjectId
      WHERE q.Status = 'Published'
    )
    SELECT *, COUNT(*) OVER() AS Total
    FROM PublishedQuestions
    ${where}
    ORDER BY CreatedAt DESC, Source, Id DESC
    OFFSET @offset ROWS FETCH NEXT @size ROWS ONLY
  `);
  const rows = result.recordset;
  const pyqIds = rows.filter((row) => row.Source === "pyq").map((row) => Number(row.Id));
  const dailyIds = rows.filter((row) => row.Source === "daily").map((row) => Number(row.Id));
  const [pyqOptions, dailyOptions] = await Promise.all([
    loadOptions(pool, pyqIds),
    dailyIds.length
      ? pool.request().query(`SELECT QuestionId, OptionIndex, OptionText, IsCorrect
          FROM dbo.DailyPracticeOptions WHERE QuestionId IN (${dailyIds.join(",")})`).then((response) => response.recordset)
      : Promise.resolve([]),
  ]);
  return {
    total: Number(rows[0]?.Total ?? 0),
    questions: rows.map((row) => ({
      ...toQuestion(row, row.Source === "daily" ? dailyOptions : pyqOptions, { includeAnswer: false }),
      source: row.Source,
    })),
  };
}

export async function getQuestion(id, { includeAnswer = true }: { includeAnswer?: boolean } = {}): Promise<PyqQuestion | null> {
  const pool = await getDb();
  const result = await pool.request().input("id", sql.Int, id).query(`SELECT ${QUESTION_COLUMNS} ${QUESTION_JOINS} WHERE q.Id = @id`);
  if (!result.recordset[0]) return null;
  return toQuestion(result.recordset[0], await loadOptions(pool, [id]), { includeAnswer });
}

// Insert (no id) or update (id) a question together with its options, atomically.
export async function saveQuestion(q, status = "Draft") {
  const pool = await getDb();
  const tx = new sql.Transaction(pool);
  await tx.begin();
  try {
    const req = () => new sql.Request(tx);
    const fill = (r) => r.input("topicId", sql.Int, q.topicId || null).input("exam", sql.NVarChar(30), q.exam).input("year", sql.SmallInt, q.year)
      .input("shift", sql.NVarChar(60), q.shift || null).input("srcId", sql.NVarChar(40), q.sourceQuestionId || null).input("type", sql.VarChar(10), q.type)
      .input("text", sql.NVarChar(sql.MAX), q.text).input("img", sql.NVarChar(500), q.imageUrl || null)
      .input("num", sql.Decimal(18, 4), q.type === "NUMERIC" ? Number(q.numericAnswer) : null).input("expl", sql.NVarChar(sql.MAX), q.explanation || null)
      .input("hint", sql.NVarChar(1200), q.hint || null)
      .input("file", sql.NVarChar(260), q.sourceFile || null).input("page", sql.Int, q.sourcePage || null).input("status", sql.VarChar(10), status);
    let id = q.id;
    if (id) {
      await fill(req().input("id", sql.Int, id)).query(`UPDATE dbo.PyqQuestions SET TopicId=@topicId, Exam=@exam, [Year]=@year, Shift=@shift, SourceQuestionId=@srcId, QuestionType=@type,
        QuestionText=@text, QuestionImageUrl=@img, CorrectNumeric=@num, Explanation=@expl, Hint=@hint, SourceFile=@file, SourcePage=@page, Status=@status, UpdatedAt=SYSUTCDATETIME() WHERE Id=@id`);
      await req().input("id", sql.Int, id).query("DELETE FROM dbo.PyqOptions WHERE QuestionId = @id");
    } else {
      const r = await fill(req()).query(`INSERT INTO dbo.PyqQuestions (TopicId, Exam, [Year], Shift, SourceQuestionId, QuestionType, QuestionText, QuestionImageUrl, CorrectNumeric, Explanation, Hint, SourceFile, SourcePage, Status)
        OUTPUT INSERTED.Id VALUES (@topicId, @exam, @year, @shift, @srcId, @type, @text, @img, @num, @expl, @hint, @file, @page, @status)`);
      id = Number(r.recordset[0].Id);
    }
    for (const [index, text] of (q.options || []).entries()) {
      await req().input("qid", sql.Int, id).input("idx", sql.TinyInt, index).input("text", sql.NVarChar(sql.MAX), String(text).trim()).input("ok", sql.Bit, (q.correct || []).includes(index) ? 1 : 0)
        .query("INSERT INTO dbo.PyqOptions (QuestionId, OptionIndex, OptionText, IsCorrect) VALUES (@qid, @idx, @text, @ok)");
    }
    await tx.commit();
    return id;
  } catch (error) {
    await tx.rollback();
    throw error;
  }
}

export async function setStatus(id, status, adminId) {
  const pool = await getDb();
  await pool.request().input("id", sql.Int, id).input("status", sql.VarChar(10), status).input("by", sql.Int, adminId)
    .query("UPDATE dbo.PyqQuestions SET Status=@status, ReviewedBy=@by, ReviewedAt=SYSUTCDATETIME(), UpdatedAt=SYSUTCDATETIME() WHERE Id=@id");
}

export async function getTaxonomy({ includeStats = true, includeWeightages = true } = {}) {
  const pool = await getDb();
  const statsCtes = includeStats ? `
    WITH PublishedPyqCounts AS (
      SELECT t.ChapterId, COUNT_BIG(*) AS QuestionCount
      FROM dbo.PyqQuestions q
      JOIN dbo.PyqTopics t ON t.Id = q.TopicId
      WHERE q.Status = 'Published'
      GROUP BY t.ChapterId
    ),
    PublishedDailyCounts AS (
      SELECT t.ChapterId, COUNT_BIG(*) AS QuestionCount
      FROM dbo.DailyPracticeQuestions q
      JOIN dbo.PyqTopics t ON t.Id = q.TopicId
      WHERE q.Status = 'Published'
      GROUP BY t.ChapterId
    )
  ` : "";
  const statsColumns = includeStats
    ? `CAST(COALESCE(pq.QuestionCount, 0) AS INT) AS PublishedPyqCount,
      CAST(COALESCE(dp.QuestionCount, 0) AS INT) AS PublishedDailyCount,`
    : "CAST(NULL AS INT) AS PublishedPyqCount, CAST(NULL AS INT) AS PublishedDailyCount,";
  const statsJoins = includeStats
    ? "LEFT JOIN PublishedPyqCounts pq ON pq.ChapterId = c.Id LEFT JOIN PublishedDailyCounts dp ON dp.ChapterId = c.Id"
    : "";
  const [r, chapterWeightages] = await Promise.all([
    pool.request().query(`${statsCtes}
    SELECT s.Id AS SubjectId, s.Slug AS SubjectSlug, s.Name AS Subject,
      c.Id AS ChapterId, c.Slug AS ChapterSlug, c.Name AS Chapter, c.CategoryName, c.CategorySort, c.SortOrder,
      ${statsColumns}
      t.Id AS TopicId, t.Name AS Topic
    FROM dbo.PyqSubjects s
    LEFT JOIN dbo.PyqChapters c ON c.SubjectId = s.Id
    LEFT JOIN dbo.PyqTopics t ON t.ChapterId = c.Id
    ${statsJoins}
    ORDER BY s.Id, c.CategorySort, c.SortOrder, c.Id, t.Id`),
    includeWeightages ? listChapterWeightages(pool) : Promise.resolve([]),
  ]);
  const weightageByChapterId = new Map<number, {
    jeeMain: number | null;
    jeeAdvanced: number | null;
    eamcet: number | null;
  }>(chapterWeightages.map((weightage) => [weightage.chapterId, weightage] as const));
  const subjects = [];
  const chapterDefinitions = new Map(CURRICULUM_CHAPTERS.map((chapter) => [
    `${chapter.subjectSlug}:${chapter.slug}`,
    chapter,
  ]));
  for (const raw of r.recordset) {
    const row = { ...raw, SubjectId: Number(raw.SubjectId), ChapterId: raw.ChapterId === null ? null : Number(raw.ChapterId) };
    let subject = subjects.find((item) => item.id === row.SubjectId);
    if (!subject) {
      subject = { id: row.SubjectId, slug: row.SubjectSlug, name: row.Subject, categories: [], chapters: [] };
      subjects.push(subject);
    }
    if (row.ChapterId === null) continue;
    let chapter = subject.chapters.find((item) => item.id === row.ChapterId);
    if (!chapter) {
      const definition = chapterDefinitions.get(`${row.SubjectSlug}:${row.ChapterSlug}`);
      chapter = {
        id: row.ChapterId,
        slug: row.ChapterSlug,
        category: row.CategoryName || "",
        categorySort: Number(row.CategorySort),
        sortOrder: Number(row.SortOrder),
        publishedPyqCount: row.PublishedPyqCount === null ? null : Number(row.PublishedPyqCount),
        publishedDailyCount: row.PublishedDailyCount === null ? null : Number(row.PublishedDailyCount),
        jeeMainExpectedQuestions: weightageByChapterId.get(row.ChapterId)?.jeeMain ?? null,
        jeeAdvancedExpectedQuestions: weightageByChapterId.get(row.ChapterId)?.jeeAdvanced ?? null,
        eamcetExpectedQuestions: weightageByChapterId.get(row.ChapterId)?.eamcet ?? null,
        name: row.Chapter,
        aliases: definition?.aliases || [],
        topics: [],
      };
      subject.chapters.push(chapter);
      if (chapter.category && !subject.categories.some((item) => item.name === chapter.category)) {
        subject.categories.push({ name: chapter.category, sortOrder: chapter.categorySort });
      }
    }
    if (row.TopicId !== null) chapter.topics.push({ id: Number(row.TopicId), name: row.Topic });
  }
  for (const subject of subjects) subject.categories.sort((a, b) => a.sortOrder - b.sortOrder);
  return subjects;
}

export async function getTopicContext(topicId) {
  const pool = await getDb();
  const result = await pool.request().input("topicId", sql.Int, topicId).query(`
    SELECT t.Id AS TopicId, t.Name AS TopicName, c.Name AS ChapterName, s.Id AS SubjectId, s.Name AS SubjectName
    FROM dbo.PyqTopics t
    JOIN dbo.PyqChapters c ON c.Id = t.ChapterId
    JOIN dbo.PyqSubjects s ON s.Id = c.SubjectId
    WHERE t.Id = @topicId
  `);
  const row = result.recordset[0];
  if (!row) return null;
  return {
    subject: { id: Number(row.SubjectId), name: row.SubjectName },
    chapter: { name: row.ChapterName },
    topic: { id: Number(row.TopicId), name: row.TopicName },
  };
}
