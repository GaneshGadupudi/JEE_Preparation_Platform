import { getDb, sql } from "@/lib/db";

const PAPER_AVERAGE_CTES = `
  WITH NormalizedQuestions AS (
    SELECT
      CASE
        WHEN UPPER(LTRIM(RTRIM(q.Exam))) = N'JEE MAIN' THEN N'JEE Main'
        WHEN UPPER(LTRIM(RTRIM(q.Exam))) = N'JEE ADVANCED' THEN N'JEE Advanced'
        WHEN UPPER(LTRIM(RTRIM(q.Exam))) LIKE N'%EAMCET%' OR UPPER(LTRIM(RTRIM(q.Exam))) LIKE N'%EAPCET%' THEN N'EAMCET'
      END AS ExamName,
      q.[Year] AS PaperYear,
      COALESCE(NULLIF(LTRIM(RTRIM(q.Shift)), N''), N'Single Paper') AS PaperKey,
      c.Id AS ChapterId,
      q.Id AS QuestionId
    FROM dbo.PyqQuestions q
    JOIN dbo.PyqTopics t ON t.Id = q.TopicId
    JOIN dbo.PyqChapters c ON c.Id = t.ChapterId
    WHERE q.Status = 'Published'
      AND (
        UPPER(LTRIM(RTRIM(q.Exam))) IN (N'JEE MAIN', N'JEE ADVANCED')
        OR UPPER(LTRIM(RTRIM(q.Exam))) LIKE N'%EAMCET%'
        OR UPPER(LTRIM(RTRIM(q.Exam))) LIKE N'%EAPCET%'
      )
  ),
  Papers AS (
    SELECT DISTINCT ExamName, PaperYear, PaperKey
    FROM NormalizedQuestions
  ),
  PaperChapterCounts AS (
    SELECT ExamName, PaperYear, PaperKey, ChapterId, COUNT(*) AS QuestionCount
    FROM NormalizedQuestions
    GROUP BY ExamName, PaperYear, PaperKey, ChapterId
  ),
  Estimates AS (
    SELECT
      c.Id AS ChapterId,
      e.ExamName,
      COUNT(p.PaperYear) AS PaperCount,
      CASE WHEN COUNT(p.PaperYear) = 0 THEN NULL
        ELSE CAST(ROUND(AVG(CAST(COALESCE(pc.QuestionCount, 0) AS DECIMAL(8,2))), 0) AS DECIMAL(5,2))
      END AS ExpectedQuestions
    FROM dbo.PyqChapters c
    CROSS JOIN (VALUES (N'JEE Main'), (N'JEE Advanced'), (N'EAMCET')) e(ExamName)
    LEFT JOIN Papers p ON p.ExamName = e.ExamName
    LEFT JOIN PaperChapterCounts pc
      ON pc.ExamName = p.ExamName AND pc.PaperYear = p.PaperYear AND pc.PaperKey = p.PaperKey AND pc.ChapterId = c.Id
    GROUP BY c.Id, e.ExamName
  )
`;

const numberOrNull = (value) => value === null || value === undefined ? null : Number(value);

export async function ensureChapterWeightageRows(pool) {
  await pool.request().query(`
    MERGE dbo.ChapterExamWeightages WITH (HOLDLOCK) AS target
    USING dbo.PyqChapters AS source ON target.ChapterId = source.Id
    WHEN NOT MATCHED BY TARGET THEN
      INSERT (ChapterId) VALUES (source.Id);
  `);
}

export async function listChapterWeightages(pool) {
  const result = await pool.request().query(`${PAPER_AVERAGE_CTES}
    SELECT
      s.Id AS SubjectId, s.Name AS Subject, s.Slug AS SubjectSlug,
      c.Id AS ChapterId, c.Name AS Chapter, c.Slug AS ChapterSlug, c.CategoryName, c.CategorySort, c.SortOrder,
      COALESCE(w.JeeMainExpectedQuestions, MAX(CASE WHEN e.ExamName = N'JEE Main' THEN e.ExpectedQuestions END)) AS JeeMainExpectedQuestions,
      COALESCE(w.JeeAdvancedExpectedQuestions, MAX(CASE WHEN e.ExamName = N'JEE Advanced' THEN e.ExpectedQuestions END)) AS JeeAdvancedExpectedQuestions,
      COALESCE(w.EamcetExpectedQuestions, MAX(CASE WHEN e.ExamName = N'EAMCET' THEN e.ExpectedQuestions END)) AS EamcetExpectedQuestions,
      w.UpdatedAt,
      MAX(CASE WHEN e.ExamName = N'JEE Main' THEN e.PaperCount END) AS JeeMainPaperCount,
      MAX(CASE WHEN e.ExamName = N'JEE Advanced' THEN e.PaperCount END) AS JeeAdvancedPaperCount,
      MAX(CASE WHEN e.ExamName = N'EAMCET' THEN e.PaperCount END) AS EamcetPaperCount,
      CASE WHEN w.JeeMainExpectedQuestions IS NOT NULL THEN IIF(w.UpdatedBy IS NULL, 'calculated', 'admin')
        WHEN MAX(CASE WHEN e.ExamName = N'JEE Main' THEN e.PaperCount END) > 0 THEN 'calculated' ELSE 'unavailable' END AS JeeMainSource,
      CASE WHEN w.JeeAdvancedExpectedQuestions IS NOT NULL THEN IIF(w.UpdatedBy IS NULL, 'calculated', 'admin')
        WHEN MAX(CASE WHEN e.ExamName = N'JEE Advanced' THEN e.PaperCount END) > 0 THEN 'calculated' ELSE 'unavailable' END AS JeeAdvancedSource,
      CASE WHEN w.EamcetExpectedQuestions IS NOT NULL THEN IIF(w.UpdatedBy IS NULL, 'calculated', 'admin')
        WHEN MAX(CASE WHEN e.ExamName = N'EAMCET' THEN e.PaperCount END) > 0 THEN 'calculated' ELSE 'unavailable' END AS EamcetSource
    FROM dbo.PyqChapters c
    JOIN dbo.PyqSubjects s ON s.Id = c.SubjectId
    LEFT JOIN dbo.ChapterExamWeightages w ON w.ChapterId = c.Id
    LEFT JOIN Estimates e ON e.ChapterId = c.Id
    GROUP BY s.Id, s.Name, s.Slug, c.Id, c.Name, c.Slug, c.CategoryName, c.CategorySort, c.SortOrder,
      w.JeeMainExpectedQuestions, w.JeeAdvancedExpectedQuestions, w.EamcetExpectedQuestions, w.UpdatedAt, w.UpdatedBy
    ORDER BY s.Id, c.CategorySort, c.SortOrder, c.Id
  `);

  return result.recordset.map((row) => ({
    subjectId: Number(row.SubjectId),
    subject: row.Subject,
    subjectSlug: row.SubjectSlug,
    chapterId: Number(row.ChapterId),
    chapter: row.Chapter,
    chapterSlug: row.ChapterSlug,
    category: row.CategoryName || "",
    categorySort: Number(row.CategorySort),
    sortOrder: Number(row.SortOrder),
    jeeMain: numberOrNull(row.JeeMainExpectedQuestions),
    jeeAdvanced: numberOrNull(row.JeeAdvancedExpectedQuestions),
    eamcet: numberOrNull(row.EamcetExpectedQuestions),
    updatedAt: row.UpdatedAt,
    paperCounts: {
      jeeMain: Number(row.JeeMainPaperCount) || 0,
      jeeAdvanced: Number(row.JeeAdvancedPaperCount) || 0,
      eamcet: Number(row.EamcetPaperCount) || 0,
    },
    sources: {
      jeeMain: row.JeeMainSource,
      jeeAdvanced: row.JeeAdvancedSource,
      eamcet: row.EamcetSource,
    },
  }));
}

export async function saveChapterWeightages(chapters, adminId) {
  const pool = await getDb();
  const transaction = new sql.Transaction(pool);
  await transaction.begin();
  try {
    const chapterRequest = new sql.Request(transaction);
    const chapterParameters = chapters.map((chapter, index) => {
      const parameter = `chapterId${index}`;
      chapterRequest.input(parameter, sql.Int, chapter.chapterId);
      return `@${parameter}`;
    });
    const existing = await chapterRequest.query(
      `SELECT Id FROM dbo.PyqChapters WHERE Id IN (${chapterParameters.join(", ")})`,
    );
    if (existing.recordset.length !== chapters.length) {
      await transaction.rollback();
      return false;
    }

    for (const chapter of chapters) {
      const request = new sql.Request(transaction)
        .input("chapterId", sql.Int, chapter.chapterId)
        .input("hasJeeMain", sql.Bit, Object.hasOwn(chapter, "jeeMain"))
        .input("jeeMain", sql.Decimal(5, 2), chapter.jeeMain ?? null)
        .input("hasJeeAdvanced", sql.Bit, Object.hasOwn(chapter, "jeeAdvanced"))
        .input("jeeAdvanced", sql.Decimal(5, 2), chapter.jeeAdvanced ?? null)
        .input("hasEamcet", sql.Bit, Object.hasOwn(chapter, "eamcet"))
        .input("eamcet", sql.Decimal(5, 2), chapter.eamcet ?? null)
        .input("adminId", sql.Int, adminId);
      await request.query(`
        MERGE dbo.ChapterExamWeightages WITH (HOLDLOCK) AS target
        USING (SELECT @chapterId AS ChapterId) AS source ON target.ChapterId = source.ChapterId
        WHEN MATCHED THEN UPDATE SET
          JeeMainExpectedQuestions = CASE WHEN @hasJeeMain = 1 THEN @jeeMain ELSE target.JeeMainExpectedQuestions END,
          JeeAdvancedExpectedQuestions = CASE WHEN @hasJeeAdvanced = 1 THEN @jeeAdvanced ELSE target.JeeAdvancedExpectedQuestions END,
          EamcetExpectedQuestions = CASE WHEN @hasEamcet = 1 THEN @eamcet ELSE target.EamcetExpectedQuestions END,
          UpdatedAt = SYSUTCDATETIME(),
          UpdatedBy = @adminId
        WHEN NOT MATCHED BY TARGET THEN INSERT
          (ChapterId, JeeMainExpectedQuestions, JeeAdvancedExpectedQuestions, EamcetExpectedQuestions, UpdatedAt, UpdatedBy)
          VALUES (
            @chapterId,
            CASE WHEN @hasJeeMain = 1 THEN @jeeMain ELSE NULL END,
            CASE WHEN @hasJeeAdvanced = 1 THEN @jeeAdvanced ELSE NULL END,
            CASE WHEN @hasEamcet = 1 THEN @eamcet ELSE NULL END,
            SYSUTCDATETIME(), @adminId
          );
      `);
    }
    await transaction.commit();
    return true;
  } catch (error) {
    await transaction.rollback();
    throw error;
  }
}
