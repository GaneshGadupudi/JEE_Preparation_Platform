import { HttpError, userRoute } from "@/lib/api-user";
import { generateWithGeminiFallback, hasGeminiApiKey } from "@/lib/gemini-fallback.mjs";
import { getDb, sql } from "@/lib/db";
import { TUTOR_BOUNDARIES, TUTOR_PRESETS, TUTOR_RESPONSE_SCHEMA, parseTutorResponse } from "@/lib/tutor-policy.mjs";

const SYSTEM_INSTRUCTION = "You are a patient, encouraging AI Tutor for students. Explain concepts step-by-step using clear examples, structured formatting, and simple language. If the student attaches a question image, read it carefully; if any part is unclear, ask them to clarify instead of guessing.";
const FORMAT_RULES = [
  "Formatting rules: use short paragraphs, numbered steps, bullet lists with '-', and **bold** for key terms. Do not use tables or LaTeX; write maths in plain text, e.g. v = u + at, x^2, sqrt(2), 3/4.",
  "Keep answers focused and reasonably brief. Finish with one short question or next step that keeps the student learning.",
].join("\n");

const MAX_QUESTION = 2000;
const MAX_HISTORY = 6; // most recent turns sent to the model
const MAX_TURN = 2000;
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const MAX_IMAGE_BASE64_LENGTH = Math.ceil(MAX_IMAGE_BYTES / 3) * 4;
const ALLOWED_IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/webp", "image/heic", "image/heif"]);
const RATE_LIMIT = 20; // questions per student per minute, to protect the free quota
const RATE_WINDOW_MS = 60000;
const DAILY_LIMIT_MESSAGE = "You have already used your free AI Tutor session for today. Please come back tomorrow!";
const CLAIM_TIMEOUT_MINUTES = 10;

const recent = new Map(); // userId -> timestamps of recent requests (per server process)
function checkRate(userId) {
  const now = Date.now();
  const hits = (recent.get(userId) || []).filter((t) => now - t < RATE_WINDOW_MS);
  if (hits.length >= RATE_LIMIT) throw new HttpError(429, "You are asking questions very quickly. Please wait a minute and try again.");
  hits.push(now);
  recent.set(userId, hits);
}

async function claimDailyTutorUse(userId) {
  const pool = await getDb();
  const transaction = new sql.Transaction(pool);
  let transactionActive = false;
  await transaction.begin(sql.ISOLATION_LEVEL.SERIALIZABLE);
  transactionActive = true;
  try {
    const result = await new sql.Request(transaction)
      .input("userId", sql.Int, userId)
      .query(`
        DECLARE @claimToken UNIQUEIDENTIFIER = NEWID();
        DECLARE @usageDate DATE = CAST(DATEADD(MINUTE, 330, SYSUTCDATETIME()) AS DATE);
        DECLARE @completedAt DATETIME2(0);
        DECLARE @startedAt DATETIME2(0);

        SELECT @completedAt = CompletedAt, @startedAt = StartedAt
        FROM dbo.AiTutorUsage WITH (UPDLOCK, HOLDLOCK)
        WHERE UserId = @userId AND UsageDate = @usageDate;

        IF @completedAt IS NOT NULL
          SELECT CAST('used' AS VARCHAR(12)) AS State, CAST(NULL AS UNIQUEIDENTIFIER) AS ClaimToken;
        ELSE IF @startedAt IS NOT NULL AND @startedAt >= DATEADD(MINUTE, -${CLAIM_TIMEOUT_MINUTES}, SYSUTCDATETIME())
          SELECT CAST('in_progress' AS VARCHAR(12)) AS State, CAST(NULL AS UNIQUEIDENTIFIER) AS ClaimToken;
        ELSE
        BEGIN
          IF @startedAt IS NULL
            INSERT INTO dbo.AiTutorUsage (UserId, UsageDate, ClaimToken, StartedAt)
            VALUES (@userId, @usageDate, @claimToken, SYSUTCDATETIME());
          ELSE
            UPDATE dbo.AiTutorUsage
            SET ClaimToken = @claimToken, StartedAt = SYSUTCDATETIME(), CompletedAt = NULL
            WHERE UserId = @userId AND UsageDate = @usageDate;

          SELECT CAST('claimed' AS VARCHAR(12)) AS State, @claimToken AS ClaimToken;
        END;
      `);
    await transaction.commit();
    transactionActive = false;
    const claim = result.recordset[0];
    if (claim?.State === "used") throw new HttpError(429, DAILY_LIMIT_MESSAGE, "AI_TUTOR_DAILY_LIMIT");
    if (claim?.State === "in_progress") throw new HttpError(429, "Your AI Tutor session is already in progress in another tab. Please wait for it to finish.", "AI_TUTOR_IN_PROGRESS");
    if (claim?.State !== "claimed" || !claim.ClaimToken) throw new HttpError(503, "Unable to start your AI Tutor session. Please try again.");
    return String(claim.ClaimToken);
  } catch (error) {
    if (transactionActive) {
      try {
        await transaction.rollback();
      } catch (rollbackError) {
        console.error("Unable to roll back AI Tutor usage claim:", rollbackError);
      }
    }
    throw error;
  }
}

async function completeDailyTutorUse(userId, claimToken) {
  const pool = await getDb();
  const result = await pool.request()
    .input("userId", sql.Int, userId)
    .input("claimToken", sql.UniqueIdentifier, claimToken)
    .query(`
      UPDATE dbo.AiTutorUsage
      SET CompletedAt = COALESCE(CompletedAt, SYSUTCDATETIME())
      WHERE UserId = @userId
        AND ClaimToken = @claimToken
    `);
  if (!result.rowsAffected[0]) {
    throw new HttpError(409, "Your AI Tutor session could not be completed. Please try again.");
  }
}

async function releaseDailyTutorUse(userId, claimToken) {
  const pool = await getDb();
  await pool.request()
    .input("userId", sql.Int, userId)
    .input("claimToken", sql.UniqueIdentifier, claimToken)
    .query(`
      DELETE FROM dbo.AiTutorUsage
      WHERE UserId = @userId
        AND ClaimToken = @claimToken
        AND CompletedAt IS NULL;
    `);
}

async function getDailyTutorStatus(userId) {
  const pool = await getDb();
  const result = await pool.request()
    .input("userId", sql.Int, userId)
    .query(`
      SELECT
        CONVERT(CHAR(10), CAST(DATEADD(MINUTE, 330, SYSUTCDATETIME()) AS DATE), 23) AS UsageDate,
        CASE WHEN CompletedAt IS NOT NULL THEN 1 ELSE 0 END AS UsedToday,
        CASE WHEN CompletedAt IS NULL AND StartedAt >= DATEADD(MINUTE, -${CLAIM_TIMEOUT_MINUTES}, SYSUTCDATETIME()) THEN 1 ELSE 0 END AS InProgress
      FROM dbo.AiTutorUsage
      WHERE UserId = @userId AND UsageDate = CAST(DATEADD(MINUTE, 330, SYSUTCDATETIME()) AS DATE);
    `);
  const usage = result.recordset[0];
  return {
    usageDate: usage?.UsageDate || new Date().toISOString().slice(0, 10),
    usedToday: Boolean(usage?.UsedToday),
    inProgress: Boolean(usage?.InProgress),
  };
}

const clean = (value, max) => String(value ?? "").trim().slice(0, max);

function validateTutorImage(value) {
  if (value == null) return null;
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new HttpError(400, "The question photo data is invalid.");
  }
  const mimeType = String(value.mimeType || "").toLowerCase();
  if (!ALLOWED_IMAGE_TYPES.has(mimeType)) {
    throw new HttpError(400, "Upload a JPG, PNG, WEBP, HEIC, or HEIF question photo.");
  }
  const data = String(value.data || "");
  if (!data || data.length > MAX_IMAGE_BASE64_LENGTH || data.length % 4 !== 0 || !/^[A-Za-z0-9+/]*={0,2}$/.test(data)) {
    throw new HttpError(400, "The question photo is empty or has invalid image data.");
  }
  if (Buffer.byteLength(data, "base64") > MAX_IMAGE_BYTES) {
    throw new HttpError(413, "Question photo must be 5 MB or smaller.");
  }
  return { mimeType, data };
}

function describeContext(context) {
  if (!context) return "";
  if (typeof context === "string") {
    return `The student is currently working on this practice question/doubt:\n${clean(context, 1000)}`;
  }
  if (typeof context !== "object") return "";
  const questionText = clean(context.text, 1000);
  if (!questionText) return "";

  const options = Array.isArray(context.options) ? context.options.slice(0, 6).map((option, index) => `${String.fromCharCode(65 + index)}. ${clean(option, 300)}`).join("\n") : "";
  const lines = [
    "The student is currently working on this practice question:",
    `Subject: ${clean(context.subject, 60)} | Chapter: ${clean(context.chapter, 100)}`,
    `Question: ${questionText}`,
    options && `Options:\n${options}`,
  ];
  const answerIndex = Number(context.answer);
  if (Number.isInteger(answerIndex) && answerIndex >= 0 && answerIndex < 6) {
    lines.push(`The student has already answered. The correct option is ${String.fromCharCode(65 + answerIndex)}; you may explain why.`);
  } else {
    lines.push("The student has NOT answered yet. Give hints and explain the underlying concept, but never state or reveal the final answer or which option is correct.");
  }
  return lines.filter(Boolean).join("\n");
}

function toGeminiError(error) {
  const status = Number(error?.status || error?.code);
  const message = String(error?.message || "");
  if (status === 404) return new HttpError(502, "The AI Tutor's configured Gemini models are not available.");
  if (error?.quotaExceeded || status === 429 || /daily|quota|resource.?exhausted/i.test(message)) {
    return new HttpError(429, "The AI model's daily request limit or quota has been exceeded across the configured Gemini models. Please try again after the quota resets.");
  }
  if (/rate.?limit/i.test(message)) return new HttpError(429, "The AI Tutor is being rate-limited. Please wait a moment and try again.");
  if (status === 400 && /api key/i.test(message)) return new HttpError(502, "The AI Tutor's API key was rejected. Check GEMINI_API_KEY.");
  if (status === 401 || status === 403) return new HttpError(502, "The AI Tutor's API key is not authorized.");
  if ([408, 500, 502, 503, 504].includes(status)) return new HttpError(503, `The configured Gemini models are temporarily unavailable (HTTP ${status}). Please try again shortly.`);
  return new HttpError(502, "The AI Tutor could not answer right now. Please try again.");
}

export const GET = userRoute(async ({ userId }) => getDailyTutorStatus(userId));

export const POST = userRoute(async ({ userId, body }) => {
  if (body.action === "complete") {
    const claimToken = String(body.claimToken || "");
    if (!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(claimToken)) {
      throw new HttpError(400, "The AI Tutor session confirmation is invalid.");
    }
    await completeDailyTutorUse(userId, claimToken);
    return { completed: true };
  }

  if (!hasGeminiApiKey()) {
    throw new HttpError(503, "The AI Tutor is not set up yet: GEMINI_API_KEY is missing on the server.");
  }

  const preset = body.preset;
  if (preset != null && (typeof preset !== "string" || !Object.prototype.hasOwnProperty.call(TUTOR_PRESETS, preset))) {
    throw new HttpError(400, "Choose a valid AI Tutor action.");
  }
  const question = preset ? TUTOR_PRESETS[preset] : clean(body.question, MAX_QUESTION);
  const image = validateTutorImage(body.image);
  if (!question && !image) throw new HttpError(400, "Type a question or attach a question photo.");
  checkRate(userId);
  const claimToken = await claimDailyTutorUse(userId);

  const history = (Array.isArray(body.history) ? body.history : [])
    .filter((turn) => turn && (turn.role === "user" || turn.role === "model") && typeof turn.text === "string" && turn.text.trim())
    .slice(-MAX_HISTORY)
    .map((turn) => ({ role: turn.role, parts: [{ text: clean(turn.text, MAX_TURN) }] }));
  // Gemini needs the conversation to start with a user turn.
  while (history.length && history[0].role !== "user") history.shift();

  const systemInstruction = [SYSTEM_INSTRUCTION, FORMAT_RULES, TUTOR_BOUNDARIES, describeContext(body.context)].filter(Boolean).join("\n\n");

  try {
    const userParts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [
      { text: question || "Please read the attached question image and help me understand it." },
    ];
    if (image) userParts.push({ inlineData: image });
    const { response } = await generateWithGeminiFallback({
      operation: "AI Tutor",
      request: {
        contents: [...history, { role: "user", parts: userParts }],
        config: {
          systemInstruction,
          responseMimeType: "application/json",
          responseSchema: TUTOR_RESPONSE_SCHEMA,
          temperature: 0.6,
          maxOutputTokens: 800,
          thinkingConfig: { thinkingLevel: "low" },
        },
      },
    });
    let result;
    try {
      result = parseTutorResponse(response.text || "");
    } catch {
      throw new HttpError(502, "The AI Tutor did not return a valid answer. Please try again.");
    }
    if (!result.relevant) {
      await releaseDailyTutorUse(userId, claimToken);
      return { reply: result.reply, offTopic: true };
    }
    return { reply: result.reply, claimToken };
  } catch (error) {
    await releaseDailyTutorUse(userId, claimToken).catch((releaseError) => {
      console.error("Unable to release failed AI Tutor usage claim:", releaseError);
    });
    if (error instanceof HttpError) throw error;
    console.error("AI Tutor request failed:", {
      status: error?.status,
      code: error?.code,
      message: error?.message,
      attemptedModels: error?.attemptedModels,
    });
    throw toGeminiError(error);
  }
});
