import sql from "mssql/msnodesqlv8.js";
import { generateWithGeminiFallback, getGeminiModelChain, hasGeminiApiKey } from "../lib/gemini-fallback.mjs";
import { validateMathContent } from "../lib/question-math.mjs";
import { normalizeQuestionHint } from "../lib/question-hints.mjs";

const limitArg = process.argv.find((argument) => argument.startsWith("--limit="));
const limit = limitArg ? Number(limitArg.slice("--limit=".length)) : 10;
const apply = process.argv.includes("--apply");
const batchSize = 10;

if (!Number.isInteger(limit) || limit < 1 || limit > batchSize) {
  throw new Error(`--limit must be a positive integer from 1 to ${batchSize}.`);
}
if (apply && !hasGeminiApiKey()) throw new Error("GEMINI_API_KEY is required. No hints were generated.");

const config = {
  server: process.env.MSSQL_SERVER || "localhost",
  database: process.env.MSSQL_DATABASE || "JEE_Preparation_Platform",
  driver: process.env.MSSQL_ODBC_DRIVER || "ODBC Driver 18 for SQL Server",
  options: {
    trustedConnection: true,
    encrypt: false,
    instanceName: process.env.MSSQL_INSTANCE || "SQLEXPRESS",
  },
  pool: { max: 1, min: 0, idleTimeoutMillis: 30000 },
};

const pool = await sql.connect(config);

try {
  const pending = await pool.request().input("limit", sql.Int, limit).query(`
    WITH Candidates AS (
      SELECT TOP (@limit) q.Id, q.QuestionText, q.CorrectExplanation, q.UpdatedAt,
        q.TargetExam, q.Difficulty, s.Name AS SubjectName, c.Name AS ChapterName, t.Name AS TopicName,
        COUNT_BIG(*) OVER() AS PendingCount
      FROM dbo.DailyPracticeQuestions q
      JOIN dbo.PyqTopics t ON t.Id=q.TopicId
      JOIN dbo.PyqChapters c ON c.Id=t.ChapterId
      JOIN dbo.PyqSubjects s ON s.Id=c.SubjectId
      WHERE q.Status IN ('Approved', 'Published')
        AND LEN(LTRIM(RTRIM(ISNULL(q.Hint, N'')))) < 10
      ORDER BY q.Id
    )
    SELECT q.*, o.OptionIndex, o.OptionText, o.IsCorrect, o.Explanation AS OptionExplanation
    FROM Candidates q
    LEFT JOIN dbo.DailyPracticeOptions o ON o.QuestionId=q.Id
    ORDER BY q.Id, o.OptionIndex
  `);
  const grouped = new Map();
  for (const row of pending.recordset) {
    if (!grouped.has(Number(row.Id))) {
      grouped.set(Number(row.Id), {
        id: Number(row.Id),
        questionText: row.QuestionText,
        explanation: row.CorrectExplanation,
        updatedAt: row.UpdatedAt,
        subject: row.SubjectName,
        chapter: row.ChapterName,
        topic: row.TopicName,
        targetExam: row.TargetExam,
        difficulty: Number(row.Difficulty),
        options: [],
      });
    }
    if (row.OptionIndex !== null) {
      grouped.get(Number(row.Id)).options.push({
        text: row.OptionText,
        isCorrect: Boolean(row.IsCorrect),
        explanation: row.OptionExplanation || "",
      });
    }
  }
  const questions = [...grouped.values()].slice(0, limit);
  const missingCount = Number(pending.recordset[0]?.PendingCount || 0);
  console.log(`Found ${missingCount} approved or published questions without hints; selected ${questions.length}.`);
  if (!apply || questions.length === 0) {
    if (!apply) console.log("Dry run only. Add --apply to generate hints with Gemini.");
  } else {
    if (questions.some((question) => question.options.length !== 4)) {
      throw new Error("A question is missing one or more options; fix the source data before generating hints.");
    }
    console.log(`Using Gemini models: ${getGeminiModelChain().join(" -> ")}.`);
    let savedCount = 0;
    for (let offset = 0; offset < questions.length; offset += batchSize) {
      const batch = questions.slice(offset, offset + batchSize);
      const prompt = `Generate one concise, specific 1-2 sentence hint for each JEE multiple-choice question in the JSON input.
Guide the student's first reasoning step without revealing the answer, naming the correct option, or repeating the explanation.
Return only JSON in this exact shape: {"hints":[{"questionId":123,"hint":"..."}]}.
Every input questionId must appear exactly once. Do not include markdown.

Input questions:
${JSON.stringify(batch)}`;
      const { response, model } = await generateWithGeminiFallback({
        operation: "Daily Practice hint backfill",
        request: {
          contents: prompt,
          config: {
            responseMimeType: "application/json",
            maxOutputTokens: 2000,
            responseSchema: {
              type: "OBJECT",
              properties: {
                hints: {
                  type: "ARRAY",
                  items: {
                    type: "OBJECT",
                    properties: {
                      questionId: { type: "INTEGER" },
                      hint: { type: "STRING" },
                    },
                    required: ["questionId", "hint"],
                  },
                },
              },
              required: ["hints"],
            },
          },
        },
      });
      if (!response.text) throw new Error("Gemini returned an empty hint response.");

      let generated;
      try {
        generated = JSON.parse(response.text);
      } catch (error) {
        throw new Error(`Gemini returned invalid hint JSON: ${error.message}`);
      }
      if (!Array.isArray(generated?.hints)) throw new Error("Gemini response is missing the hints array.");
      const expected = new Set(batch.map((question) => question.id));
      const hints = new Map();
      for (const item of generated.hints) {
        const id = Number(item?.questionId);
        if (!expected.has(id) || hints.has(id)) throw new Error("Gemini returned a missing, unexpected, or duplicate question ID.");
        const hint = normalizeQuestionHint(item.hint);
        validateMathContent(hint);
        hints.set(id, hint);
      }
      if (hints.size !== expected.size) throw new Error("Gemini did not return a hint for every question in this batch.");

      const updates = batch.map((question) => ({
        questionId: question.id,
        hint: hints.get(question.id),
        questionText: question.questionText,
        explanation: question.explanation,
      }));
      const updateResult = await pool.request()
        .input("updates", sql.NVarChar(sql.MAX), JSON.stringify(updates))
        .query(`
          UPDATE q
          SET Hint = u.Hint, UpdatedAt = SYSUTCDATETIME()
          OUTPUT INSERTED.Id
          FROM dbo.DailyPracticeQuestions q
          JOIN OPENJSON(@updates) WITH (
            QuestionId BIGINT '$.questionId',
            Hint NVARCHAR(1200) '$.hint',
            QuestionText NVARCHAR(MAX) '$.questionText',
            Explanation NVARCHAR(MAX) '$.explanation'
          ) u ON u.QuestionId=q.Id
          WHERE q.Status IN ('Approved', 'Published')
            AND LEN(LTRIM(RTRIM(ISNULL(q.Hint, N'')))) < 10
            AND q.QuestionText=u.QuestionText
            AND q.CorrectExplanation=u.Explanation
        `);
      savedCount += updateResult.recordset.length;
      console.log(`Saved ${updateResult.recordset.length}/${batch.length} hints with ${model}.`);
    }
    console.log(`Backfill complete: ${savedCount}/${questions.length} hints saved.`);
  }
} finally {
  await pool.close();
}
