-- Admin-managed expected question counts by canonical curriculum chapter.
IF OBJECT_ID(N'dbo.ChapterExamWeightages', N'U') IS NULL
CREATE TABLE dbo.ChapterExamWeightages (
  ChapterId INT NOT NULL CONSTRAINT PK_ChapterExamWeightages PRIMARY KEY
    CONSTRAINT FK_ChapterExamWeightages_Chapter REFERENCES dbo.PyqChapters(Id),
  JeeMainExpectedQuestions DECIMAL(5,2) NULL,
  JeeAdvancedExpectedQuestions DECIMAL(5,2) NULL,
  EamcetExpectedQuestions DECIMAL(5,2) NULL,
  UpdatedAt DATETIME2(0) NOT NULL CONSTRAINT DF_ChapterExamWeightages_UpdatedAt DEFAULT SYSUTCDATETIME(),
  UpdatedBy INT NULL CONSTRAINT FK_ChapterExamWeightages_User REFERENCES dbo.Users(Id)
);

IF OBJECT_ID(N'dbo.CK_ChapterExamWeightages_Range', N'C') IS NOT NULL
  ALTER TABLE dbo.ChapterExamWeightages DROP CONSTRAINT CK_ChapterExamWeightages_Range;

UPDATE dbo.ChapterExamWeightages
SET
  JeeMainExpectedQuestions = ROUND(JeeMainExpectedQuestions, 0),
  JeeAdvancedExpectedQuestions = ROUND(JeeAdvancedExpectedQuestions, 0),
  EamcetExpectedQuestions = ROUND(EamcetExpectedQuestions, 0);

ALTER TABLE dbo.ChapterExamWeightages ADD CONSTRAINT CK_ChapterExamWeightages_Range CHECK (
  (JeeMainExpectedQuestions IS NULL OR JeeMainExpectedQuestions BETWEEN 0 AND 100)
  AND (JeeAdvancedExpectedQuestions IS NULL OR JeeAdvancedExpectedQuestions BETWEEN 0 AND 100)
  AND (EamcetExpectedQuestions IS NULL OR EamcetExpectedQuestions BETWEEN 0 AND 100)
  AND (JeeMainExpectedQuestions IS NULL OR JeeMainExpectedQuestions = FLOOR(JeeMainExpectedQuestions))
  AND (JeeAdvancedExpectedQuestions IS NULL OR JeeAdvancedExpectedQuestions = FLOOR(JeeAdvancedExpectedQuestions))
  AND (EamcetExpectedQuestions IS NULL OR EamcetExpectedQuestions = FLOOR(EamcetExpectedQuestions))
);

-- Seed missing chapters from the mean count per distinct year/shift in the available PYQ bank.
-- Null estimates mean the local database has no paper data for that exam yet.
;WITH NormalizedQuestions AS (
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
    CASE WHEN COUNT(p.PaperYear) = 0 THEN NULL
      ELSE CAST(ROUND(AVG(CAST(COALESCE(pc.QuestionCount, 0) AS DECIMAL(8,2))), 0) AS DECIMAL(5,2))
    END AS ExpectedQuestions
  FROM dbo.PyqChapters c
  CROSS JOIN (VALUES (N'JEE Main'), (N'JEE Advanced'), (N'EAMCET')) e(ExamName)
  LEFT JOIN Papers p ON p.ExamName = e.ExamName
  LEFT JOIN PaperChapterCounts pc
    ON pc.ExamName = p.ExamName AND pc.PaperYear = p.PaperYear AND pc.PaperKey = p.PaperKey AND pc.ChapterId = c.Id
  GROUP BY c.Id, e.ExamName
),
PivotedEstimates AS (
  SELECT
    ChapterId,
    MAX(CASE WHEN ExamName = N'JEE Main' THEN ExpectedQuestions END) AS JeeMainExpectedQuestions,
    MAX(CASE WHEN ExamName = N'JEE Advanced' THEN ExpectedQuestions END) AS JeeAdvancedExpectedQuestions,
    MAX(CASE WHEN ExamName = N'EAMCET' THEN ExpectedQuestions END) AS EamcetExpectedQuestions
  FROM Estimates
  GROUP BY ChapterId
)
INSERT INTO dbo.ChapterExamWeightages
  (ChapterId, JeeMainExpectedQuestions, JeeAdvancedExpectedQuestions, EamcetExpectedQuestions, UpdatedAt)
SELECT c.Id, e.JeeMainExpectedQuestions, e.JeeAdvancedExpectedQuestions, e.EamcetExpectedQuestions, SYSUTCDATETIME()
FROM dbo.PyqChapters c
LEFT JOIN PivotedEstimates e ON e.ChapterId = c.Id
WHERE NOT EXISTS (
  SELECT 1 FROM dbo.ChapterExamWeightages existing WHERE existing.ChapterId = c.Id
);
