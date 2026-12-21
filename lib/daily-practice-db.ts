import { getDb, sql } from "@/lib/db";
import { getQuestion } from "@/lib/pyq-db";
import { shuffleQuestionOptions } from "@/lib/question-options.mjs";
import { normalizeGeneratedQuestionText } from "@/lib/daily-practice-generation.mjs";

const QUESTION_SELECT = `q.Id, q.TopicId, q.SubtopicId, q.QuestionText, q.CorrectExplanation, q.Hint, q.Difficulty, q.Status,
  q.SolutionImageFileName, q.SolutionImageMimeType,
  q.TargetExam, q.MetadataJson, q.GenerationBatchId, q.AIModel, q.PromptVersion, q.ReviewedBy, q.ReviewedAt,
  q.PublishedAt, q.RejectionReason, q.CreatedAt, q.UpdatedAt,
  t.Name AS TopicName, c.CategoryName, c.Name AS ChapterName, s.Name AS SubjectName, st.Name AS SubtopicName
  FROM dbo.DailyPracticeQuestions q
  JOIN dbo.PyqTopics t ON t.Id = q.TopicId
  JOIN dbo.PyqChapters c ON c.Id = t.ChapterId
  JOIN dbo.PyqSubjects s ON s.Id = c.SubjectId
  LEFT JOIN dbo.DailyPracticeSubtopics st ON st.Id = q.SubtopicId`;

async function rollbackAfterFailure(transaction, error, operation) {
  try {
    await transaction.rollback();
  } catch (rollbackError) {
    console.error("Daily Practice transaction rollback failed.", {
      operation,
      originalError: error?.message,
      rollbackError: rollbackError?.message,
      code: rollbackError?.code,
    });
  }
}

function mapQuestion(row, options) {
  return {
    id: Number(row.Id),
    topicId: Number(row.TopicId),
    subtopicId: row.SubtopicId === null ? null : Number(row.SubtopicId),
    subject: row.SubjectName,
    category: row.CategoryName,
    chapter: row.ChapterName,
    topic: row.TopicName,
    subtopic: row.SubtopicName || "",
    text: row.QuestionText,
    explanation: row.CorrectExplanation,
    hint: row.Hint || "",
    solutionImageFileName: row.SolutionImageFileName || null,
    solutionImageMimeType: row.SolutionImageMimeType || null,
    solutionImageUrl: row.SolutionImageFileName ? `/api/daily-practice/${Number(row.Id)}/solution-image` : null,
    difficulty: Number(row.Difficulty),
    options: options.filter((option) => Number(option.QuestionId) === Number(row.Id))
      .sort((a, b) => a.OptionIndex - b.OptionIndex)
      .map((option) => ({
        text: option.OptionText,
        isCorrect: Boolean(option.IsCorrect),
        explanation: option.Explanation || "",
      })),
    status: row.Status,
    targetExam: row.TargetExam,
    metadata: row.MetadataJson ? JSON.parse(row.MetadataJson) : null,
    generationBatchId: row.GenerationBatchId,
    aiModel: row.AIModel,
    promptVersion: row.PromptVersion,
    reviewedBy: row.ReviewedBy === null ? null : Number(row.ReviewedBy),
    reviewedAt: row.ReviewedAt,
    publishedAt: row.PublishedAt,
    rejectionReason: row.RejectionReason,
    createdAt: row.CreatedAt,
    updatedAt: row.UpdatedAt,
  };
}

async function loadOptions(pool, ids) {
  if (!ids.length) return [];
  const result = await pool.request().query(
    `SELECT QuestionId, OptionIndex, OptionText, IsCorrect, Explanation
     FROM dbo.DailyPracticeOptions WHERE QuestionId IN (${ids.map(Number).join(",")})`,
  );
  return result.recordset;
}

function getIndiaPracticeDate() {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

export async function listDailyPracticeQuestions({ status, topicId, subjectId, chapterId, page = 1, pageSize = 50 }: {
  status?: string;
  topicId?: number;
  subjectId?: number;
  chapterId?: number;
  page?: number;
  pageSize?: number;
} = {}) {
  const pool = await getDb();
  const request = pool.request().input("offset", sql.Int, (page - 1) * pageSize).input("size", sql.Int, pageSize);
  const filters = [];
  if (status) {
    request.input("status", sql.VarChar(16), status);
    filters.push("q.Status = @status");
  }
  if (topicId) {
    request.input("topicId", sql.Int, topicId);
    filters.push("q.TopicId = @topicId");
  }
  if (subjectId) {
    request.input("subjectId", sql.Int, subjectId);
    filters.push("s.Id = @subjectId");
  }
  if (chapterId) {
    request.input("chapterId", sql.Int, chapterId);
    filters.push("c.Id = @chapterId");
  }
  const where = filters.length ? `WHERE ${filters.join(" AND ")}` : "";
  const selectWithTotal = QUESTION_SELECT.replace(
    "\n  FROM dbo.DailyPracticeQuestions",
    ", COUNT(*) OVER() AS Total\n  FROM dbo.DailyPracticeQuestions",
  );
  const result = await request.query(
    `SELECT ${selectWithTotal} ${where}
     ORDER BY q.CreatedAt DESC, q.Id DESC OFFSET @offset ROWS FETCH NEXT @size ROWS ONLY`,
  );
  const options = await loadOptions(pool, result.recordset.map((row) => row.Id));
  return {
    total: Number(result.recordset[0]?.Total ?? 0),
    questions: result.recordset.map((row) => mapQuestion(row, options)),
  };
}

export async function getDailyPracticeQuestion(id, {
  publishedOnly = false,
  subjectId,
}: {
  publishedOnly?: boolean;
  subjectId?: number;
} = {}) {
  const pool = await getDb();
  const request = pool.request().input("id", sql.BigInt, id);
  if (subjectId) request.input("subjectId", sql.Int, subjectId);
  const result = await request.query(
    `SELECT ${QUESTION_SELECT} WHERE q.Id = @id ${subjectId ? "AND s.Id = @subjectId" : ""} ${publishedOnly ? "AND q.Status = 'Published'" : ""}`,
  );
  if (!result.recordset[0]) return null;
  const options = await loadOptions(pool, [id]);
  return mapQuestion(result.recordset[0], options);
}

export async function deletePublishedDailyPracticeQuestions(ids: number[]) {
  const pool = await getDb();
  const transaction = new sql.Transaction(pool);
  let transactionStarted = false;
  try {
    await transaction.begin(sql.ISOLATION_LEVEL.REPEATABLE_READ);
    transactionStarted = true;

    const practiceDate = getIndiaPracticeDate();
    const snapshotResult = await new sql.Request(transaction)
      .input("practiceDate", sql.Date, practiceDate)
      .query(`SELECT QuestionsJson
        FROM dbo.DailyPracticeQuestionSetSnapshots WITH (UPDLOCK, HOLDLOCK)
        WHERE PracticeDate=@practiceDate`);
    const snapshotRow = snapshotResult.recordset[0];

    const idsJson = JSON.stringify(ids);
    const questionsResult = await new sql.Request(transaction)
      .input("ids", sql.NVarChar(sql.MAX), idsJson)
      .query(`SELECT Id, Status, SolutionImageFileName
        FROM dbo.DailyPracticeQuestions WITH (UPDLOCK, HOLDLOCK)
        WHERE Id IN (SELECT TRY_CONVERT(BIGINT, [value]) FROM OPENJSON(@ids))`);
    const questionsById = new Map(questionsResult.recordset.map((row) => [Number(row.Id), row]));
    const missingIds = ids.filter((id) => !questionsById.has(id));
    const notPublishedIds = ids.filter((id) => questionsById.has(id) && questionsById.get(id).Status !== "Published");
    if (missingIds.length || notPublishedIds.length) {
      await transaction.rollback();
      transactionStarted = false;
      return { missingIds, notPublishedIds, solutionImageFileNames: [] };
    }

    await new sql.Request(transaction)
      .input("ids", sql.NVarChar(sql.MAX), idsJson)
      .query(`DELETE FROM dbo.DailyPracticeAttempts
        WHERE QuestionId IN (SELECT TRY_CONVERT(BIGINT, [value]) FROM OPENJSON(@ids))`);
    const deleteResult = await new sql.Request(transaction)
      .input("ids", sql.NVarChar(sql.MAX), idsJson)
      .query(`DELETE FROM dbo.DailyPracticeQuestions
        WHERE Status='Published'
          AND Id IN (SELECT TRY_CONVERT(BIGINT, [value]) FROM OPENJSON(@ids))`);
    if (deleteResult.rowsAffected[0] !== ids.length) {
      throw new Error("One or more published questions could not be deleted.");
    }

    if (snapshotRow) {
      const snapshot = JSON.parse(snapshotRow.QuestionsJson);
      if (!Array.isArray(snapshot.questions)) {
        throw new Error("The current Daily Practice snapshot has an invalid question list.");
      }
      const deletedIds = new Set(ids);
      const originalQuestionCount = snapshot.questions.length;
      snapshot.questions = snapshot.questions.filter((question) =>
        question.source !== "daily" || !deletedIds.has(Number(question.id)));
      if (snapshot.questions.length !== originalQuestionCount) {
        if (Array.isArray(snapshot.availability)) {
          snapshot.availability = snapshot.availability.map((entry) => ({
            ...entry,
            count: snapshot.questions.filter((question) => question.subject === entry.subject).length,
          }));
          snapshot.complete = snapshot.availability.every((entry) => entry.count === entry.required);
        }
        await new sql.Request(transaction)
          .input("practiceDate", sql.Date, practiceDate)
          .input("questionsJson", sql.NVarChar(sql.MAX), JSON.stringify(snapshot))
          .query(`UPDATE dbo.DailyPracticeQuestionSetSnapshots
            SET QuestionsJson=@questionsJson
            WHERE PracticeDate=@practiceDate`);
      }
    }

    await transaction.commit();
    transactionStarted = false;
    return {
      missingIds: [],
      notPublishedIds: [],
      solutionImageFileNames: questionsResult.recordset
        .map((row) => row.SolutionImageFileName)
        .filter(Boolean),
    };
  } catch (error) {
    if (transactionStarted) await rollbackAfterFailure(transaction, error, "deletePublishedDailyPracticeQuestions");
    throw error;
  }
}

export async function getDailyPracticeQuestionTexts(topicId) {
  const pool = await getDb();
  const result = await pool.request()
    .input("topicId", sql.Int, topicId)
    .query("SELECT QuestionText FROM dbo.DailyPracticeQuestions WHERE TopicId = @topicId");
  return result.recordset.map((row) => row.QuestionText);
}

async function saveSubtopic(transaction, topicId, name) {
  const normalized = String(name || "").trim();
  if (!normalized) return null;
  if (normalized.length > 150) throw new Error("Subtopic name must be 150 characters or fewer.");
  const request = new sql.Request(transaction);
  const result = await request.input("topicId", sql.Int, topicId).input("name", sql.NVarChar(150), normalized)
    .query(`IF NOT EXISTS (
        SELECT 1 FROM dbo.DailyPracticeSubtopics WITH (UPDLOCK, HOLDLOCK)
        WHERE TopicId = @topicId AND Name = @name
      )
      INSERT INTO dbo.DailyPracticeSubtopics (TopicId, Name) VALUES (@topicId, @name);
      SELECT Id FROM dbo.DailyPracticeSubtopics WHERE TopicId = @topicId AND Name = @name;`);
  return Number(result.recordset[0].Id);
}

export async function createGeneratedQuestions({ questions, topicId, subtopic, generationBatchId, aiModel, promptVersion }) {
  const pool = await getDb();
  const transaction = new sql.Transaction(pool);
  let transactionStarted = false;
  let operation = "begin transaction";
  const startedAt = Date.now();
  try {
    await transaction.begin();
    transactionStarted = true;
    operation = "check duplicate questions";
    const existingQuestions = await new sql.Request(transaction)
      .input("topicId", sql.Int, topicId)
      .query(`SELECT QuestionText
        FROM dbo.DailyPracticeQuestions WITH (UPDLOCK, HOLDLOCK)
        WHERE TopicId = @topicId`);
    const seenQuestions = new Set(existingQuestions.recordset.map((row) => normalizeGeneratedQuestionText(row.QuestionText)));
    for (const question of questions) {
      const questionKey = normalizeGeneratedQuestionText(question.text);
      if (seenQuestions.has(questionKey)) {
        const error = Object.assign(new Error("A matching question already exists for this topic. Please generate a new set."), {
          code: "DAILY_PRACTICE_DUPLICATE_QUESTION",
        });
        throw error;
      }
      seenQuestions.add(questionKey);
    }
    operation = "resolve subtopic";
    const subtopicId = await saveSubtopic(transaction, topicId, subtopic);
    const questionRows = questions.map((question, index) => ({
      questionKey: String(index),
      ...question,
      options: shuffleQuestionOptions(question.options),
    }));
    const ids = [];
    const optionRows = [];
    for (const [questionIndex, question] of questionRows.entries()) {
      operation = `insert question ${questionIndex + 1}/${questionRows.length}`;
      const inserted = await new sql.Request(transaction)
        .input("topicId", sql.Int, topicId)
        .input("subtopicId", sql.Int, subtopicId)
        .input("text", sql.NVarChar(sql.MAX), question.text)
        .input("explanation", sql.NVarChar(sql.MAX), question.explanation)
        .input("hint", sql.NVarChar(1200), question.hint)
        .input("difficulty", sql.TinyInt, question.difficulty)
        .input("targetExam", sql.NVarChar(30), question.targetExam)
        .input("metadata", sql.NVarChar(sql.MAX), JSON.stringify(question.metadata))
        .input("batchId", sql.UniqueIdentifier, generationBatchId)
        .input("aiModel", sql.NVarChar(100), aiModel)
        .input("promptVersion", sql.NVarChar(40), promptVersion)
        .query(`INSERT INTO dbo.DailyPracticeQuestions
          (TopicId, SubtopicId, QuestionText, CorrectExplanation, Hint, Difficulty, Status, TargetExam,
            MetadataJson, GenerationBatchId, AIModel, PromptVersion)
          OUTPUT INSERTED.Id
          VALUES (@topicId, @subtopicId, @text, @explanation, @hint, @difficulty, 'PendingReview', @targetExam,
            @metadata, @batchId, @aiModel, @promptVersion)`);
      const questionId = Number(inserted.recordset[0].Id);
      ids.push(questionId);
      for (const [optionIndex, option] of question.options.entries()) {
        optionRows.push({
          questionId,
          optionIndex,
          text: option.text,
          isCorrect: option.isCorrect,
          explanation: option.explanation || "",
        });
      }
    }

    if (optionRows.length) {
      operation = "insert question options";
      await new sql.Request(transaction)
        .input("options", sql.NVarChar(sql.MAX), JSON.stringify(optionRows))
        .query(`INSERT INTO dbo.DailyPracticeOptions (QuestionId, OptionIndex, OptionText, IsCorrect, Explanation)
          SELECT QuestionId, OptionIndex, OptionText, IsCorrect, NULLIF(Explanation, N'')
          FROM OPENJSON(@options) WITH (
            QuestionId BIGINT '$.questionId',
            OptionIndex TINYINT '$.optionIndex',
            OptionText NVARCHAR(MAX) '$.text',
            IsCorrect BIT '$.isCorrect',
            Explanation NVARCHAR(MAX) '$.explanation'
          )`);
    }

    operation = "commit transaction";
    await transaction.commit();
    transactionStarted = false;
    console.info("Daily Practice question persistence completed.", {
      questionCount: ids.length,
      optionCount: optionRows.length,
      durationMs: Date.now() - startedAt,
    });
    return ids;
  } catch (error) {
    if (error && typeof error === "object") error.dailyPracticeOperation = operation;
    console.error("Daily Practice question persistence failed.", {
      operation,
      durationMs: Date.now() - startedAt,
      code: error?.code,
      message: error?.message,
    });
    if (transactionStarted) await rollbackAfterFailure(transaction, error, "createGeneratedQuestions");
    throw error;
  }
}

export async function saveDailyPracticeQuestion(id, question, {
  solutionImage = null,
  clearSolutionImage = false,
  subjectId,
}: {
  solutionImage?: { fileName: string; mimeType: string } | null;
  clearSolutionImage?: boolean;
  subjectId?: number;
} = {}) {
  const pool = await getDb();
  const transaction = new sql.Transaction(pool);
  let transactionStarted = false;
  try {
    await transaction.begin();
    transactionStarted = true;
    if (subjectId) {
      const scopeResult = await new sql.Request(transaction)
        .input("id", sql.BigInt, id)
        .input("topicId", sql.Int, question.topicId)
        .input("subjectId", sql.Int, subjectId)
        .query(`SELECT q.Id
          FROM dbo.DailyPracticeQuestions q WITH (UPDLOCK, HOLDLOCK)
          JOIN dbo.PyqTopics currentTopic ON currentTopic.Id=q.TopicId
          JOIN dbo.PyqChapters currentChapter ON currentChapter.Id=currentTopic.ChapterId
          WHERE q.Id=@id AND currentChapter.SubjectId=@subjectId
            AND EXISTS (
              SELECT 1
              FROM dbo.PyqTopics targetTopic
              JOIN dbo.PyqChapters targetChapter ON targetChapter.Id=targetTopic.ChapterId
              WHERE targetTopic.Id=@topicId AND targetChapter.SubjectId=@subjectId
            )`);
      if (!scopeResult.recordset.length) throw new Error("Question not found or outside the assigned subject.");
    }
    const subtopicId = await saveSubtopic(transaction, question.topicId, question.subtopic);
    const updateSolutionImage = Boolean(solutionImage || clearSolutionImage);
    const updateRequest = new sql.Request(transaction).input("id", sql.BigInt, id)
      .input("topicId", sql.Int, question.topicId)
      .input("subtopicId", sql.Int, subtopicId)
      .input("text", sql.NVarChar(sql.MAX), question.text.trim())
      .input("explanation", sql.NVarChar(sql.MAX), question.explanation.trim())
      .input("hint", sql.NVarChar(1200), question.hint.trim())
      .input("difficulty", sql.TinyInt, question.difficulty)
      .input("targetExam", sql.NVarChar(30), question.targetExam || null)
      .input("setSolutionImage", sql.Bit, updateSolutionImage ? 1 : 0)
      .input("solutionImageFileName", sql.NVarChar(255), solutionImage?.fileName || null)
      .input("solutionImageMimeType", sql.NVarChar(100), solutionImage?.mimeType || null);
    if (subjectId) updateRequest.input("subjectId", sql.Int, subjectId);
    const result = await updateRequest.query(`UPDATE dbo.DailyPracticeQuestions
        SET TopicId=@topicId, SubtopicId=@subtopicId, QuestionText=@text, CorrectExplanation=@explanation, Hint=@hint,
          Difficulty=@difficulty, TargetExam=@targetExam,
          SolutionImageFileName=CASE WHEN @setSolutionImage=1 THEN @solutionImageFileName ELSE SolutionImageFileName END,
          SolutionImageMimeType=CASE WHEN @setSolutionImage=1 THEN @solutionImageMimeType ELSE SolutionImageMimeType END,
          Status='PendingReview', ReviewedBy=NULL, ReviewedAt=NULL,
          PublishedAt=NULL, RejectionReason=NULL, UpdatedAt=SYSUTCDATETIME()
        WHERE Id=@id ${subjectId ? `AND EXISTS (
          SELECT 1
          FROM dbo.PyqTopics targetTopic
          JOIN dbo.PyqChapters targetChapter ON targetChapter.Id=targetTopic.ChapterId
          WHERE targetTopic.Id=@topicId AND targetChapter.SubjectId=@subjectId
        )` : ""};
        SELECT @@ROWCOUNT AS Updated;`);
    if (!Number(result.recordset[0]?.Updated)) throw new Error("Question not found.");
    await new sql.Request(transaction).input("id", sql.BigInt, id)
      .query("DELETE FROM dbo.DailyPracticeOptions WHERE QuestionId=@id");
    for (const [index, option] of question.options.entries()) {
      await new sql.Request(transaction)
        .input("questionId", sql.BigInt, id)
        .input("index", sql.TinyInt, index)
        .input("text", sql.NVarChar(sql.MAX), option.text.trim())
        .input("correct", sql.Bit, option.isCorrect ? 1 : 0)
        .input("optionExplanation", sql.NVarChar(sql.MAX), option.explanation?.trim() || null)
        .query(`INSERT INTO dbo.DailyPracticeOptions (QuestionId, OptionIndex, OptionText, IsCorrect, Explanation)
          VALUES (@questionId, @index, @text, @correct, @optionExplanation)`);
    }
    await transaction.commit();
    transactionStarted = false;
  } catch (error) {
    if (transactionStarted) await rollbackAfterFailure(transaction, error, "saveDailyPracticeQuestion");
    throw error;
  }
}

export async function setDailyPracticeStatus(id, status, adminId, rejectionReason = null, subjectId?: number) {
  const pool = await getDb();
  const request = pool.request().input("id", sql.BigInt, id).input("status", sql.VarChar(16), status)
    .input("adminId", sql.Int, adminId).input("reason", sql.NVarChar(500), rejectionReason)
    .input("subjectId", sql.Int, subjectId ?? null);
  const result = await request.query(`UPDATE q
      SET Status=@status, ReviewedBy=@adminId, ReviewedAt=SYSUTCDATETIME(),
        PublishedAt=CASE WHEN @status='Published' THEN SYSUTCDATETIME() ELSE NULL END,
        RejectionReason=@reason, UpdatedAt=SYSUTCDATETIME()
      FROM dbo.DailyPracticeQuestions q
      JOIN dbo.PyqTopics t ON t.Id=q.TopicId
      JOIN dbo.PyqChapters c ON c.Id=t.ChapterId
      WHERE q.Id=@id AND (@subjectId IS NULL OR c.SubjectId=@subjectId)`);
  if (!result.rowsAffected[0]) {
    if (subjectId) return false;
    throw new Error("Question not found.");
  }
  return true;
}

export async function publishAllApprovedDailyPracticeQuestions(adminId, subjectId?: number) {
  const pool = await getDb();
  const result = await pool.request().input("adminId", sql.Int, adminId)
    .input("subjectId", sql.Int, subjectId ?? null).query(`
    DECLARE @MissingHintCount INT = (
      SELECT COUNT(*) FROM dbo.DailyPracticeQuestions q
      JOIN dbo.PyqTopics t ON t.Id=q.TopicId
      JOIN dbo.PyqChapters c ON c.Id=t.ChapterId
      WHERE q.Status='Approved' AND (@subjectId IS NULL OR c.SubjectId=@subjectId)
        AND LEN(LTRIM(RTRIM(ISNULL(q.Hint, N'')))) < 10
    );
    IF @MissingHintCount > 0
      SELECT 0 AS PublishedCount, @MissingHintCount AS MissingHintCount;
    ELSE
    BEGIN
      UPDATE q
      SET Status='Published', ReviewedBy=@adminId, ReviewedAt=SYSUTCDATETIME(),
        PublishedAt=SYSUTCDATETIME(), UpdatedAt=SYSUTCDATETIME()
      FROM dbo.DailyPracticeQuestions q
      JOIN dbo.PyqTopics t ON t.Id=q.TopicId
      JOIN dbo.PyqChapters c ON c.Id=t.ChapterId
      WHERE q.Status='Approved' AND (@subjectId IS NULL OR c.SubjectId=@subjectId);
      SELECT @@ROWCOUNT AS PublishedCount, 0 AS MissingHintCount;
    END
  `);
  return {
    publishedCount: Number(result.recordset[0]?.PublishedCount || 0),
    missingHintCount: Number(result.recordset[0]?.MissingHintCount || 0),
  };
}

export async function listPublishedDailyPracticeQuestions(limit = 9) {
  const pool = await getDb();
  const practiceDate = getIndiaPracticeDate();
  const transaction = new sql.Transaction(pool);
  let transactionStarted = false;
  try {
    // The date-key HOLDLOCK serializes snapshot creation without locking question ranges against writers.
    await transaction.begin(sql.ISOLATION_LEVEL.REPEATABLE_READ);
    transactionStarted = true;
    const snapshotResult = await new sql.Request(transaction)
      .input("practiceDate", sql.Date, practiceDate)
      .query(`SELECT QuestionsJson
        FROM dbo.DailyPracticeQuestionSetSnapshots WITH (UPDLOCK, HOLDLOCK)
        WHERE PracticeDate=@practiceDate`);
    if (snapshotResult.recordset[0]) {
      const snapshot = JSON.parse(snapshotResult.recordset[0].QuestionsJson);
      const subjectOrder = ["Physics", "Chemistry", "Mathematics"];
      snapshot.questions = (snapshot.questions || []).sort((left, right) => {
        return subjectOrder.indexOf(left.subject) - subjectOrder.indexOf(right.subject);
      });
      const dailyIds = [...new Set((snapshot.questions || [])
        .filter((question) => question.source === "daily" && Number.isSafeInteger(Number(question.id)))
        .map((question) => Number(question.id)))];
      const pyqIds = [...new Set((snapshot.questions || [])
        .filter((question) => question.source === "pyq" && Number.isSafeInteger(Number(question.id)))
        .map((question) => Number(question.id)))];
      const hints = new Map();
      if (dailyIds.length) {
        const result = await new sql.Request(transaction)
          .input("ids", sql.NVarChar(sql.MAX), JSON.stringify(dailyIds))
          .query(`SELECT Id, Hint FROM dbo.DailyPracticeQuestions
            WHERE Id IN (SELECT TRY_CONVERT(BIGINT, [value]) FROM OPENJSON(@ids))`);
        for (const row of result.recordset) hints.set(`daily:${Number(row.Id)}`, row.Hint || "");
      }
      if (pyqIds.length) {
        const result = await new sql.Request(transaction)
          .input("ids", sql.NVarChar(sql.MAX), JSON.stringify(pyqIds))
          .query(`SELECT Id, Hint FROM dbo.PyqQuestions
            WHERE Id IN (SELECT TRY_CONVERT(INT, [value]) FROM OPENJSON(@ids))`);
        for (const row of result.recordset) hints.set(`pyq:${Number(row.Id)}`, row.Hint || "");
      }
      for (const question of snapshot.questions || []) {
        question.hint = hints.get(`${question.source}:${Number(question.id)}`) || "";
      }
      await transaction.commit();
      transactionStarted = false;
      return snapshot;
    }

    const result = await new sql.Request(transaction)
      .input("practiceDate", sql.Date, practiceDate)
      .input("perSubject", sql.Int, Math.min(3, limit))
      .query(
        `WITH QuestionPool AS (
          SELECT N'daily' AS Source, q.Id, q.TopicId, q.SubtopicId, q.QuestionText, q.CorrectExplanation, q.Hint,
            q.Difficulty, q.TargetExam, CAST(NULL AS SMALLINT) AS ExamYear, CAST(NULL AS NVARCHAR(60)) AS Shift,
            CAST(NULL AS NVARCHAR(500)) AS ImageUrl, 'MCQ' AS QuestionType,
            s.Id AS SubjectId, s.Name AS SubjectName, c.CategoryName, c.Name AS ChapterName, t.Name AS TopicName, st.Name AS SubtopicName
          FROM dbo.DailyPracticeQuestions q
          JOIN dbo.PyqTopics t ON t.Id=q.TopicId
          JOIN dbo.PyqChapters c ON c.Id=t.ChapterId
          JOIN dbo.PyqSubjects s ON s.Id=c.SubjectId
          LEFT JOIN dbo.DailyPracticeSubtopics st ON st.Id=q.SubtopicId
          WHERE q.Status='Published'
          UNION ALL
          SELECT N'pyq' AS Source, CAST(q.Id AS BIGINT), q.TopicId, CAST(NULL AS INT), q.QuestionText, q.Explanation, q.Hint,
            q.Difficulty, q.Exam, q.[Year], q.Shift, q.QuestionImageUrl, q.QuestionType,
            s.Id, s.Name, c.CategoryName, c.Name, t.Name, CAST(NULL AS NVARCHAR(150))
          FROM dbo.PyqQuestions q
          JOIN dbo.PyqTopics t ON t.Id=q.TopicId
          JOIN dbo.PyqChapters c ON c.Id=t.ChapterId
          JOIN dbo.PyqSubjects s ON s.Id=c.SubjectId
          WHERE q.Status='Published' AND q.QuestionType='MCQ'
            AND (SELECT COUNT(*) FROM dbo.PyqOptions o WHERE o.QuestionId=q.Id)=4
            AND (SELECT COUNT(*) FROM dbo.PyqOptions o WHERE o.QuestionId=q.Id AND o.IsCorrect=1)=1
        ), Deduplicated AS (
          SELECT *, ROW_NUMBER() OVER (
            PARTITION BY SubjectId, HASHBYTES('SHA2_256', UPPER(LTRIM(RTRIM(QuestionText))))
            ORDER BY Source, Id
          ) AS DuplicateRank
          FROM QuestionPool
          WHERE SubjectName IN (N'Physics', N'Chemistry', N'Mathematics')
        ), Ranked AS (
          SELECT *, COUNT(*) OVER (PARTITION BY SubjectId) AS AvailableCount,
            ROW_NUMBER() OVER (
              PARTITION BY SubjectId
              ORDER BY HASHBYTES('SHA2_256', CONCAT(Source, ':', Id)), Source, Id
            ) AS PoolRank
          FROM Deduplicated
          WHERE DuplicateRank=1
        ), Rotated AS (
          SELECT *, ((DATEDIFF(day, CONVERT(date, '20000101'), @practiceDate) * @perSubject) % AvailableCount) AS StartRank
          FROM Ranked
        )
        SELECT Source, Id, TopicId, SubtopicId, QuestionText, CorrectExplanation, Hint, Difficulty, TargetExam,
          ExamYear, Shift, ImageUrl, QuestionType, SubjectId, SubjectName, CategoryName, ChapterName, TopicName, SubtopicName, AvailableCount
        FROM Rotated
        WHERE ((PoolRank - 1 - StartRank + AvailableCount) % AvailableCount) < @perSubject
        ORDER BY CASE SubjectName
          WHEN N'Physics' THEN 0
          WHEN N'Chemistry' THEN 1
          WHEN N'Mathematics' THEN 2
        END, PoolRank`,
      );
    const dailyIds = result.recordset.filter((row) => row.Source === "daily").map((row) => row.Id);
    const pyqIds = result.recordset.filter((row) => row.Source === "pyq").map((row) => Number(row.Id));
    const dailyOptions = dailyIds.length
      ? (await new sql.Request(transaction).query(
        `SELECT QuestionId, OptionIndex, OptionText, IsCorrect, Explanation
         FROM dbo.DailyPracticeOptions WHERE QuestionId IN (${dailyIds.map(Number).join(",")})`,
      )).recordset
      : [];
    const pyqOptions = pyqIds.length
      ? (await new sql.Request(transaction).query(
        `SELECT QuestionId, OptionIndex, OptionText, IsCorrect
         FROM dbo.PyqOptions WHERE QuestionId IN (${pyqIds.join(",")})`,
      )).recordset
      : [];
    const selectedQuestions = result.recordset.map((row) => {
      const options = row.Source === "daily" ? dailyOptions : pyqOptions;
      const mapped: Record<string, any> = row.Source === "daily"
        ? mapQuestion({
          ...row,
          QuestionType: row.QuestionType,
          CorrectExplanation: row.CorrectExplanation,
          Status: "Published",
          Year: row.ExamYear,
          Exam: row.TargetExam,
        }, options)
        : {
          id: Number(row.Id),
          topicId: Number(row.TopicId),
          subject: row.SubjectName,
          category: row.CategoryName,
          chapter: row.ChapterName,
          topic: row.TopicName,
          subtopic: "",
          text: row.QuestionText,
          explanation: row.CorrectExplanation,
          hint: row.Hint || "",
          difficulty: Number(row.Difficulty) || 2,
          targetExam: row.TargetExam,
          year: row.ExamYear === null ? null : Number(row.ExamYear),
          shift: row.Shift,
          imageUrl: row.ImageUrl,
          options: options.filter((option) => Number(option.QuestionId) === Number(row.Id))
            .sort((a, b) => a.OptionIndex - b.OptionIndex)
            .map((option) => ({ text: option.OptionText, isCorrect: Boolean(option.IsCorrect), explanation: "" })),
        };
      return {
        id: mapped.id,
        source: row.Source,
        subjectId: Number(row.SubjectId),
        topicId: mapped.topicId,
        subject: mapped.subject,
        category: mapped.category,
        chapter: mapped.chapter,
        topic: mapped.topic,
        subtopic: mapped.subtopic || "",
        text: mapped.text,
        hint: mapped.hint || "",
        difficulty: mapped.difficulty,
        targetExam: mapped.targetExam,
        year: mapped.year ?? null,
        shift: mapped.shift || null,
        imageUrl: mapped.imageUrl || null,
        options: mapped.options.map(({ text }) => text),
        availableForSubject: Number(row.AvailableCount),
      };
    });
    const availability = ["Physics", "Chemistry", "Mathematics"].map((subject) => {
      const questions = selectedQuestions.filter((question) => question.subject === subject);
      return { subject, count: questions.length, available: questions[0]?.availableForSubject || 0, required: 3 };
    });
    const snapshot = {
      practiceDate,
      questions: selectedQuestions,
      availability,
      complete: availability.every((entry) => entry.count === entry.required),
    };
    await new sql.Request(transaction)
      .input("practiceDate", sql.Date, practiceDate)
      .input("questionsJson", sql.NVarChar(sql.MAX), JSON.stringify(snapshot))
      .query(`INSERT INTO dbo.DailyPracticeQuestionSetSnapshots (PracticeDate, QuestionsJson)
        VALUES (@practiceDate, @questionsJson)`);
    await transaction.commit();
    transactionStarted = false;
    return snapshot;
  } catch (error) {
    if (transactionStarted) await rollbackAfterFailure(transaction, error, "listPublishedDailyPracticeQuestions");
    throw error;
  }
}

export async function recordDailyPracticeAttempt(userId, questionId, selectedOption, source = "daily") {
  if (source === "pyq") {
    const question = await getQuestion(Number(questionId));
    if (!question || question.status !== "Published" || question.type !== "MCQ") return null;
    if (!Number.isInteger(selectedOption) || selectedOption < 0 || selectedOption > 3) {
      throw new Error("Select one of the four answer options.");
    }
    if (!question.options[selectedOption]) throw new Error("Selected option is unavailable.");
    const isCorrect = question.correct.includes(selectedOption);
    const pool = await getDb();
    await pool.request().input("userId", sql.Int, userId).input("questionId", sql.Int, Number(questionId))
      .input("answer", sql.NVarChar(100), String(selectedOption)).input("correct", sql.Bit, isCorrect ? 1 : 0)
      .query("INSERT INTO dbo.PyqAttempts (UserId, QuestionId, Answer, IsCorrect) VALUES (@userId, @questionId, @answer, @correct)");
    return {
      isCorrect,
      correctOption: question.correct[0],
      explanation: question.explanation,
      optionExplanations: [],
    };
  }
  if (source !== "daily") throw new Error("Invalid question source.");
  const pool = await getDb();
  const question = await getDailyPracticeQuestion(questionId, { publishedOnly: true });
  if (!question) return null;
  if (!Number.isInteger(selectedOption) || selectedOption < 0 || selectedOption > 3) {
    throw new Error("Select one of the four answer options.");
  }
  const option = question.options[selectedOption];
  if (!option) throw new Error("Selected option is unavailable.");
  const isCorrect = option.isCorrect;
  await pool.request().input("userId", sql.Int, userId).input("questionId", sql.BigInt, questionId)
    .input("selected", sql.TinyInt, selectedOption).input("correct", sql.Bit, isCorrect ? 1 : 0)
    .query(`INSERT INTO dbo.DailyPracticeAttempts (UserId, QuestionId, SelectedOption, IsCorrect)
      VALUES (@userId, @questionId, @selected, @correct)`);
  return {
    isCorrect,
    correctOption: question.options.findIndex((entry) => entry.isCorrect),
    explanation: question.explanation,
    solutionImageUrl: question.solutionImageUrl,
    optionExplanations: question.options.map((entry) => entry.explanation),
  };
}

export async function getDailyPracticeCounts(subjectId?: number) {
  const pool = await getDb();
  const request = pool.request();
  if (subjectId) request.input("subjectId", sql.Int, subjectId);
  const result = await request.query(`SELECT q.Status, COUNT(*) AS Total
    FROM dbo.DailyPracticeQuestions q
    ${subjectId ? `JOIN dbo.PyqTopics t ON t.Id=q.TopicId
      JOIN dbo.PyqChapters c ON c.Id=t.ChapterId` : ""}
    ${subjectId ? "WHERE c.SubjectId=@subjectId" : ""}
    GROUP BY q.Status`);
  return Object.fromEntries(result.recordset.map((row) => [row.Status, Number(row.Total)]));
}

export async function getDailyPracticeSubtopics(subjectId?: number) {
  const pool = await getDb();
  const request = pool.request();
  if (subjectId) request.input("subjectId", sql.Int, subjectId);
  const result = await request.query(`SELECT st.Id, st.TopicId, st.Name
    FROM dbo.DailyPracticeSubtopics st
    ${subjectId ? `JOIN dbo.PyqTopics t ON t.Id=st.TopicId
      JOIN dbo.PyqChapters c ON c.Id=t.ChapterId
      WHERE c.SubjectId=@subjectId` : ""}
    ORDER BY st.TopicId, st.Name`);
  return result.recordset.map((row) => ({ id: Number(row.Id), topicId: Number(row.TopicId), name: row.Name }));
}
