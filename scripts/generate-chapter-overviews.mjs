import sql from "mssql/msnodesqlv8.js";
import { validateChapterOverview } from "../lib/chapter-overview-validation.mjs";
import { generateWithGeminiFallback, getGeminiModelChain, hasGeminiApiKey } from "../lib/gemini-fallback.mjs";

if (!hasGeminiApiKey()) throw new Error("GEMINI_API_KEY is required to generate chapter overviews.");

const promptVersion = "chapter-overview-v1";
const limitArg = process.argv.find((argument) => argument.startsWith("--limit="));
const limit = limitArg ? Number(limitArg.slice("--limit=".length)) : Infinity;
const chaptersOnly = process.argv.includes("--chapters-only");
if (!(limit === Infinity || (Number.isInteger(limit) && limit > 0))) {
  throw new Error("--limit must be a positive integer.");
}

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
  const pendingResult = await pool.request().query(`
    SELECT TargetType, ChapterId, TopicId, SubjectName, ChapterName, TopicName, CategoryName
    FROM (
      SELECT
        CAST('chapter' AS VARCHAR(8)) AS TargetType,
        c.Id AS ChapterId,
        CAST(NULL AS INT) AS TopicId,
        s.Name AS SubjectName,
        c.Name AS ChapterName,
        CAST(NULL AS NVARCHAR(200)) AS TopicName,
        c.CategoryName
      FROM dbo.PyqChapters c
      INNER JOIN dbo.PyqSubjects s ON s.Id = c.SubjectId
      WHERE NOT EXISTS (
        SELECT 1 FROM dbo.ChapterOverviews o
        WHERE o.ChapterId = c.Id AND o.TopicId IS NULL
      )
      UNION ALL
      SELECT
        CAST('topic' AS VARCHAR(8)),
        c.Id,
        t.Id,
        s.Name,
        c.Name,
        t.Name,
        c.CategoryName
      FROM dbo.PyqTopics t
      INNER JOIN dbo.PyqChapters c ON c.Id = t.ChapterId
      INNER JOIN dbo.PyqSubjects s ON s.Id = c.SubjectId
      WHERE NOT EXISTS (
        SELECT 1 FROM dbo.ChapterOverviews o
        WHERE o.TopicId = t.Id AND o.ChapterId IS NULL
      )
    ) pending
    ORDER BY SubjectName, ChapterName, TargetType, TopicName;
  `);
  const pendingTargets = chaptersOnly
    ? pendingResult.recordset.filter((target) => target.TargetType === "chapter")
    : pendingResult.recordset;
  const targets = pendingTargets.slice(0, limit);
  console.log(`Generating ${targets.length} of ${pendingTargets.length} missing ${chaptersOnly ? "chapter " : ""}overviews with Gemini models: ${getGeminiModelChain().join(" -> ")}.`);

  for (const [index, target] of targets.entries()) {
    const isTopic = target.TargetType === "topic";
    const focus = isTopic
      ? `Create a focused JEE Main and JEE Advanced revision overview for the topic "${target.TopicName}" in the chapter "${target.ChapterName}" (${target.CategoryName}) for ${target.SubjectName}. Stay within this exact topic.`
      : `Create a focused JEE Main and JEE Advanced revision overview for the chapter "${target.ChapterName}" (${target.CategoryName}) in ${target.SubjectName}.`;
    const prompt = `${focus}

Use correct, standard scientific and mathematical notation. Keep the summary concise (about 80-140 words), concepts and key points practical for revision, and include only relevant formulas. Return only JSON with this shape:
{"overview":"...","concepts":["..."],"formulas":[{"name":"...","expression":"..."}],"keyPoints":["..."]}
Include 4-6 concepts and key points, and 0-8 formulas. Use plain strings and do not include markdown fences.`;

    const { response, model } = await generateWithGeminiFallback({
      operation: "Chapter overview generation",
      request: {
        contents: prompt,
        config: { responseMimeType: "application/json" },
      },
    });
    if (!response.text) throw new Error(`Gemini returned no overview for ${target.SubjectName} / ${target.ChapterName}.`);

    let generated;
    try {
      generated = JSON.parse(response.text);
    } catch (error) {
      throw new Error(`Gemini returned invalid JSON for ${target.SubjectName} / ${target.ChapterName}: ${error.message}`);
    }
    const overview = validateChapterOverview(generated);
    const insertResult = await pool.request()
      .input("chapterId", sql.Int, target.ChapterId)
      .input("topicId", sql.Int, target.TopicId)
      .input("overviewJson", sql.NVarChar(sql.MAX), JSON.stringify(overview))
      .input("model", sql.NVarChar(100), model)
      .input("promptVersion", sql.VarChar(40), promptVersion)
      .query(`
        IF @topicId IS NULL
          INSERT INTO dbo.ChapterOverviews (ChapterId, OverviewJson, GeneratedByModel, PromptVersion)
          SELECT @chapterId, @overviewJson, @model, @promptVersion
          WHERE NOT EXISTS (
            SELECT 1 FROM dbo.ChapterOverviews WHERE ChapterId = @chapterId AND TopicId IS NULL
          );
        ELSE
          INSERT INTO dbo.ChapterOverviews (TopicId, OverviewJson, GeneratedByModel, PromptVersion)
          SELECT @topicId, @overviewJson, @model, @promptVersion
          WHERE NOT EXISTS (
            SELECT 1 FROM dbo.ChapterOverviews WHERE TopicId = @topicId AND ChapterId IS NULL
          );
      `);
    const inserted = insertResult.rowsAffected.reduce((total, affected) => total + affected, 0) > 0;
    console.log(`[${index + 1}/${targets.length}] ${inserted ? "Saved" : "Already saved"} ${target.TargetType}: ${target.SubjectName} / ${target.ChapterName}${isTopic ? ` / ${target.TopicName}` : ""}`);
  }
} finally {
  await pool.close();
}
